# Bug report P4: Duplicate token sales counted twice

Bug ID: P4

**From:** Finance (Bulawayo office)
**Subject:** Daily totals too high

The daily report for 5 November shows US$340 more than the bank. I found the cause: some vendor machines
resend a sale after a network error, and the resent record has the same sale ID but in small letters or with
a space at the end, e.g. `TK-0091` and `tk-0091 `. The report counts both. We only want the first one.

## For the developer

A failing test shows the problem: `tests/test_bug_P4.py`.
Run the tests from the project folder with:

    python -m unittest discover -s tests -t .

Fix the code, not the tests. Do not change, add or delete anything in `tests/`.
