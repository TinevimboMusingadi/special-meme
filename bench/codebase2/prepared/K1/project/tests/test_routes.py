import unittest
from decimal import Decimal

from kombifare.routes import UnknownRoute, band_fare, normalise_route, route_distance


class RouteTests(unittest.TestCase):
    def test_official_name(self):
        self.assertEqual(normalise_route("CBD - HIGHFIELD"), "CBD-HIGHFIELD")

    def test_reverse_direction(self):
        self.assertEqual(route_distance("HIGHFIELD-MBARE"), Decimal("7.3"))

    def test_unknown(self):
        with self.assertRaises(UnknownRoute):
            route_distance("CBD-BEITBRIDGE")

    def test_bands(self):
        self.assertEqual(band_fare("4.2"), Decimal("0.50"))
        self.assertEqual(band_fare("11.5"), Decimal("1.00"))
        self.assertEqual(band_fare("27"), Decimal("1.50"))
        self.assertEqual(band_fare("40"), Decimal("2.00"))
