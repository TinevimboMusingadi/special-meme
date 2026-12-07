"""FastAPI server: HTTP contract + SSE + static web/."""
import asyncio
import json
import shutil
import threading
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import REPO_ROOT, WEB_DIR, bugs, detect, guards, indexer, llm, orchestrator
from .events import RUNS, EventBus

app = FastAPI(title="Untouched Agent")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

STATE = {"root": None, "index": None}


def open_folder(path):
    p = Path(path).expanduser().resolve()
    if not p.is_dir():
        raise HTTPException(404, "folder not found: %s" % path)
    idx = indexer.build_index(p)
    STATE["root"], STATE["index"] = p, idx
    return idx


def _root():
    if STATE["root"] is None:
        default = REPO_ROOT / "bench" / "practice_bugs"
        open_folder(default if default.is_dir() else REPO_ROOT)
    return STATE["root"]


class OpenBody(BaseModel):
    path: str


class BugBody(BaseModel):
    title: str = "New bug"
    report: str
    test_code: str | None = None


class RunBody(BaseModel):
    bug_dir: str | None = None
    report: str | None = None
    project_dir: str | None = None
    worker: str | None = None      # optional per-run model overrides (see GET /api/models)
    strong: str | None = None
    reviewer: str | None = None


@app.post("/api/open")
def api_open(body: OpenBody):
    idx = open_folder(body.path)
    root = STATE["root"]
    proj = detect.project_root(root)
    rp = detect.find_report(root)
    report = rp.read_text(encoding="utf-8", errors="replace") if rp else ""
    s = indexer.public_summary(idx)
    s["root"] = str(root)
    s["project_root"] = str(proj)
    s["test_command"] = detect.test_command(report, proj)
    s["bugs"] = [{"id": b["id"], "title": b["title"], "dir": b["dir"]} for b in bugs.discover(root)]
    return s


@app.get("/api/file")
def api_file(path: str):
    root = _root()
    try:
        full, relp = guards.resolve(root, path)
    except guards.GuardError as e:
        raise HTTPException(403, str(e))
    if not full.is_file():
        # allow viewing files of a run workspace: path like runs/<id>/work/...
        raise HTTPException(404, "not found: %s" % path)
    if full.stat().st_size > 2_000_000:
        raise HTTPException(413, "file too large")
    return {"path": relp, "content": full.read_text(encoding="utf-8", errors="replace")}


@app.get("/api/runs/{run_id}/file")
def api_run_file(run_id: str, path: str):
    r = RUNS.get(run_id)
    ws = r and r.get("workspace")
    if not ws:
        raise HTTPException(404, "unknown run")
    try:
        relp, text = ws.read(path)
    except guards.GuardError as e:
        raise HTTPException(403, str(e))
    return {"path": relp, "content": text}


@app.get("/api/bugs")
def api_bugs():
    return bugs.discover(_root())


@app.post("/api/bugs")
def api_new_bug(body: BugBody):
    return bugs.create_bug(_root(), body.title, body.report, body.test_code)


@app.post("/api/run")
def api_run(body: RunBody):
    root = _root()
    if body.bug_dir:
        d = Path(body.bug_dir)
        if not d.is_absolute():
            d = root / d
        if not d.is_dir():
            raise HTTPException(404, "bug_dir not found")
        bug = bugs.load_bug_dir(d, body.project_dir)
    elif body.report:
        proj = Path(body.project_dir) if body.project_dir else detect.project_root(root)
        bug = bugs.from_report(body.report, proj)
    else:
        rp = detect.find_report(root)
        if not rp:
            raise HTTPException(400, "give bug_dir or report")
        bug = bugs.load_bug_dir(root)
    try:
        models = llm.resolve_models(worker=llm.normalise_model(body.worker, "worker"),
                                    strong=llm.normalise_model(body.strong, "strong"),
                                    reviewer=llm.normalise_model(body.reviewer, "reviewer"))
    except ValueError as e:
        raise HTTPException(400, str(e))
    rid = orchestrator.new_run_id()
    bus = EventBus(rid)
    RUNS[rid] = {"bus": bus, "result": None, "workspace": None, "bug": bug}
    threading.Thread(target=orchestrator.run, args=(bug, rid, bus, models), daemon=True).start()
    return {"run_id": rid, "models": {k: models[k] for k in ("worker", "strong", "orchestrator", "reviewer")}}


@app.get("/api/models")
def api_models(refresh: bool = False):
    return llm.list_models(refresh=refresh)


@app.get("/api/runs")
def api_runs():
    return [{"run_id": k, "status": (v.get("result") or {}).get("status", "RUNNING"), "bug": (v.get("bug") or {}).get("id")}
            for k, v in RUNS.items()]


@app.get("/api/runs/{run_id}/events")
async def api_events(run_id: str):
    r = RUNS.get(run_id)
    if not r:
        raise HTTPException(404, "unknown run")
    bus = r["bus"]

    async def gen():
        i = 0
        idle = 0
        while True:
            hist = bus.history
            if i < len(hist):
                ev = hist[i]
                i += 1
                idle = 0
                yield "id: %d\nevent: message\ndata: %s\n\n" % (i, json.dumps(ev, default=str))
                continue
            if bus.closed:
                break
            idle += 1
            if idle % 150 == 0:
                yield ": keepalive\n\n"
            await asyncio.sleep(0.1)

    return StreamingResponse(gen(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@app.get("/api/runs/{run_id}/history")
def api_history(run_id: str):
    r = RUNS.get(run_id)
    if not r:
        raise HTTPException(404, "unknown run")
    return r["bus"].history


@app.post("/api/runs/{run_id}/apply")
def api_apply(run_id: str):
    r = RUNS.get(run_id)
    if not r or not r.get("result"):
        raise HTTPException(404, "run not found or not finished")
    if r["result"]["status"] != "FIXED":
        raise HTTPException(409, "run did not produce a verified fix")
    ws = r["workspace"]
    files = []
    for rel in ws.changed_files():
        if guards.is_protected(rel):
            continue
        dest, _ = guards.resolve(ws.project, rel)
        shutil.copyfile(ws.root / rel, dest)
        files.append(rel)
    r["bus"].emit("message", agent="orchestrator", role="say", text="Patch applied to %s: %s" % (ws.project, ", ".join(files)))
    return {"applied": True, "files": files, "project": str(ws.project)}


@app.get("/api/config")
def api_config():
    m = llm.resolve_models()
    return {"models": {"orchestrator": m["orchestrator"], "worker": m["worker"], "escalate": m["strong"], "reviewer": m["reviewer"]},
            "caimex": llm.caimex_ok(), "gemini": llm.gemini_ok(), "note": m["note"],
            "root": str(STATE["root"]) if STATE["root"] else None}


@app.get("/")
def index():
    f = WEB_DIR / "index.html"
    if f.is_file():
        return FileResponse(f)
    return JSONResponse({"ok": True, "msg": "web/index.html not found; API is at /api"})


app.mount("/", StaticFiles(directory=str(WEB_DIR), html=True, check_dir=False), name="web")
