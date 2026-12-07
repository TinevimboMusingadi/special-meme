import unittest
from datetime import date

from tokenshop.timeutil import business_day, month_key, parse_ts


class TimeTests(unittest.TestCase):
    def test_midday_with_offset(self):
        self.assertEqual(business_day("2026-11-03T12:00:00+02:00"), date(2026, 11, 3))

    def test_midday_utc(self):
        self.assertEqual(business_day("2026-11-03T10:00:00Z"), date(2026, 11, 3))

    def test_parse_keeps_instant(self):
        a = parse_ts("2026-11-03T12:00:00+02:00")
        b = parse_ts("2026-11-03T10:00:00Z")
        self.assertEqual(a, b)

    def test_month_key(self):
        self.assertEqual(month_key("2026-11-15T09:00:00+02:00"), "2026-11")
