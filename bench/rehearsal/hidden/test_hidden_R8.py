import unittest
from decimal import Decimal

from tokenshop.records import parse_text, FormatError

class HiddenR8(unittest.TestCase):
    def test_mixed(self):
        s = parse_text(' Sale_Id ,Meter_No,Timestamp,Amount,Currency,Vendor_Id\nTK-1,37000000002,2026-11-03T08:00:00+02:00,1.00,usd,V\n')
        self.assertEqual(s[0].currency, 'USD')
    def test_missing_still_detected(self):
        with self.assertRaises(FormatError):
            parse_text('SALE_ID,METER_NO\nA,B\n')
