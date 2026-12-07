import unittest
from decimal import Decimal

from tokenshop.records import parse_text, FormatError

class HiddenR5(unittest.TestCase):
    def test_third_row(self):
        h = 'sale_id,meter_no,timestamp,amount,currency,vendor_id\n'
        ok = 'TK-1,37000000002,2026-11-03T08:00:00+02:00,1.00,USD,V\n'
        with self.assertRaises(FormatError) as c:
            parse_text(h + ok + ok + 'TK-3,37000000002,2026-11-03T08:00:00+02:00,x,USD,V\n')
        self.assertIn('line 4', str(c.exception))
