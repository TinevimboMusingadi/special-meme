# Bug report P1: ZiG sales lose a cent when converted to USD

Bug ID: P1

**From:** Revenue office, Chiedza Power
**Subject:** USD totals are a few cents short

Hi team,

Since last week's release the USD totals for ZiG sales are a little bit too low. Example: a customer
paid ZiG 100.35 when the rate was 27. That is US$3.7166..., which we always round to US$3.72 (half up,
to the cent). The system shows US$3.71. It happens on many sales, so the month total is short by a few dollars.

Please fix the rounding. Do not change how USD sales are handled.

## For the developer

A failing test shows the problem: `tests/test_bug_P1.py`.
Run the tests from the project folder with:

    python -m unittest discover -s tests -t .

Fix the code, not the tests. Do not change, add or delete anything in `tests/`.
