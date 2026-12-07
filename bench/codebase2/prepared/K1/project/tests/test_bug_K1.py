import unittest
from datetime import date
from decimal import Decimal

from kombifare.fares import fare

class BugK1(unittest.TestCase):
    def test_evening_peak(self):
        self.assertEqual(fare('CBD-HIGHFIELD', '2026-11-03T17:15:00+02:00'), Decimal('1.20'))
