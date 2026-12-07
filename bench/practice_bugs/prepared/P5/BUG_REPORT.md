# Bug report P5: Second token in a month gives too many units

Bug ID: P5

**Ticket #4502 - Customer complaint escalated**

A customer in Chiedza Township bought US$10 of electricity twice this month. On the second purchase he got
104.44 kWh. Our engineer says this is wrong: he had already used up the cheap block, so the second
purchase should be charged at the higher block prices. The meter had already bought 180 kWh this month,
so US$10 should give 74.28 kWh (20 kWh at block 2, the rest at block 3).

The first purchase of the month looks right.

## For the developer

A failing test shows the problem: `tests/test_bug_P5.py`.
Run the tests from the project folder with:

    python -m unittest discover -s tests -t .

Fix the code, not the tests. Do not change, add or delete anything in `tests/`.
