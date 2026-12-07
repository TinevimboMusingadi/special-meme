import unittest
from decimal import Decimal

from tokenshop.tariff import levy, units_for_amount


class TariffTests(unittest.TestCase):
    def test_levy(self):
        self.assertEqual(levy("10"), Decimal("0.60"))

    def test_small_first_purchase(self):
        self.assertEqual(units_for_amount("1"), Decimal("23.50"))

    def test_first_purchase_crosses_block(self):
        self.assertEqual(units_for_amount("10"), Decimal("132.22"))

    def test_big_first_purchase_all_blocks(self):
        self.assertEqual(units_for_amount("50"), Decimal("425.00"))

    def test_zero(self):
        self.assertEqual(units_for_amount("0"), Decimal("0.00"))
