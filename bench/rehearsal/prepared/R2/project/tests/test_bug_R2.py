import unittest
from decimal import Decimal

from tokenshop.token import format_token

class BugR2(unittest.TestCase):
    def test_groups(self):
        self.assertEqual(format_token('12345678901234567890'), '1234-5678-9012-3456-7890')
