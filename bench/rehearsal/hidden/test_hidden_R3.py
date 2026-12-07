import unittest
from decimal import Decimal

from datetime import date
from tokenshop.records import Sale
from tokenshop.report import daily_report

class HiddenR3(unittest.TestCase):
    def test_same_month_continues(self):
        a = Sale('A', '37000000002', '2026-11-02T10:00:00+02:00', Decimal('10'), 'USD', 'V')
        b = Sale('B', '37000000002', '2026-11-03T10:00:00+02:00', Decimal('10'), 'USD', 'V')
        r = daily_report([a, b], Decimal('27'))
        self.assertLess(r[date(2026, 11, 3)]['kwh'], Decimal('132.22'))
