import unittest
from datetime import date
from decimal import Decimal

from kombifare.timeutil import is_peak

class HiddenK6(unittest.TestCase):
    def test_saturday_evening(self):
        self.assertFalse(is_peak('2026-11-07T17:00:00+02:00'))
    def test_saturday_utc(self):
        self.assertFalse(is_peak('2026-11-07T05:30:00Z'))
    def test_friday_still_peak(self):
        self.assertTrue(is_peak('2026-11-06T07:30:00+02:00'))
