import os
import unittest
from datetime import date
from decimal import Decimal

from tokenshop.records import read_sales
from tokenshop.report import daily_report

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class ReportTests(unittest.TestCase):
    def test_sample_report(self):
        sales = read_sales(os.path.join(HERE, "data", "sample_sales.csv"))
        rep = daily_report(sales, "27")
        self.assertEqual(list(rep), [date(2026, 11, 3)])
        row = rep[date(2026, 11, 3)]
        self.assertEqual(row["sales"], 3)
        self.assertEqual(row["usd"], Decimal("25.00"))

    def test_empty(self):
        self.assertEqual(len(daily_report([], "27")), 0)
