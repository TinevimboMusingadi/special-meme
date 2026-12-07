# Bug report R5: Error messages point at the wrong line

Bug ID: R5

**From:** Mutare office

When a file has a bad amount, the error names the wrong line. Our file had a typo on the first sale (line 2 in Notepad, under the header) but the error said `line 1: bad amount`. Line 1 is the header, so vendors look in the wrong place.

## For the developer

A failing test shows the problem: `tests/test_bug_R5.py`.
Run the tests from the project folder with:

    python -m unittest discover -s tests -t .

Fix the code, not the tests. Do not change, add or delete anything in `tests/`.
