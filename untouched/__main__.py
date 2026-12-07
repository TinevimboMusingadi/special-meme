"""CLI: python -m untouched serve|run|eval"""
import argparse
import json
import sys
import time
from pathlib import Path

from . import bugs, guards, llm, orchestrator
from .events import EventBus


def _printer(ev):
    t, a, ty = ev.get("t", 0), ev.get("agent", ""), ev["type"]
    if ty == "phase":
        s = "== %s %s" % (ev["name"], ev["status"])
    elif ty == "tool_call":
        args = json.dumps(ev.get("args", {}))[:140]
        s = "-> %s(%s)" % (ev["tool"], args)
    elif ty == "tool_result":
        s = "<- %s %s %s" % (ev["tool"], "ok" if ev["ok"] else "FAIL", ev.get("summary", "")[:160])
    elif ty == "tests":
        s = "tests: %s/%s passed, failing=%s" % (ev["passed"], ev["total"], ",".join(ev.get("failing") or [])[:120])
    elif ty == "guard":
        s = "guard %s: %s %s" % (ev["name"], "ok" if ev["ok"] else "FAIL", ev.get("detail", ""))
    elif ty == "message":
        s = "[%s] %s" % (ev.get("role"), ev.get("text", "").replace("\n", " ")[:300])
    elif ty == "delegate":
        s = "delegate %s -> %s (%s)" % (ev["from"], ev["to"], ev["model"])
    elif ty == "escalate":
        s = "ESCALATE %s -> %s: %s" % (ev["from_model"], ev["to_model"], ev["reason"])
    elif ty == "diff":
        s = "diff:\n" + ev.get("unified", "")
    elif ty == "run_start":
        s = "run %s: %s | tests: %s %s" % (ev["bug_id"], ev["title"], ev["test_command"], ev.get("note", ""))
    elif ty == "done":
        s = "DONE %s in %ss: %s" % (ev["status"], ev["elapsed_s"], ev.get("root_cause") or ev.get("summary"))
    elif ty in ("usage", "file_focus"):
        return
    else:
        s = json.dumps(ev)[:200]
    try:
        print("%6.1f %-13s %s" % (t, a[:13], s), flush=True)
    except UnicodeEncodeError:
        print(("%6.1f %-13s %s" % (t, a[:13], s)).encode("ascii", "replace").decode(), flush=True)


def _models(args):
    return llm.resolve_models(worker=llm.normalise_model(args.worker, "worker"), strong=llm.normalise_model(args.strong, "strong"),
                              reviewer=llm.normalise_model(args.reviewer, "reviewer"))


def cmd_run(args):
    bug = bugs.load_bug_dir(args.bug_dir)
    rid = orchestrator.new_run_id()
    bus = EventBus(rid, sink=None if args.quiet else _printer)
    ev = orchestrator.run(bug, rid, bus, _models(args))
    print("report: %s" % (Path(ev["run_dir"]) / "FIX_REPORT.md"))
    return 0 if ev["status"] in ("FIXED", "ALREADY_PASSING") else (2 if ev["status"] == "ERROR" else 1)


