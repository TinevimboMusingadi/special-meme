import unittest
from datetime import date
from decimal import Decimal

from kombifare.fares import fare

class HiddenK1(unittest.TestCase):
    def test_long_route_peak(self):
        self.assertEqual(fare('CBD-CHITUNGWIZA', '2026-11-03T07:00:00+02:00'), Decimal('1.80'))
    def test_student_peak(self):
        self.assertEqual(fare('CBD-HIGHFIELD', '2026-11-03T07:00:00+02:00', student=True), Decimal('0.90'))
    def test_zig_peak(self):
        self.assertEqual(fare('CBD-AVONDALE', '2026-11-03T16:30:00+02:00', currency='ZIG', rate='26.8'), Decimal('16'))
