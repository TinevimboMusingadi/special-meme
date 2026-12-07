import unittest
from datetime import date
from decimal import Decimal

from kombifare.fares import fare

class BugK2(unittest.TestCase):
    def test_five_km(self):
        self.assertEqual(fare('CBD-MBARE', '2026-11-03T11:00:00+02:00'), Decimal('0.50'))
