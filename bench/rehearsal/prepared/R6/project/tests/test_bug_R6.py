import unittest
from decimal import Decimal

from datetime import date
from tokenshop.timeutil import business_day

class BugR6(unittest.TestCase):
    def test_utc_late(self):
        self.assertEqual(business_day('2026-11-03T23:30:00Z'), date(2026, 11, 4))
