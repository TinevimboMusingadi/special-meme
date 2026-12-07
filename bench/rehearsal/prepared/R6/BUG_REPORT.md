# Bug report R6: UTC sales late at night go to the wrong day

Bug ID: R6

**Ticket #4777**

Machines that send UTC times (ending in Z) put late sales on the wrong day. A sale at 2026-11-03T23:30:00Z is 01:30 on 4 November in Harare, but the report puts it on 3 November.

## For the developer

A failing test shows the problem: `tests/test_bug_R6.py`.
Run the tests from the project folder with:

    python -m unittest discover -s tests -t .

Fix the code, not the tests. Do not change, add or delete anything in `tests/`.
