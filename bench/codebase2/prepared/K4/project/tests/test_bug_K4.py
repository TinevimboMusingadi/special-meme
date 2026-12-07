import unittest
from datetime import date
from decimal import Decimal

from kombifare.fares import fare

class BugK4(unittest.TestCase):
    def test_student_peak(self):
        self.assertEqual(fare('CBD-MBARE', '2026-11-03T07:30:00+02:00', student=True), Decimal('0.50'))
