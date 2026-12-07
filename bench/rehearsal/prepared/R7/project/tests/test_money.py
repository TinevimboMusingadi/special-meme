import unittest
from decimal import Decimal

from tokenshop.money import round_cents, to_usd, usd_to_zig, zig_to_usd


class MoneyTests(unittest.TestCase):
    def test_exact_conversion(self):
        self.assertEqual(zig_to_usd("270", "27"), Decimal("10.00"))

    def test_usd_to_zig_exact(self):
        self.assertEqual(usd_to_zig("10", "26.5"), Decimal("265.00"))

    def test_to_usd_passes_usd_through(self):
        self.assertEqual(to_usd("12.5", "usd", "27"), Decimal("12.50"))

    def test_thousands_separator(self):
        self.assertEqual(to_usd("1,350", "ZiG", "27"), Decimal("50.00"))

    def test_bad_rate(self):
        with self.assertRaises(ValueError):
            zig_to_usd("100", "0")

    def test_unknown_currency(self):
        with self.assertRaises(ValueError):
            to_usd("1", "EUR", "27")

    def test_round_cents_keeps_two_places(self):
        self.assertEqual(round_cents("4"), Decimal("4.00"))
