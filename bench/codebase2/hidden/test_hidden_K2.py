import unittest
from datetime import date
from decimal import Decimal

from kombifare.routes import band_fare
from kombifare.fares import fare

class HiddenK2(unittest.TestCase):
    def test_band_edges(self):
        self.assertEqual(band_fare('15'), Decimal('1.00'))
        self.assertEqual(band_fare('30'), Decimal('1.50'))
        self.assertEqual(band_fare('5.01'), Decimal('1.00'))
    def test_budiriro(self):
        self.assertEqual(fare('CBD-BUDIRIRO', '2026-11-03T11:00:00+02:00'), Decimal('1.00'))
