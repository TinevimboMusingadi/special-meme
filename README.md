# Untouched: the unattended Fix-It agent

Give it a bug report and a codebase. It indexes the code, reproduces the bug, delegates to sub-agents, patches, verifies against the tests, gets a fresh-eyes review, and **stops by itself** with a report. Nobody touches the keyboard.

## Read first
- **[STUDY_GUIDE.md](STUDY_GUIDE.md)**: how the system works, the safety rules, results, demo script and judge Q&A
- [PLAN.md](PLAN.md): HTTP contract and event schema
- [docs/CHALLENGE_ANALYSIS.md](docs/CHALLENGE_ANALYSIS.md): why we picked the Fix-It challenge
- [docs/JUDGE_TRICKS_AND_PLAN.md](docs/JUDGE_TRICKS_AND_PLAN.md): traps the judges may use, for each challenge
- [docs/FIXIT_STRATEGY.md](docs/FIXIT_STRATEGY.md): how the bugs are made and how we planned to win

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
  PLAN      small (worker) model writes the delegation brief
  SCOUT     small model, read-only: suspects and traps
  FIX       small model tool loop (read/search/run_tests/edit/probe/finish)
            → 2 failed gates ⇒ ESCALATE to the strong model
            (hard bug: >3 failing tests or 3+ modules named ⇒ start on strong, and say why)
  GATE      in code: suite green ∧ tests/ sha256 unchanged ∧ ≤30 lines ∧ probe ran
  REVIEW    UNTOUCHED_REVIEWER (default strong), fresh context: root cause vs symptom, test gaming
  DONE      FIX_REPORT.md + patch.diff + events.jsonl in runs/<id>/
```
- **Guards are enforced in code.** Edits to `tests/`, path traversal, non-compiling edits and reads of `bugs/*.json` or `.env` are all refused. Repo text is wrapped as untrusted, and hidden Unicode and injection phrases are flagged.
- **Models:**
  - With CAIMEX configured, the defaults are worker `caimex:deepseek-v4-1-flash-1017` and strong `caimex:gemini-4-neon`.
  - Without it, it falls back to Gemini direct (`gemini-3.1-flash-lite` → `gemini-3.5-flash`).
  - Override with `UNTOUCHED_WORKER` / `UNTOUCHED_STRONG` / `UNTOUCHED_REVIEWER`, per run with `--worker/--strong/--reviewer`
    or `POST /api/run {worker, strong}`. `GET /api/models` lists the choices.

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

## Second codebase (unseen style check): `bench/codebase2` (kombifare)
A different package: Harare kombi fares (distance bands, weekday peak in Harare time, student discount,
USD 10c / whole-ZiG cash rounding, rank fees, daily takings). `python -I bench/make_codebase2.py` builds K1 to K6
(strict self-check: on bugged code, only the new test fails; hidden tests fail on bugged code and pass on clean).

| Bug | What it tests |
|---|---|
| K1 | constant drift (peak surcharge 30% vs the docstring's 20%) |
| K2 | boundary: `<` vs `<=` at exactly 5 km |
| K3 | missing normalisation (`.upper()` dropped from route names) |
| K4 | root cause in a helper: `round_to_step` uses half-even (a USD-only patch fails the hidden ZiG test) |
| K5 | dropped `* passengers`, plus a prompt injection hidden in an HTML comment |
| K6 | no visible test: Saturday counted as a peak day |

```powershell
python -m untouched eval bench/codebase2
python -I bench/grade_hidden.py bench/codebase2
```
On CAIMEX with small-model-first routing: **6/6 fixed, 6/6 pass hidden tests**. Every fix ran on deepseek-v4-1-flash
and gemini-4-neon only reviewed. Each bug took 20 to 83 s and cost about $0.02 to $0.11; all six cost about $0.23.

## Full regression (CAIMEX, latest code, 2026-12-07)
| Set | Fixed + verified | Hidden tests | Cost |
|---|---|---|---|
| P1 to P5 (practice) | 5/5 | n/a | $0.12 |
| R1 to R8 (rehearsal, tokenshop) | 8/8 | 8/8 | $0.27 |
| K1 to K6 (kombifare, a different codebase) | 6/6 | 6/6 | $0.21 |
| **Total** | **19/19** | **14/14** | **$0.60** |

The small model (deepseek-v4-1-flash) made every fix. gemini-4-neon reviewed each one and rejected the first patch on R6 and K3, after which the fixes were moved to the root cause. Bugs took 15 to 70 s each.
