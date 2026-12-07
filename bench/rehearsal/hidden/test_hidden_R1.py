import unittest
from decimal import Decimal

from tokenshop.token import valid_meter, luhn_ok

class HiddenR1(unittest.TestCase):
    def test_luhn_vectors(self):
        self.assertTrue(luhn_ok('79927398713'))
        self.assertFalse(luhn_ok('79927398710'))
    def test_bad_digit(self):
        self.assertFalse(valid_meter('37000000003'))
    def test_dashes(self):
        self.assertTrue(valid_meter('370-0000-0002'))
