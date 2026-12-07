import unittest
from datetime import date
from decimal import Decimal

from kombifare.takings import Departure, daily_takings

class HiddenK5(unittest.TestCase):
    def test_zig_full(self):
        rows = daily_takings([Departure('2026-11-03T07:00:00+02:00', 'K2', 'CBD-MBARE', 15, Decimal('27'), 'ZiG')], '27')
        self.assertEqual(rows[date(2026, 11, 3)]['gross_usd'], Decimal('15.00'))
    def test_zig_total_converted_once(self):
        rows = daily_takings([Departure('2026-11-03T07:00:00+02:00', 'K2', 'CBD-MBARE', 15, Decimal('20'), 'ZIG')], '26.8')
        self.assertEqual(rows[date(2026, 11, 3)]['gross_usd'], Decimal('11.19'))
    def test_no_rank_fee_outside_town(self):
        rows = daily_takings([Departure('2026-11-03T07:00:00+02:00', 'K3', 'MBARE-HIGHFIELD', 10, Decimal('1.20'))], '27')
        row = rows[date(2026, 11, 3)]
        self.assertEqual(row['passengers'], 10)
        self.assertEqual(row['rank_fees'], Decimal('0.00'))
        self.assertEqual(row['net_usd'], Decimal('12.00'))
