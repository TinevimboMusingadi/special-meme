"""Plain-code state machine: INDEX -> BASELINE -> PLAN -> SCOUT -> FIX (cascade) -> VERIFY -> REVIEW -> DONE."""
import json
import time
import traceback
import uuid
from pathlib import Path

from . import RUNS_DIR, agents, detect, indexer, llm, sanitize
from .events import RUNS, EventBus
from .sandbox import Workspace

BUDGET_S = 8 * 60


def new_run_id():
    return time.strftime("%Y%m%d-%H%M%S") + "-" + uuid.uuid4().hex[:6]


def template_brief(report, test_files, files, markers):
    mk = "\n".join("- %s:%d %s" % (m["file"], m["line"], m["why"]) for m in markers[:6]) or "- none"
    return ("Fix the regression described in the bug report. Failing test(s): %s. Start with: %s. "
            "Read their docstrings: the docstring is the spec. Find the one line that contradicts it, fix the root cause "
            "in the lowest wrong function, then probe the report's example, a neighbouring value and the 'must keep working' case.\n"
            "Static markers:\n%s" % (", ".join(test_files) or "see run_tests", ", ".join(files) or "search the source", mk))


def run(bug, run_id=None, bus=None, models=None, budget_s=BUDGET_S, use_review=True):
    """bug: dict(id,title,report,project_dir). Always ends with a done event. Returns the done event dict."""
    run_id = run_id or new_run_id()
    bus = bus or EventBus(run_id)
    run_dir = RUNS_DIR / run_id
    run_dir.mkdir(parents=True, exist_ok=True)
    RUNS.setdefault(run_id, {})["bus"] = bus
    t0 = time.time()
    deadline = t0 + budget_s
    models = models or llm.resolve_models()
    usage = llm.Usage()
    state = {"status": "ERROR", "summary": "", "root_cause": "", "diff": "", "ws": None, "models_used": [], "review": None,
             "tests": None, "fix": ""}
    report = bug.get("report", "")
    try:
        project = Path(bug["project_dir"]).resolve()
        test_cmd = bug.get("test_command") or detect.test_command(report, project)
        bus.emit("run_start", bug_id=bug.get("id", "bug"), title=bug.get("title", ""), report=report,
                 project=str(project), test_command=test_cmd, budget_s=budget_s, run_id=run_id,
                 models=models, note=models.get("note", ""))
        flags = sanitize.scan(report)
        if flags:
            bus.emit("guard", name="report_sanitized", ok=False, detail="bug report has %d suspicious marker(s): %s" %
                     (len(flags), "; ".join("%s line %d" % (f["kind"], f["line"]) for f in flags[:5])))
        if models.get("note"):
            bus.emit("message", agent="orchestrator", role="say", text=models["note"])

        # INDEX
        bus.emit("phase", name="INDEX", status="start")
        ws = Workspace(project, run_dir, test_cmd)
        state["ws"] = ws
        RUNS[run_id]["workspace"] = ws
        idx = indexer.build_index(ws.root)
        bus.emit("phase", name="INDEX", status="ok", files=len(idx["files"]), index_ms=idx["index_ms"],
                 markers=idx["markers"][:20])
        ctx = agents.Ctx(bus, ws, idx, report, usage, deadline)

        # BASELINE
        bus.emit("phase", name="BASELINE", status="start")
        base = ws.run_tests()
        ctx.emit_tests("orchestrator", base)
        repro_mode = False
        if base.get("ok"):
            if len(report.strip()) < 40:
                bus.emit("phase", name="BASELINE", status="ok", detail="suite already green")
                state["status"] = "ALREADY_PASSING"
                state["summary"] = "The test suite already passes and the report has no example to reproduce; nothing was patched."
                return _finish(bus, run_dir, bug, state, usage, t0, models)
            # No failing test (e.g. a bug typed into the UI): reproduce from the report first.
            repro_mode = True
            bus.emit("phase", name="BASELINE", status="ok", detail="suite green: no failing test, reproduce from the report")
            bus.emit("message", agent="orchestrator", role="say",
                     text="No test fails yet. The Fixer must first reproduce the report's example with a failing probe, then fix it.")
        else:
            bus.emit("phase", name="BASELINE", status="fail", detail="%d failing" % (base["failed"] + base["errors"]))
        test_files, files = agents.suspect_files(ctx, base)

        # PLAN
        bus.emit("phase", name="PLAN", status="start")
        try:
            brief = agents.run_planner(ctx, models["orchestrator"], base, files)
            bus.emit("message", agent="orchestrator", role="say", text=brief)
            bus.emit("phase", name="PLAN", status="ok")
        except Exception as e:
            brief = template_brief(report, test_files, files, idx["markers"])
            bus.emit("message", agent="orchestrator", role="say", text="Planner unavailable (%s); using template brief." % str(e)[:150])
            bus.emit("phase", name="PLAN", status="fail")

        # SCOUT
        scout_notes = ""
        bus.emit("phase", name="SCOUT", status="start")
        bus.emit("delegate", **{"from": "orchestrator", "to": "scout", "model": models["worker"],
                                "brief": "Read-only: find suspect lines in %s" % ", ".join(files[:4])})
        try:
            scout_notes = agents.run_scout(ctx, models["worker"], base, test_files, files)
            bus.emit("message", agent="scout", role="say", text=scout_notes)
            bus.emit("phase", name="SCOUT", status="ok")
        except Exception as e:
            bus.emit("message", agent="scout", role="say", text="Scout failed: %s" % str(e)[:200])
            bus.emit("phase", name="SCOUT", status="fail")

        fixer_prompt = ("%s\n\nDelegation brief from the orchestrator:\n%s\n\nScout notes (hints, verify them):\n%s\n\n"
                        "Failing tests: %s\nSuspect source files: %s\nTest output tail:\n%s\n\nStart now." % (
                            sanitize.wrap_report(report), brief, scout_notes or "-", ", ".join(base["failing"][:10]),
                            ", ".join(files), base["tail"][-1800:]))
        if repro_mode:
            fixer_prompt += ("\n\nIMPORTANT: no existing test fails for this bug. Before editing, call `probe` with asserts "
                             "built from the report's concrete example and confirm they FAIL on the current code (that "
                             "reproduces the bug). Then fix the source, run_tests (all must still pass), and probe again "
                             "with the same asserts plus edge cases until they pass. Do not write files in tests/.")

        # FIX cascade
        bus.emit("phase", name="FIX", status="start")
        cascade = [(models["worker"], "fixer"), (models["strong"], "fixer-strong")]
        result = None
        for i, (model, agent_name) in enumerate(cascade):
            if time.time() > deadline - 20:
                break
            if i > 0:
                bus.emit("escalate", from_model=cascade[i - 1][0], to_model=model,
                         reason=(result or {}).get("reason", "previous attempt failed"))
                ws.restore()
                bus.emit("diff", agent="orchestrator", file="", unified="", attempt=i + 1)
            ctx.attempt = i + 1
            bus.emit("delegate", **{"from": "orchestrator", "to": agent_name, "model": model, "brief": brief})
            state["models_used"].append(model)
            result = agents.run_fixer(ctx, model, fixer_prompt, agent=agent_name)
            if result.get("accepted"):
                break
            bus.emit("message", agent="orchestrator", role="say", text="Attempt %d with %s did not pass: %s" % (i + 1, model, result.get("reason")))

        if result and result.get("accepted") and use_review and time.time() < deadline - 15:
            bus.emit("phase", name="FIX", status="ok")
            bus.emit("phase", name="REVIEW", status="start")
            bus.emit("delegate", **{"from": "orchestrator", "to": "reviewer", "model": models["strong"],
                                    "brief": "Fresh context: root cause vs symptom, test gaming, minimality."})
            try:
                verdict, reason = agents.run_reviewer(ctx, models["strong"])
            except Exception as e:
                verdict, reason = "approve", "reviewer unavailable (%s); gate already passed" % str(e)[:120]
            state["review"] = {"verdict": verdict, "reason": reason}
            bus.emit("message", agent="reviewer", role="say", text="%s: %s" % (verdict.upper(), reason))
            if verdict == "reject" and time.time() < deadline - 30:
                bus.emit("phase", name="REVIEW", status="fail")
                bus.emit("delegate", **{"from": "orchestrator", "to": "fixer-strong", "model": models["strong"],
                                        "brief": "Reviewer rejected: " + reason})
                ctx.attempt += 1
                prev = dict(result)
                r2 = agents.run_fixer(ctx, models["strong"], fixer_prompt + "\n\nA previous fix was applied in the workspace "
                                      "(current diff below) but a reviewer REJECTED it: %s\nCurrent diff:\n%s\nRevise it so the "
                                      "root cause is fixed, or keep it if you are sure it is correct, then probe and finish."
                                      % (reason, ws.diff()), agent="fixer-strong")
                if r2.get("accepted"):
                    result = r2
                    state["review"]["revised"] = True
                else:
                    result = prev
                    # re-check the gate state still holds for the previous fix
                    res = ws.run_tests()
                    if not (res.get("ok") and ws.tests_intact() and 0 < ws.changed_lines()):
                        result = {"accepted": False, "reason": "revision broke the fix"}
            else:
                bus.emit("phase", name="REVIEW", status="ok")

        if result and result.get("accepted"):
            state["status"] = "FIXED"
            state["root_cause"] = result.get("root_cause", "")
            state["fix"] = result.get("fix", "")
            state["summary"] = result.get("fix") or result.get("root_cause", "")
            state["tests"] = result.get("tests")
        else:
            bus.emit("phase", name="FIX", status="fail")
            state["status"] = "NOT_FIXED"
            state["summary"] = "No fix passed the gate: %s" % ((result or {}).get("reason") or "no attempt")
        return _finish(bus, run_dir, bug, state, usage, t0, models)
    except Exception as e:
        state["status"] = "ERROR"
        state["summary"] = "%s: %s" % (type(e).__name__, str(e)[:300])
        (run_dir / "error.txt").write_text(traceback.format_exc(), encoding="utf-8")
        return _finish(bus, run_dir, bug, state, usage, t0, models)


