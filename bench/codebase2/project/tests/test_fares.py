import unittest
from decimal import Decimal

from kombifare.fares import fare

OFF_PEAK = "2026-11-03T11:00:00+02:00"


class FareTests(unittest.TestCase):
    def test_off_peak_adult(self):
        self.assertEqual(fare("CBD-HIGHFIELD", OFF_PEAK), Decimal("1.00"))

    def test_student_off_peak(self):
        self.assertEqual(fare("CBD-HIGHFIELD", OFF_PEAK, student=True), Decimal("0.80"))

    def test_zig_off_peak(self):
        self.assertEqual(fare("CBD-CHITUNGWIZA", OFF_PEAK, currency="ZiG", rate="26.8"), Decimal("40"))

    def test_zig_needs_rate(self):
        with self.assertRaises(ValueError):
            fare("CBD-HIGHFIELD", OFF_PEAK, currency="ZIG")
