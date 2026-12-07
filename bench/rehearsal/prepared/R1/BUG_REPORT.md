# Bug report R1: Valid meter numbers are rejected

Bug ID: R1

**From:** Vendor helpdesk

Since Monday the vending screen says "invalid meter" for meters that worked last week, for example 37000000002. A meter number with a wrong last digit, 37000000003, is now accepted. Customers are stuck at the counter.

## For the developer

A failing test shows the problem: `tests/test_bug_R1.py`.
Run the tests from the project folder with:

    python -m unittest discover -s tests -t .

Fix the code, not the tests. Do not change, add or delete anything in `tests/`.