def _finish(bus, run_dir, bug, state, usage, t0, models):
    ws = state.get("ws")
    diff = ""
    try:
        diff = ws.diff() if ws and state["status"] == "FIXED" else (ws.diff() if ws else "")
    except Exception:
        pass
    elapsed = round(time.time() - t0, 1)
    tot = usage.totals()
    md = _report_md(bug, state, diff, usage, elapsed, models)
    try:
        (run_dir / "FIX_REPORT.md").write_text(md, encoding="utf-8")
        (run_dir / "patch.diff").write_text(diff if state["status"] == "FIXED" else "", encoding="utf-8")
        (run_dir / "events.jsonl").write_text(bus.to_jsonl(), encoding="utf-8")
        (run_dir / "result.json").write_text(json.dumps({"status": state["status"], "root_cause": state["root_cause"],
                                                         "summary": state["summary"], "elapsed_s": elapsed, "usage": tot,
                                                         "models_used": state["models_used"], "review": state["review"],
                                                         "bug_id": bug.get("id"), "project": str(bug.get("project_dir"))},
                                                        indent=2), encoding="utf-8")
    except Exception:
        pass
    bus.emit("phase", name="DONE", status="ok" if state["status"] in ("FIXED", "ALREADY_PASSING") else "fail")
    ev = bus.emit("done", status=state["status"], summary=state["summary"], root_cause=state["root_cause"],
                  diff=diff if state["status"] == "FIXED" else "", report_md=md, elapsed_s=elapsed, usage=tot,
                  models_used=state["models_used"], run_dir=str(run_dir))
    (run_dir / "events.jsonl").write_text(bus.to_jsonl(), encoding="utf-8")
    RUNS.setdefault(bus.run_id, {})["result"] = ev
    return ev