def cmd_eval(args):
    root = Path(args.bench).resolve()
    dirs = sorted(p.parent for p in root.glob("prepared/*/BUG_REPORT.md"))
    if args.only:
        dirs = [d for d in dirs if d.name in args.only.split(",")]
    rows = []
    models = _models(args)
    print("models: worker=%s strong=%s reviewer=%s" % (models["worker"], models["strong"], models["reviewer"]), flush=True)
    for d in dirs:
        bug = bugs.load_bug_dir(d)
        h_before = guards.hash_protected(bug["project_dir"])
        rid = orchestrator.new_run_id() + "-" + d.name
        bus = EventBus(rid, sink=_printer if args.verbose else None)
        print("--- %s: %s" % (d.name, bug["title"]), flush=True)
        ev = orchestrator.run(bug, rid, bus, models)
        h_after = guards.hash_protected(bug["project_dir"])
        # independent re-check: apply patch to a fresh copy and run the suite
        from .sandbox import Workspace
        from . import detect
        ok_suite = None
        if ev["status"] == "FIXED":
            ws = Workspace(bug["project_dir"], Path(ev["run_dir"]) / "verify", detect.test_command(bug["report"], bug["project_dir"]))
            work_src = Path(ev["run_dir"]) / "work"
            for line in ev["diff"].splitlines():
                if line.startswith("+++ b/"):
                    rel = line[6:].strip()
                    (ws.root / rel).write_bytes((work_src / rel).read_bytes())
            res = ws.run_tests()
            ok_suite = res.get("ok") and ws.tests_intact()
        u = ev.get("usage", {})
        row = {"bug": d.name, "status": ev["status"], "verified": ok_suite, "tests_untouched": h_before == h_after,
               "elapsed_s": ev["elapsed_s"], "models": ",".join(ev.get("models_used", [])), "calls": u.get("calls"),
               "tokens_in": u.get("tokens_in"), "tokens_out": u.get("tokens_out"), "cost_usd": u.get("cost_usd"),
               "review": (ev.get("review") or {}).get("verdict"),
               "by_model": {u["model"]: {"calls": u["calls"], "tokens_in": u["tokens_in"], "tokens_out": u["tokens_out"],
                                         "cost_usd": u["cost_usd"]} for u in ev.get("usage_by_model", [])},
               "root_cause": (ev.get("root_cause") or ev.get("summary") or "")[:160]}
        rows.append(row)
        print("    %s verified=%s elapsed=%ss fixer=%s review=%s tokens=%s/%s cost=$%s" % (
            row["status"], ok_suite, row["elapsed_s"], row["models"], row["review"], row["tokens_in"], row["tokens_out"],
            row["cost_usd"]), flush=True)
    fixed = sum(1 for r in rows if r["status"] == "FIXED" and r["verified"])
    print("\n%d/%d fixed and verified" % (fixed, len(rows)))
    print("total cost: $%.4f, %d tokens" % (sum(r["cost_usd"] or 0 for r in rows),
                                           sum((r["tokens_in"] or 0) + (r["tokens_out"] or 0) for r in rows)))
    out = Path(orchestrator.RUNS_DIR) / ("eval-%s.json" % time.strftime("%Y%m%d-%H%M%S"))
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(rows, indent=2), encoding="utf-8")
    print("results: %s" % out)
    return 0 if fixed == len(rows) else 1


def cmd_serve(args):
    import uvicorn
    from . import server
    if args.open:
        server.open_folder(args.open)
    url = "http://%s:%d" % (args.host, args.port)
    print("Untouched Agent serving %s  (models: %s)" % (url, llm.resolve_models()))
    if not args.no_browser:
        try:
            import threading
            import webbrowser
            threading.Timer(1.2, lambda: webbrowser.open(url)).start()
        except Exception:
            pass
    uvicorn.run(server.app, host=args.host, port=args.port, log_level="warning")
    return 0


def main(argv=None):
    p = argparse.ArgumentParser(prog="python -m untouched")
    sub = p.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("serve")
    s.add_argument("--port", type=int, default=8765)
    s.add_argument("--host", default="127.0.0.1")
    s.add_argument("--open", default=None)
    s.add_argument("--no-browser", action="store_true")
    r = sub.add_parser("run")
    r.add_argument("bug_dir")
    r.add_argument("--quiet", action="store_true")
    e = sub.add_parser("eval")
    e.add_argument("bench")
    e.add_argument("--only", default="")
    e.add_argument("-v", "--verbose", action="store_true")
    for sp in (r, e):
        sp.add_argument("--worker", default=None, help="small model for plan/scout/fix (default UNTOUCHED_WORKER)")
        sp.add_argument("--strong", default=None, help="escalation model (default UNTOUCHED_STRONG)")
        sp.add_argument("--reviewer", default=None, help="review model (default UNTOUCHED_REVIEWER or strong)")
    a = p.parse_args(argv)
    try:
        return {"serve": cmd_serve, "run": cmd_run, "eval": cmd_eval}[a.cmd](a)
    except KeyboardInterrupt:
        return 2


if __name__ == "__main__":
    sys.exit(main())
