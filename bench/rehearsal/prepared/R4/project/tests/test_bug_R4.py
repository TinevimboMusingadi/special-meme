import unittest
from decimal import Decimal

from datetime import date
from tokenshop.records import Sale
from tokenshop.report import daily_report

class BugR4(unittest.TestCase):
    def test_zig_converted(self):
        a = Sale('A', '37000000002', '2026-11-06T10:00:00+02:00', Decimal('270'), 'ZIG', 'V')
        r = daily_report([a], Decimal('27'))
        self.assertEqual(r[date(2026, 11, 6)]['usd'], Decimal('10.00'))
