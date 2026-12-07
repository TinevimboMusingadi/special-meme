# Bug report P2: Sales after midnight appear in yesterday's report

Bug ID: P2

**Ticket #4471 - Vendor support**
**Reported by:** Mai Chipo, Rufaro Park Tuckshop (vendor V-ROSE)

My sales between midnight and 2 a.m. are showing in the report for the day before. For example, I sold a
token at 00:30 on 4 November (Harare time) and it is in the 3 November report. My float does not balance.

Our times are Harare time (CAT, UTC+2). Some of our machines send times with "Z" (UTC) and some send
times with no zone at all (those are already Harare time).

## For the developer

A failing test shows the problem: `tests/test_bug_P2.py`.
Run the tests from the project folder with:

    python -m unittest discover -s tests -t .

Fix the code, not the tests. Do not change, add or delete anything in `tests/`.
