import unittest
from decimal import Decimal

from datetime import date
from tokenshop.records import Sale
from tokenshop.report import daily_report

class HiddenR4(unittest.TestCase):
    def test_mixed(self):
        a = Sale('A', '37000000002', '2026-11-06T10:00:00+02:00', Decimal('100.35'), 'ZIG', 'V')
        b = Sale('B', '37000000002', '2026-11-06T11:00:00+02:00', Decimal('2.675'), 'USD', 'V')
        r = daily_report([a, b], Decimal('27'))
        self.assertEqual(r[date(2026, 11, 6)]['usd'], Decimal('6.40'))
