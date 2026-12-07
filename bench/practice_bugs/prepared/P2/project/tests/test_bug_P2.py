import unittest
from datetime import date

from tokenshop.timeutil import business_day


class BugP2(unittest.TestCase):
    def test_after_midnight_harare(self):
        self.assertEqual(business_day("2026-11-04T00:30:00+02:00"), date(2026, 11, 4))
