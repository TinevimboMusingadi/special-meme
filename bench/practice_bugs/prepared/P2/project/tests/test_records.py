import os
import tempfile
import unittest
from decimal import Decimal

from tokenshop.records import FormatError, parse_text, read_sales

HEADER = "sale_id,meter_no,timestamp,amount,currency,vendor_id\n"


class RecordTests(unittest.TestCase):
    def test_parse_comma_file(self):
        sales = parse_text(HEADER + "TK-1,37000000002,2026-11-03T08:15:00+02:00,10.00,usd,V-1\n")
        self.assertEqual(len(sales), 1)
        self.assertEqual(sales[0].amount, Decimal("10.00"))
        self.assertEqual(sales[0].currency, "USD")

    def test_semicolon_file(self):
        text = HEADER.replace(",", ";") + "TK-1;37000000002;2026-11-03T08:15:00+02:00;5.50;ZiG;V-1\n"
        self.assertEqual(parse_text(text)[0].amount, Decimal("5.50"))

    def test_missing_column(self):
        with self.assertRaises(FormatError):
            parse_text("sale_id,amount\nTK-1,10\n")

    def test_bad_amount(self):
        with self.assertRaises(FormatError):
            parse_text(HEADER + "TK-1,37000000002,2026-11-03T08:15:00+02:00,ten,USD,V-1\n")

    def test_read_sample_file(self):
        here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        sales = read_sales(os.path.join(here, "data", "sample_sales.csv"))
        self.assertEqual([s.sale_id for s in sales], ["TK-0001", "TK-0002", "TK-0003"])

    def test_read_plain_file(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "s.csv")
            with open(p, "w", encoding="utf-8") as f:
                f.write(HEADER + "TK-9,37000000010,2026-11-03T08:15:00+02:00,1.00,USD,V-2\n")
            self.assertEqual(read_sales(p)[0].sale_id, "TK-9")
