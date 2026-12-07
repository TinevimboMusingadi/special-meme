import unittest
from decimal import Decimal

from datetime import timedelta
from tokenshop.timeutil import parse_ts, month_key

class HiddenR6(unittest.TestCase):
    def test_parse_ts_in_cat(self):
        self.assertEqual(parse_ts('2026-11-03T10:00:00Z').utcoffset(), timedelta(hours=2))
    def test_month_rollover(self):
        self.assertEqual(month_key('2026-11-30T23:00:00Z'), '2026-12')
