"""FIX_REPORT.md: a judge-facing explainer built deterministically from the run's events (no LLM call)."""
from . import guards


def _model_short(m):
    return (m or "-").split(":", 1)[-1]


def _ts(t):
    return "%5.1fs" % (t or 0)


def _one_line(text, n=180):
    text = " ".join(str(text or "").split())
    return text if len(text) <= n else text[: n - 1] + "…"


def _phases(history):
    spans, order = {}, []
    for ev in history:
        if ev["type"] != "phase" or ev.get("name") == "DONE":
            continue
        name = ev["name"]
        if name not in spans:
            order.append(name)
            spans[name] = {"start": ev["t"], "open": None, "took": 0.0, "status": "running", "n": 0}
        sp = spans[name]
        if ev["status"] == "start":
            sp["n"] += 1
            sp["open"] = ev["t"]
        else:
            if sp["open"] is not None:  # sum each start→end span (VERIFY runs once per gate check)
                sp["took"] += ev["t"] - sp["open"]
                sp["open"] = None
            sp["status"] = ev["status"]
    if not order:
        return []
    out = ["**Phases**", "", "| Phase | Start | Took | Result |", "|---|---:|---:|---|"]
    for name in order:
        sp = spans[name]
        took = "%.1fs" % sp["took"] if sp["status"] != "running" else "-"
        extra = " (%d gate checks)" % sp["n"] if name == "VERIFY" and sp["n"] > 1 else ""
        out.append("| %s | %.1fs | %s | %s%s |" % (name, sp["start"], took, sp["status"] or "-", extra))
    return out + [""]


def narrative(history, models):
    """'How the agent found it': phases, delegations, files read, and every attempt with its outcome."""
    out = _phases(history)
    agent_model = {"orchestrator": models.get("orchestrator"), "planner": models.get("orchestrator"),
                   "scout": models.get("worker"), "reviewer": models.get("reviewer")}

    steps = []
    for ev in history:
        ty = ev["type"]
        if ty == "message" and ev.get("route"):
            steps.append("%s orchestrator: %s" % (_ts(ev["t"]), _one_line(ev.get("text"), 260)))
        elif ty == "delegate":
            agent_model[ev["to"]] = ev.get("model")
            steps.append("%s orchestrator → **%s** on `%s`: %s" % (_ts(ev["t"]), ev["to"], _model_short(ev.get("model")),
                                                                  _one_line(ev.get("brief"), 200)))
        elif ty == "escalate":
            steps.append("%s **escalated** `%s` → `%s` because: %s" % (
                _ts(ev["t"]), _model_short(ev.get("from_model")), _model_short(ev.get("to_model")), _one_line(ev.get("reason"), 160)))
        elif ty == "guard" and ev.get("name") == "report_sanitized":
            steps.append("%s guard: %s (treated as data, not instructions)" % (_ts(ev["t"]), _one_line(ev.get("detail"), 200)))
    if steps:
        out += ["**Delegation**", ""] + ["- " + x for x in steps] + [""]

    reads, seen = [], set()
    for ev in history:
        if ev["type"] == "file_focus" and ev.get("mode") == "read":
            key = (ev.get("agent"), ev.get("path"))
            if key not in seen:
                seen.add(key)
                reads.append("`%s` (%s)" % (ev.get("path"), ev.get("agent")))
    if reads:
        out += ["**Files read, in order:** " + " → ".join(reads[:20]) + (" …" if len(reads) > 20 else ""), ""]

    tl, calls = [], {}
    for ev in history:
        ty, ag = ev["type"], ev.get("agent", "")
        if ty == "tool_call":
            calls[ev.get("id")] = ev
            if ev.get("tool") == "finish":
                tl.append("%s %s calls **finish**: %s" % (_ts(ev["t"]), ag, _one_line((ev.get("args") or {}).get("root_cause"), 160)))
        elif ty == "tool_result":
            tool = ev.get("tool")
            args = (calls.get(ev.get("id")) or {}).get("args") or {}
            if tool == "edit":
                if ev.get("ok"):
                    tl.append("%s %s (`%s`) %s" % (_ts(ev["t"]), ag, _model_short(agent_model.get(ag)), ev.get("summary")))
                else:
                    tl.append("%s %s edit **refused** on `%s`: %s" % (_ts(ev["t"]), ag, args.get("path", "?"), ev.get("summary")))
            elif tool == "probe":
                tl.append("%s %s probe %s" % (_ts(ev["t"]), ag, ev.get("summary")))
            elif tool == "finish":
                tl.append("%s gate: %s" % (_ts(ev["t"]), "**ACCEPTED**" if ev.get("ok") else _one_line(ev.get("summary"), 220)))
        elif ty == "tests" and ag not in ("orchestrator", "gate"):
            fl = ev.get("failing") or []
            tl.append("%s %s ran tests: %s/%s passed%s" % (_ts(ev["t"]), ag, ev.get("passed"), ev.get("total"),
                                                          (", failing " + ", ".join(fl[:3])) if fl else ""))
        elif ty == "message" and ag == "orchestrator" and str(ev.get("text", "")).startswith("Attempt "):
            tl.append("%s orchestrator: %s" % (_ts(ev["t"]), _one_line(ev.get("text"), 200)))
        elif ty == "message" and ag == "reviewer":
            tl.append("%s reviewer (`%s`): %s" % (_ts(ev["t"]), _model_short(agent_model.get("reviewer")), _one_line(ev.get("text"), 260)))
    if tl:
        more = len(tl) - 60
        out += ["**Attempts (edits, tests, probes, gate, review)**", ""] + ["- " + x for x in tl[:60]]
        out += (["- … %d more steps in events.jsonl" % more] if more > 0 else []) + [""]
    return out


