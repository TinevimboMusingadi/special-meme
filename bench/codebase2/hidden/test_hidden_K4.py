import unittest
from datetime import date
from decimal import Decimal

from kombifare.money import round_cash, round_to_step

class HiddenK4(unittest.TestCase):
    def test_zig_half_up(self):
        self.assertEqual(round_cash('12.5', 'ZIG'), Decimal('13'))
    def test_usd_half_up(self):
        self.assertEqual(round_cash('0.25', 'USD'), Decimal('0.30'))
    def test_helper(self):
        self.assertEqual(round_to_step('0.65', '0.10'), Decimal('0.70'))
