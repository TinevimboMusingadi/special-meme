# Bug report P3: Import fails for files saved from Excel

Bug ID: P3

**Subject:** URGENT - upload error for Mutare vendors

When vendors save the sales file from Excel (CSV UTF-8) the import stops with:

    tokenshop.records.FormatError: missing columns: sale_id

The file looks fine in Notepad and the sale_id column is there. Files from our own app import fine.
About 40 vendors use Excel, so their sales are missing from today's report.

## For the developer

A failing test shows the problem: `tests/test_bug_P3.py`.
Run the tests from the project folder with:

    python -m unittest discover -s tests -t .

Fix the code, not the tests. Do not change, add or delete anything in `tests/`.
