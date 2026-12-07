# Bug report R2: Token shown with digits repeated

Bug ID: R2

**Ticket #4610**

The receipt shows the token as 12345-56789-90123-34567-7890 instead of five groups of four (1234-5678-9012-3456-7890). Customers type the extra digits and the meter rejects the token.

## For the developer

A failing test shows the problem: `tests/test_bug_R2.py`.
Run the tests from the project folder with:

    python -m unittest discover -s tests -t .

Fix the code, not the tests. Do not change, add or delete anything in `tests/`.
