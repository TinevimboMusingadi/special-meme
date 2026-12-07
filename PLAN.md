# Untouched Agent: build plan and contract

An unattended Fix-It agent harness with an IDE-style UI (a mix of Antigravity and Cursor).
It combines the two research handoffs (`../reseach_from_diffrent_ai_agents/`):
- **Agent 1:** plain-code orchestrator, an indexer with AST + keyword search + "trick scout" markers, untrusted-text wrapping, guards in code, and a reviewer with fresh context.
- **Agent 2:** measured results. The harness matters more than the model; cheap models score 24/25.
  - `caimex:deepseek-v4-1-flash-1017` is the best value on CAIMEX.
  - `gemini-4-neon` is the strong (and expensive) model on CAIMEX.
  - Gemini direct (`gemini-3.5-flash`) is the only model that scored 25/25.
  - The finish gate requires: suite green, tests intact, a small diff, and a probe run after the last edit.
  - Root cause beats symptom (the H11 lesson).

## Layout
```
untouched/            Python engine (FastAPI + SSE)
  __main__.py         python -m untouched serve|run|eval
  server.py           HTTP API + SSE + serves web/
  events.py           EventBus (per run, replayable)
  indexer.py          fast index: files, AST symbols, docstrings, imports, test map, BM25 terms, markers
  detect.py           bug report, project root, test command, protected paths
  sandbox.py          workspace copy, run tests (timeout, stdin=DEVNULL), parse unittest/pytest output
  guards.py           tests/ sha256, path allow-list, compile check, diff cap, forbidden paths (bugs/*.json)
  sanitize.py         hidden unicode + injection phrase flags, <untrusted_file> wrapping
  llm.py              OpenAI-compatible client (CAIMEX) + Gemini REST; tool calls; usage/cost
  agents.py           sub-agents: Scout, Fixer (tool loop), Reviewer
  orchestrator.py     state machine: INDEX → BASELINE → PLAN → SCOUT → FIX (cascade) → GATE → REVIEW → DONE
  report.py           FIX_REPORT.md explainer, built deterministically from the run's events
  bugs.py             load bug folder / bug JSON / pasted report; create new bug
web/                  index.html, styles.css, app.js, mock_events.json (UI works standalone with ?mock=1)
bench/practice_bugs/  practice set (bugs/*.json is the answer key: the agent never reads it)
bench/rehearsal/      R1-R8 on tokenshop + hidden tests (make_rehearsal.py)
bench/codebase2/      K1-K6 on a different package, kombifare (make_codebase2.py) + hidden tests
```

## Orchestration (what the judges see in the middle pane)
Small-model-first routing: every problem starts on the small, cheap worker model.
1. **Orchestrator** (plain code, plus one call to the *worker* model for the *plan*) reads the report and the index, then writes a delegation brief.
   At run start it emits a `message` with `route` explaining the routing.
2. **Scout** (worker model, read-only) returns suspects and traps.
3. **Fixer** (worker model, tool loop: `read_file`, `search`, `run_tests`, `edit`, `probe`, `finish`). The `finish` call is gated in code.
   - **Difficulty heuristic** (after BASELINE, deterministic): if more than 3 tests fail, or the report names 3+ project modules
     (`x.py`, `pkg.x`, `pkg/x` or `` `x` ``), the Fixer starts on the strong model directly; a `message` with `route.start_strong=true` and `route.why` says why.
4. If the gate fails twice, the orchestrator **escalates** to the strong model (CAIMEX `gemini-4-neon`, or Gemini direct).
5. **Reviewer** (fresh context, `UNTOUCHED_REVIEWER`, default = strong model; it caught a real root-cause bug in R6) checks for root cause vs symptom and for test gaming. If it rejects, there is one more Fixer round on the strong model.
6. **DONE**: `FIX_REPORT.md` (explainer: what was wrong, how the agent found it, the fix, proof, cost) and `patch.diff`. The project is only changed when you press Apply.

