import unittest
from decimal import Decimal

from tokenshop.tariff import units_for_amount


class BugP5(unittest.TestCase):
    def test_second_purchase_uses_higher_blocks(self):
        self.assertEqual(units_for_amount("10", 180), Decimal("74.28"))
