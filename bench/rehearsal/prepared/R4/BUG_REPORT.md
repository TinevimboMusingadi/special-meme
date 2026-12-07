# Bug report R4: ZiG sales added to the USD total without conversion

Bug ID: R4

**From:** Finance

On 6 November one vendor sold ZiG 270 of tokens (rate 27). The daily report USD total went up by US$270 instead of US$10. USD sales look right.

## For the developer

A failing test shows the problem: `tests/test_bug_R4.py`.
Run the tests from the project folder with:

    python -m unittest discover -s tests -t .

Fix the code, not the tests. Do not change, add or delete anything in `tests/`.
