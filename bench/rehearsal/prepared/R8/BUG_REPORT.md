# Bug report R8: Files with capital-letter headers are rejected (no test yet)

Bug ID: R8

**From:** Gweru office

Files from the new accounting package have headers in capitals: `SALE_ID,METER_NO,TIMESTAMP,AMOUNT,CURRENCY,VENDOR_ID`. The import fails with `FormatError: missing columns: sale_id, meter_no, timestamp, amount, currency, vendor_id`, although every column is there.

## For the developer

There is no failing test for this one yet; the customer's example above shows the problem.
Run the tests from the project folder with:

    python -m unittest discover -s tests -t .

Fix the code, not the tests. Do not change, add or delete anything in `tests/`.
