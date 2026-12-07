import unittest
from decimal import Decimal

from tokenshop.money import to_usd

class BugR7(unittest.TestCase):
    def test_lower_case(self):
        self.assertEqual(to_usd('270', 'zig', '27'), Decimal('10.00'))