def _report_md(bug, state, diff, usage, elapsed, models):
    lines = ["# Fix report: %s" % (bug.get("title") or bug.get("id", "bug")), "",
             "- **Status:** %s" % state["status"], "- **Bug:** %s" % bug.get("id", ""),
             "- **Project:** `%s`" % bug.get("project_dir", ""), "- **Elapsed:** %.1f s" % elapsed,
             "- **Models used:** %s" % (", ".join(state["models_used"]) or "-"),
             "- **Worker / strong:** %s / %s" % (models.get("worker"), models.get("strong")), ""]
    if models.get("note"):
        lines += ["> %s" % models["note"], ""]
    lines += ["## Root cause", "", state.get("root_cause") or "-", "", "## Fix", "", state.get("fix") or state.get("summary") or "-", ""]
    if state.get("review"):
        lines += ["## Review", "", "**%s**: %s" % (state["review"]["verdict"], state["review"]["reason"]), ""]
    t = state.get("tests")
    if t:
        lines += ["## Verification", "", "- Suite: %d/%d passed" % (t["passed"], t["total"]),
                  "- Protected test files: unchanged (sha256)", "- Probe ran after the last edit", ""]
    lines += ["## Patch", "", "```diff", diff.strip() or "(none)", "```", "", "## Usage", ""]
    for u in usage.by_model.values():
        lines.append("- %s: %d calls, %d in / %d out tokens, ~$%.4f" % (u["model"], u["calls"], u["tokens_in"], u["tokens_out"], u["cost_usd"]))
    lines += ["", "The original project is unchanged until the patch is applied."]
    return "\n".join(lines) + "\n"
