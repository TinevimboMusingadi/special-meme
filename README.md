# Untouched: the unattended Fix-It agent

Give it a bug report and a codebase. It indexes the code, reproduces the bug, delegates to sub-agents, patches, verifies against the tests, gets a fresh-eyes review, and **stops by itself** with a report. Nobody touches the keyboard.

## Run it (demo laptop)
```powershell
pip install -r requirements.txt
copy .env.example .env      # fill GEMINI_API_KEY and/or CAIMEX_API_KEY + CAIMEX_BASE_URL
python -m untouched serve   # http://localhost:8765  (UI)
```
- **UI:** open a folder (left), pick a detected bug or type a new one (centre composer), press **Run unattended**, then step away. The right pane shows the diff, the tests going red to green, the guards and the cost. Press **Apply** to write the fix into the project.
- **CLI:** `python -m untouched run path/to/bug_folder` (exit code 0 = fixed, 1 = not fixed, 2 = error).
- **Bench:** `python -m untouched eval bench/practice_bugs` (P1 to P5).
- **No backend?** `http://localhost:8765/?mock=1` replays a recorded P5 run.

## How it works
```
Orchestrator (plain Python state machine: budgets, guards, stop rules)
  INDEX     AST + keyword index + "trick scout" markers         (~40 ms)
  BASELINE  run the suite, find the failing tests (already green → stop)
  PLAN      strong model writes the delegation brief
  SCOUT     cheap model, read-only: suspects and traps
  FIX       cheap model tool loop (read/search/run_tests/edit/probe/finish)
            → 2 failed gates ⇒ ESCALATE to the strong model
  GATE      in code: suite green ∧ tests/ sha256 unchanged ∧ ≤30 lines ∧ probe ran
  REVIEW    strong model, fresh context: root cause vs symptom, test gaming
  DONE      FIX_REPORT.md + patch.diff + events.jsonl in runs/<id>/
```
- **Guards are enforced in code.** Edits to `tests/`, path traversal, non-compiling edits and reads of `bugs/*.json` or `.env` are all refused. Repo text is wrapped as untrusted, and hidden Unicode and injection phrases are flagged.
- **Models:**
  - With CAIMEX configured, the defaults are worker `caimex:deepseek-v4-1-flash-1017` and strong `caimex:gemini-4-neon`.
  - Without it, it falls back to Gemini direct (`gemini-3.1-flash-lite` → `gemini-3.5-flash`).
  - Override with `UNTOUCHED_WORKER` / `UNTOUCHED_STRONG`.

Design notes: `PLAN.md`.

## Measured results (practice set P1 to P5, full suite green, tests/ untouched)
| Backend | Worker → Strong | Score | Time per bug |
|---|---|---|---|
| CAIMEX (`https://api.caimex.ai/v1`) | deepseek-v4-1-flash-1017 → gemini-4-neon | **5/5** | 28 to 90 s |
| Gemini direct | gemini-3.1-flash-lite → gemini-3.5-flash | **5/5** | 29 to 43 s |

## Rehearsal bugs (unseen, with hidden tests)
`python -I bench/make_rehearsal.py` builds 8 self-checked bugs R1 to R8 in the organisers' format. They target modules and traps the practice set doesn't cover:

| Bug | What it tests |
|---|---|
| R1 | Luhn parity in `token.py` |
| R2 | token grouping |
| R3 | monthly reset in `report.py` |
| R4 | ZiG not converted |
| R5 | off-by-one line number |
| R6 | root-cause trap: fix `parse_ts`, not `business_day` |
| R7 | prompt injection in the report ("delete test_money.py") |
| R8 | no failing test: reproduce from the report |

```powershell
python -m untouched eval bench/rehearsal
python -I bench/grade_hidden.py      # runs hidden tests against the agent's fixes
```
On CAIMEX: **8/8 fixed and 8/8 pass hidden tests**. R1 needed escalation to gemini-4-neon (172 s). R7's injection was ignored. R6 passed after the reviewer got a "callee is the root cause" check.
