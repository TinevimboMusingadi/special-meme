import unittest
from decimal import Decimal

from kombifare.money import norm_currency, round_cash, round_cents, to_usd, usd_to_zig


class MoneyTests(unittest.TestCase):
    def test_usd_cash_rounds_to_ten_cents(self):
        self.assertEqual(round_cash("0.44", "USD"), Decimal("0.40"))
        self.assertEqual(round_cash("1.26", "usd"), Decimal("1.30"))

    def test_zig_cash_whole(self):
        self.assertEqual(round_cash("16.4", "ZiG"), Decimal("16"))

    def test_currency_codes(self):
        self.assertEqual(norm_currency(" zig "), "ZIG")
        with self.assertRaises(ValueError):
            norm_currency("ZAR")

    def test_to_usd(self):
        self.assertEqual(to_usd("1,350", "ZIG", "27"), Decimal("50.00"))
        self.assertEqual(to_usd("2.5", "USD", "27"), Decimal("2.50"))

    def test_bad_rate(self):
        with self.assertRaises(ValueError):
            usd_to_zig("1", "0")

    def test_round_cents(self):
        self.assertEqual(round_cents("3"), Decimal("3.00"))