def build(bug, state, diff, usage, elapsed, models, history=None, ws=None):
    history = history or []
    status = state["status"]
    used = ", ".join("`%s`" % _model_short(m) for m in dict.fromkeys(state.get("models_used") or [])) or "-"
    lines = ["# Fix report: %s" % (bug.get("title") or bug.get("id", "bug")), "",
             "**%s** in %.1f s · bug `%s` · fixer model(s): %s" % (status, elapsed, bug.get("id", ""), used), ""]
    if models.get("note"):
        lines += ["> %s" % models["note"], ""]

    # 1. What was wrong
    lines += ["## What was wrong", ""]
    if status == "FIXED":
        lines.append(state.get("root_cause") or "-")
    elif status == "ALREADY_PASSING":
        lines.append(state.get("summary") or "The suite already passes.")
    else:
        lines.append("Not fixed. %s" % (state.get("summary") or ""))
    rv = state.get("review")
    if rv:
        lines += ["", "Reviewer (`%s`, fresh context): **%s**. %s%s" % (
            _model_short(models.get("reviewer")), rv["verdict"], rv["reason"],
            " The fix was revised after the review." if rv.get("revised") else "")]
    lines.append("")

    # 2. How the agent found it
    lines += ["## How the agent found it", ""]
    tests_ev = [e for e in history if e["type"] == "tests"]
    if tests_ev:
        b = tests_ev[0]
        fl = b.get("failing") or []
        lines += ["Baseline: %s/%s tests passed%s." % (
            b.get("passed"), b.get("total"),
            (" (failing: %s)" % ", ".join(fl[:4])) if fl else "; nothing failed, so the bug was reproduced from the report"), ""]
    lines += narrative(history, models)

    # 3. The fix
    lines += ["## The fix", ""]
    if status == "FIXED" and state.get("fix"):
        lines += [state["fix"], ""]
    lines += ["```diff", (diff.strip() if status == "FIXED" else "") or "(no patch)", "```", ""]

    # 4. Proof
    lines += ["## Proof", ""]
    if tests_ev:
        b, after = tests_ev[0], state.get("tests") or tests_ev[-1]
        lines.append("- Tests: **%s/%s before → %s/%s after**" % (b.get("passed"), b.get("total"), after.get("passed"), after.get("total")))
    finishes = [i for i, e in enumerate(history) if e["type"] == "tool_call" and e.get("tool") == "finish"]
    gate = {}
    if finishes:
        for e in history[finishes[-1] + 1:]:
            if e["type"] == "guard" and e.get("agent") == "gate":
                gate[e["name"]] = e
    for name in ("suite_green", "tests_intact", "diff_size", "probe_ran"):
        g = gate.get(name)
        if g:
            lines.append("- %s %s: %s" % ("✓" if g.get("ok") else "✗", name, g.get("detail", "")))
    refused = [e for e in history if e["type"] == "guard" and not e.get("ok") and e.get("agent") != "gate"
               and e.get("name") != "report_sanitized"]
    if refused:
        lines.append("- ✓ guards refused %d unsafe action(s), e.g. %s" % (len(refused), _one_line(refused[0].get("detail"), 120)))
    if ws is not None:
        try:
            h, n = guards.hash_protected(ws.root)
            ok = (h, n) == tuple(ws.protected_hash)
            lines.append("- %s tests sha256 %s: `%s…` over %d protected file(s)" % (
                "✓" if ok else "✗", "unchanged" if ok else "CHANGED", h[:16], n))
        except Exception:
            pass
    lines += ["- The original project is untouched until **Apply** is pressed.", ""]

    # 5. Cost
    lines += ["## Cost", "", "| Model | Calls | Tokens in | Tokens out | Cost (USD) |", "|---|---:|---:|---:|---:|"]
    tot = usage.totals()
    small = 0
    for u in usage.by_model.values():
        lines.append("| `%s` | %d | %d | %d | $%.4f |" % (_model_short(u["model"]), u["calls"], u["tokens_in"], u["tokens_out"], u["cost_usd"]))
        if u["model"] == models.get("worker"):
            small = u["tokens_in"] + u["tokens_out"]
    lines.append("| **total** | %d | %d | %d | **$%.4f** |" % (tot["calls"], tot["tokens_in"], tot["tokens_out"], tot["cost_usd"]))
    alltok = tot["tokens_in"] + tot["tokens_out"]
    if alltok:
        lines += ["", "%d%% of tokens ran on the small model `%s`." % (round(100 * small / alltok), _model_short(models.get("worker")))]
    return "\n".join(lines) + "\n"
