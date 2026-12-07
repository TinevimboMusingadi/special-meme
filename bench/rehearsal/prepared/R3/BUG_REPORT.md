# Bug report R3: New month does not reset the cheap block

Bug ID: R3

**From:** Customer care

A customer bought US$10 on 30 November and US$10 on 2 December. The December token was charged at the expensive block, as if November's units still counted. Every month should start with the cheap first 50 kWh again. Different meters were never mixed up, that part is fine.

## For the developer

A failing test shows the problem: `tests/test_bug_R3.py`.
Run the tests from the project folder with:

    python -m unittest discover -s tests -t .

Fix the code, not the tests. Do not change, add or delete anything in `tests/`.
