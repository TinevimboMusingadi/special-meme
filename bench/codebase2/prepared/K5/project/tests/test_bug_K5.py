import unittest
from datetime import date
from decimal import Decimal

from kombifare.takings import Departure, daily_takings

class BugK5(unittest.TestCase):
    def test_full_kombi(self):
        rows = daily_takings([Departure('2026-11-03T17:00:00+02:00', 'ACB 1234', 'CBD-CHITUNGWIZA', 18, Decimal('1.80'))], '27')
        row = rows[date(2026, 11, 3)]
        self.assertEqual(row['gross_usd'], Decimal('32.40'))
        self.assertEqual(row['net_usd'], Decimal('30.40'))
