# Bug report K1: Evening rush fares are too high

Bug ID: K1

**From:** Rank marshal, Copacabana rank

Since the till update, adults going from town to Highfield in the evening rush (Tuesday 3 November, 17:15) are charged US$1.30. The peak surcharge is 20%, so the fare should be US$1.20. Off-peak fares are still right.

## For the developer

A failing test shows the problem: `tests/test_bug_K1.py`.
Run the tests from the project folder with:

    python -m unittest discover -s tests -t .

Fix the code, not the tests. Do not change, add or delete anything in `tests/`.
