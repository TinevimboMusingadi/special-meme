import unittest
from decimal import Decimal

from tokenshop.records import parse_text, FormatError

class BugR5(unittest.TestCase):
    def test_line_number(self):
        with self.assertRaises(FormatError) as c:
            parse_text('sale_id,meter_no,timestamp,amount,currency,vendor_id\nTK-1,37000000002,2026-11-03T08:00:00+02:00,abc,USD,V\n')
        self.assertIn('line 2', str(c.exception))
