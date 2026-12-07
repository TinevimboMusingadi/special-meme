import unittest
from decimal import Decimal

from tokenshop.money import zig_to_usd


class BugP1(unittest.TestCase):
    def test_zig_rounds_half_up(self):
        self.assertEqual(zig_to_usd("100.35", "27"), Decimal("3.72"))
