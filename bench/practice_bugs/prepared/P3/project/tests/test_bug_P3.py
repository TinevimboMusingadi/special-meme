import os
import tempfile
import unittest

from tokenshop.records import read_sales


class BugP3(unittest.TestCase):
    def test_excel_file_with_bom(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "excel.csv")
            with open(p, "w", encoding="utf-8-sig") as f:
                f.write("sale_id,meter_no,timestamp,amount,currency,vendor_id\n")
                f.write("TK-7,37000000002,2026-11-03T08:15:00+02:00,2.00,USD,V-1\n")
            self.assertEqual(read_sales(p)[0].sale_id, "TK-7")
