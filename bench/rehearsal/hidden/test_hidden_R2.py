import unittest
from decimal import Decimal

from tokenshop.token import format_token

class HiddenR2(unittest.TestCase):
    def test_spaces(self):
        self.assertEqual(format_token('0000 1111 2222 3333 4444'), '0000-1111-2222-3333-4444')
    def test_length(self):
        with self.assertRaises(ValueError):
            format_token('123')
