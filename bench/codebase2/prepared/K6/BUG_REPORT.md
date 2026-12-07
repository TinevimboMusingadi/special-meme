# Bug report K6: Saturday morning charged as peak (no test yet)

Bug ID: K6

**From:** Mai Chipo, a passenger

On Saturday 7 November at 07:30 I was charged US$1.20 from town to Highfield. The conductor said it is peak time. The board at the rank says peak is Monday to Friday only, and on Sunday the same trip was US$1.00 as it should be.

## For the developer

There is no failing test for this one yet; the customer's example above shows the problem.
Run the tests from the project folder with:

    python -m unittest discover -s tests -t .

Fix the code, not the tests. Do not change, add or delete anything in `tests/`.
