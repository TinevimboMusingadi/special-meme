import unittest
from decimal import Decimal

from tokenshop.token import valid_meter

class BugR1(unittest.TestCase):
    def test_valid_meter(self):
        self.assertTrue(valid_meter('37000000002'))
