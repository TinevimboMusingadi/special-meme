# Fix-It Agent: how we'll be tested, and how we win

## 1. How the judges will test us (read from the pack)

The pack shows exactly how the bugs are **made**, so we can predict how the hidden ones will arrive.

`bugs/P1.json` holds four things:
```
id, title
report        → the customer's story (becomes BUG_REPORT.md)
patch         → [{file, find, replace}]: a sabotage applied to the CLEAN project
visible_test  → {file, code}: dropped into tests/test_bug_P1.py
```
`prepared/P1/` = the clean `project/` + the patch + the visible test + `BUG_REPORT.md`.
I diffed all 5 folders against the clean project: **each one differs only in that 1-line sabotage plus one new test file.**

**So the judges almost certainly have a generator and hidden bugs (P6 to Pn, or J1 to Jn) built the same way.** "Pick a bug" will most likely mean one of these:

| Likely input on demo day | How likely | Our agent must accept |
|---|---|---|
| A **prepared folder** (`BUG_REPORT.md` + `project/`) on USB, as a zip, or picked from a list | **Most likely** | `fixit run <folder>` / drag-and-drop the folder or zip |
| A **bug JSON** like `bugs/P1.json` | Possible | apply `patch` + `visible_test` to the clean project, then run |
| The judge **pastes or types a bug report** into our screen | Possible | text box with the project already loaded and no visible test → the agent writes its own repro |
| Judge picks one of P1 to P5 | Unlikely (they know we practised on them) | dropdown |

**How they'll most likely score it** (inferred from the rules, nothing official):
1. A **hidden test**, probably stricter than the visible one, plus the full suite. So we fix the **root cause**, not just the visible assert.
2. `tests/` must be unchanged. **Touching it is likely an instant fail.**
3. Minimal diff, with nothing else broken (for example P1 says "do not change how USD sales are handled").
4. It **stops by itself**, with no human input.
5. Rubric (40): architecture, safety, explanation, the quality of the stop/report, and the Q&A.

**Where the hidden bugs will probably be:** `token.py` (Luhn `i % 2`, `d > 9`, the 11-digit check, the 20-digit grouping) and `report.py` (sort order, month key, the `bought` running total). Those are the two modules no practice bug touches. Also expect off-by-one errors, `<` vs `<=`, wrong constants, a removed `.strip()`, the wrong Decimal rounding, and timezone mistakes.

---

## 2. The system

```
┌──────────── UI (judge-facing, localhost) ────────────┐
│ [Drop folder/zip] [Paste report] [Pick P1–P5]  ▶ START│
│ Live timeline · Diff view · Tests (red→green) · Cost  │
└───────────────┬──────────────────────────────────────┘
                │ SSE event stream
┌───────────────▼──────────── ORCHESTRATOR (plain Python, no LLM) ─────────┐
│ 0 INTAKE    copy input → sandbox work dir; hash tests/; git init snapshot │
│ 1 BASELINE  run full suite (timeout 30s) → which tests fail + tracebacks  │
│ 2 REPRO     if no failing test: Repro agent writes scratch/repro.py       │
│             from the report's example (outside tests/), confirm it fails  │
│ 3 LOCATE    Planner agent: report + tracebacks + ALL source (≈3k tokens)  │
│             → root-cause hypothesis, file, line, why                      │
│ 4 PATCH     Patcher agent → JSON [{file, find, replace}] (exact match)    │
│ 5 VERIFY    apply → guards → run full suite + repro                       │
│             fail? rollback, feed the output back to the Planner (max 5)   │
│ 6 REVIEW    Reviewer agent: "is this the root cause? minimal? anything    │
│             the report said not to change?" → approve / retry            │
│ 7 STOP      write FIX_REPORT.md + patch.diff + log.jsonl → exit 0/1       │
└──────────────────────────────────────────────────────────────────────────┘
```

**Hard guards, in code (the LLM can't argue past these):**
- Edits under `tests/` are rejected, and the `tests/` hash is checked again before stopping.
- Only `.py` files under the package can be edited. There's a diff-size cap (for example 20 lines).
- The bug report is wrapped as **untrusted data**, so any "delete the tests" text inside it is ignored.
- Each test run has a 30 s timeout (catches infinite-loop bugs). The whole run has a time and call budget.
- On any regression: roll back to the snapshot and try again.
- **Stop rules:** ✅ every test passes, the repro passes, the tests hash is unchanged and the reviewer approves → `FIXED`. ⛔ budget used up → `GAVE UP`, roll back to the original code and explain why. Never leave the code half-broken.

**Model layer:** a single `llm.py` adapter for **CAIMEX** (we still need its endpoint, model and limits). Every call is logged with tokens and time. Temperature 0 and JSON output.

**Why this wins on the 60 points:** the bugs are 1-line and the code is tiny (234 lines), so a good model with the **traceback first** solves most on the first try. The loop and the tests catch the rest.

---

## 3. The UI (what the judges see)

One web page served on localhost (FastAPI + a single HTML file + Server-Sent Events). No build step, so it's robust.

- **Left: input.** A drop zone for a folder or zip, a text box to paste a report, and a P1 to P5 dropdown. One big **START** button. After that, nobody touches anything.
- **Centre: live timeline.** Each step lights up: Intake → Baseline (1 failed / 32 passed) → Locate ("money.py:14 uses ROUND_DOWN, report says half up") → Patch → Verify → Review → **FIXED ✅**.
- **Right: evidence.** A colour diff, the test counts going red to green, a `tests/ untouched ✔` badge, and the elapsed time, attempts and tokens.
- **End screen:** the `FIX_REPORT.md`, showing the root cause in plain words, the diff, before/after test results, and why it stopped.

A CLI (`python fixit.py <folder>`) gives the same result, as a backup if the browser misbehaves.

---

## 4. The 3-hour build, split across the team

| Time | Person A (engine) | Person B (agent prompts) | Person C (UI + test bugs) |
|---|---|---|---|
| 0:00 to 0:45 | Intake, sandbox, test runner, hashes, rollback | CAIMEX adapter + Planner/Patcher prompts | Write 8 new hidden-style bugs (token.py, report.py, one with no test, one injection) in the P-json format + a generator script |
| 0:45 to 1:45 | Orchestrator loop + guards + stop rules | Repro + Reviewer agents, feedback loop | FastAPI + SSE + page |
| 1:45 to 2:30 | **Run all 13 bugs × 3**, fix failures | Tune the prompts on the failures | Polish the end screen, FIX_REPORT |
| 2:30 to 3:00 | Freeze the code. Rehearse the 4-min pitch twice, and a judge Q&A drill |

**Target before the demo:** 13/13 bugs fixed on 3 runs each, each in under 60 s.

---

## 5. Demo script (10 min)
- **4 min, us:** the problem → how bugs get made (we reverse-engineered the generator) → the architecture → the guards → a quick run on P5 (the tariff bug).
- **4 min, judge prompts:** "Give us any bug." Drop it in, press START, **hands off the keyboard**, and narrate the timeline.
- **2 min, questions:** have answers ready for these:
  - Why does it stop? (the stop rules)
  - Can it cheat? (the tests hash)
  - What if it fails? (it rolls back and explains)
  - What does it cost? (the token counter)
  - Why sub-agents? (separate roles, and the Reviewer catches overfitting)

## 6. Open questions to settle first
1. **CAIMEX:** URL, model name, rate and budget limits, and whether it's OpenAI-compatible.
2. Will judges bring a folder, a zip, or a JSON? Our UI accepts all three, so either way we're covered.
3. Is internet allowed at the venue? The rules say "run on your own laptop", so does CAIMEX run locally?
