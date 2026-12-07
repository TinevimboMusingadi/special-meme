# Bug report K2: CBD to Mbare charged as a long trip

Bug ID: K2

**Ticket #2291**

Passengers from Mbare complain that town to Mbare now costs US$1.00 off-peak. The route is exactly 5.0 km and the board at the rank says US$0.50 for trips up to and including 5 km. Town to Avondale (4.2 km) is still US$0.50.

## For the developer

A failing test shows the problem: `tests/test_bug_K2.py`.
Run the tests from the project folder with:

    python -m unittest discover -s tests -t .

Fix the code, not the tests. Do not change, add or delete anything in `tests/`.
