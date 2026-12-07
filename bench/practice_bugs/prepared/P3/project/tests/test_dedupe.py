import unittest
from decimal import Decimal

from tokenshop.dedupe import remove_duplicates
from tokenshop.records import Sale


def sale(sid, amount="1.00"):
    return Sale(sid, "37000000002", "2026-11-03T08:00:00+02:00", Decimal(amount), "USD", "V-1")


class DedupeTests(unittest.TestCase):
    def test_exact_duplicate_removed(self):
        self.assertEqual(len(remove_duplicates([sale("TK-1"), sale("TK-1")])), 1)

    def test_different_ids_kept(self):
        self.assertEqual(len(remove_duplicates([sale("TK-1"), sale("TK-2")])), 2)

    def test_order_kept(self):
        out = remove_duplicates([sale("TK-3"), sale("TK-1"), sale("TK-2")])
        self.assertEqual([s.sale_id for s in out], ["TK-3", "TK-1", "TK-2"])
