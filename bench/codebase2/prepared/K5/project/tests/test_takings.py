import unittest
from datetime import date
from decimal import Decimal

from kombifare.takings import Departure, daily_takings


class TakingsTests(unittest.TestCase):
    def test_single_passenger_departures(self):
        rows = daily_takings([
            Departure("2026-11-03T07:10:00+02:00", "ACB 1234", "CBD-HIGHFIELD", 1, Decimal("1.20")),
            Departure("2026-11-03T08:40:00+02:00", "ACB 1234", "MBARE-HIGHFIELD", 1, Decimal("1.20")),
        ], "27")
        row = rows[date(2026, 11, 3)]
        self.assertEqual(row["departures"], 2)
        self.assertEqual(row["gross_usd"], Decimal("2.40"))

    def test_days_in_order(self):
        rows = daily_takings([
            Departure("2026-11-04T07:00:00+02:00", "K1", "CBD-MBARE", 1, Decimal("0.60")),
            Departure("2026-11-03T07:00:00+02:00", "K1", "CBD-MBARE", 1, Decimal("0.60")),
        ], "27")
        self.assertEqual(list(rows), [date(2026, 11, 3), date(2026, 11, 4)])

    def test_empty(self):
        self.assertEqual(len(daily_takings([], "27")), 0)
