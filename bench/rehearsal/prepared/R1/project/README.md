# tokenshop

Prepaid electricity token sales for Chiedza Power Company (fictional).

Vendors (shops, mobile money agents) sell tokens to customers. Each day they upload a sales file.
This program reads the files, removes duplicate records, converts ZiG to USD, works out the kWh
for each sale and makes the daily report.

Run the tests:

    python -m unittest discover -s tests -t .
