import unittest
from datetime import date

from kombifare.timeutil import business_day, is_peak, parse_ts


class TimeTests(unittest.TestCase):
    def test_naive_is_harare(self):
        self.assertEqual(parse_ts("2026-11-03T07:00:00").hour, 7)

    def test_utc_converted(self):
        self.assertEqual(parse_ts("2026-11-03T05:00:00Z").hour, 7)
        self.assertEqual(business_day("2026-11-03T22:30:00Z"), date(2026, 11, 4))

    def test_weekday_peaks(self):
        self.assertTrue(is_peak("2026-11-03T07:30:00+02:00"))   # Tuesday
        self.assertTrue(is_peak("2026-11-03T17:59:00+02:00"))
        self.assertFalse(is_peak("2026-11-03T12:00:00+02:00"))

    def test_sunday_no_peak(self):
        self.assertFalse(is_peak("2026-11-08T07:30:00+02:00"))
