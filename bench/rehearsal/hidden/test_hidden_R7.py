import unittest
from decimal import Decimal

from tokenshop.money import to_usd

class HiddenR7(unittest.TestCase):
    def test_mixed_case(self):
        self.assertEqual(to_usd('5', 'Usd', '27'), Decimal('5.00'))
    def test_unknown(self):
        with self.assertRaises(ValueError):
            to_usd('5', 'gbp', '27')
