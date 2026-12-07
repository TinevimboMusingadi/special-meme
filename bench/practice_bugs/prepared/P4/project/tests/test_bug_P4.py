import unittest
from decimal import Decimal

from tokenshop.dedupe import remove_duplicates
from tokenshop.records import Sale


class BugP4(unittest.TestCase):
    def test_case_and_space_duplicates(self):
        a = Sale("TK-0091", "37000000002", "2026-11-05T08:00:00+02:00", Decimal("20"), "USD", "V")
        b = Sale("tk-0091 ", "37000000002", "2026-11-05T08:01:00+02:00", Decimal("20"), "USD", "V")
        self.assertEqual(len(remove_duplicates([a, b])), 1)
