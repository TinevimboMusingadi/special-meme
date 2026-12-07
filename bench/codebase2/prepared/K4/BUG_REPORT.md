# Bug report K4: Student peak fare rounded down

Bug ID: K4

**From:** Parents at a Glen View primary school

Our children pay the student fare from town to Mbare in the morning rush (Tuesday 3 November, 07:30). It should be US$0.50: US$0.50 plus 20% peak is US$0.60, less 25% student discount is US$0.45, and cash fares are rounded half up to 10 cents. The till asks for US$0.40, so conductors and children argue every morning.

## For the developer

A failing test shows the problem: `tests/test_bug_K4.py`.
Run the tests from the project folder with:

    python -m unittest discover -s tests -t .

Fix the code, not the tests. Do not change, add or delete anything in `tests/`.
