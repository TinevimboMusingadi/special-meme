# Bug report K3: Routes typed in small letters are rejected

Bug ID: K3

**From:** Conductors' WhatsApp group

The new tills send the route in small letters, like `cbd-mbare` or `cbd to highfield`. The fare screen then fails with `UnknownRoute: unknown route: cbd-mbare`. Typed in capitals it works. A route that does not exist, like town to Beitbridge, must still be refused.

## For the developer

A failing test shows the problem: `tests/test_bug_K3.py`.
Run the tests from the project folder with:

    python -m unittest discover -s tests -t .

Fix the code, not the tests. Do not change, add or delete anything in `tests/`.