## HTTP contract (engine ⇄ UI)
| Method | Path | Body / query | Returns |
|---|---|---|---|
| POST | `/api/open` | `{path}` | `{root, files:[{path,lines,is_test,protected,lang}], tree, test_command, bugs:[{id,title,dir}], index_ms, markers:[{file,line,why}]}` |
| GET | `/api/file` | `?path=rel` | `{path, content}` |
| GET | `/api/bugs` | – | `[{id,title,dir,report}]` (found: prepared/*/BUG_REPORT.md, BUG_REPORT.md in root, .untouched/bugs/*) |
| POST | `/api/bugs` | `{title, report, test_code?}` | `{id, dir}` creates a new bug from the UI composer |
| POST | `/api/run` | `{bug_dir?, report?, project_dir?, worker?, strong?, reviewer?}` (model ids from `/api/models`, or any `caimex:`/`gemini:` id; else 400) | `{run_id, models:{worker,strong,orchestrator,reviewer}}` |
| GET | `/api/models` | `?refresh=1` | `{worker:[ids], strong:[ids], defaults:{worker,strong,orchestrator,reviewer}, source}` (CAIMEX `/v1/models` ∩ known tool-calling chat models, + `gemini:` if GEMINI_API_KEY; cached 10 min) |
| GET | `/api/runs/{id}/events` | SSE | stream of events below (replays history on connect) |
| POST | `/api/runs/{id}/apply` | – | `{applied:true, files:[...]}` |
| GET | `/api/config` | – | `{models:{orchestrator,worker,escalate,reviewer}, caimex:bool, gemini:bool}` |

## Event schema (SSE `data:` JSON, every event has `type`, `t` (seconds since start), `agent`)
- `run_start` `{bug_id, title, report, project, test_command, budget_s, models:{worker,strong,orchestrator,reviewer,note}}`
- `phase` `{name: INDEX|BASELINE|PLAN|SCOUT|FIX|VERIFY|REVIEW|DONE, status: start|ok|fail}`
- `delegate` `{from, to, model, brief}`: orchestrator hands a task to a sub-agent (`to`: planner|scout|fixer|fixer-strong|reviewer)
- `message` `{agent, role: thought|say, text, route?}`; `route` = `{plan, scout, fix, escalate, review, start_strong, why?}` (routing decisions)
- `tool_call` `{agent, id, tool, args}` / `tool_result` `{agent, id, tool, ok, summary}`
- `file_focus` `{path, start, end, mode: read|edit}` (UI highlights the file in the explorer and the editor)
- `diff` `{file, unified, attempt}`
- `tests` `{passed, failed, errors, total, failing:[ids], tail}`
- `guard` `{name, ok, detail}` (tests_intact, path_allowed, diff_size, compiles, probe_ran)
- `escalate` `{from_model, to_model, reason}`
- `usage` `{model, tokens_in, tokens_out, calls, cost_usd}`
- `done` `{status: FIXED|NOT_FIXED|ERROR|ALREADY_PASSING, summary, root_cause, diff, report_md, elapsed_s, usage, usage_by_model:[{model,calls,tokens_in,tokens_out,cost_usd}], models_used, models, review:{verdict,reason,revised?}|null, run_dir}`

## Models (env, overridable)
- `UNTOUCHED_WORKER=caimex:deepseek-v4-1-flash-1017`
- `UNTOUCHED_STRONG=caimex:gemini-4-neon` (fallback `gemini:gemini-3.5-flash` via GEMINI_API_KEY)
- `UNTOUCHED_REVIEWER` (default: the strong model). Orchestrator/plan always uses the worker.
- CLI: `python -m untouched run|eval ... --worker ID --strong ID --reviewer ID`
- Needs `CAIMEX_BASE_URL` (OpenAI-compatible `/v1`) and `CAIMEX_API_KEY` in `../.env` or `.env`.

## Demo run-book
```
python -m untouched serve            # opens http://127.0.0.1:8765
```
Open a folder, pick or paste a bug, press **Run unattended**, and step away.
