import unittest

from tokenshop.token import format_token, valid_meter


class TokenTests(unittest.TestCase):
    def test_format(self):
        self.assertEqual(format_token("12345678901234567890"), "1234-5678-9012-3456-7890")

    def test_format_ignores_spaces(self):
        self.assertEqual(format_token("1234 5678 9012 3456 7890"), "1234-5678-9012-3456-7890")

    def test_format_wrong_length(self):
        with self.assertRaises(ValueError):
            format_token("1234")

    def test_valid_meter(self):
        self.assertTrue(valid_meter("37000000002"))
        self.assertTrue(valid_meter("370-0000-0010"))

    def test_invalid_meter(self):
        self.assertFalse(valid_meter("37000000003"))
        self.assertFalse(valid_meter("3700000000"))
