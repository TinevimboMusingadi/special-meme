import unittest
from datetime import date
from decimal import Decimal

from kombifare.routes import UnknownRoute, normalise_route, route_distance

class HiddenK3(unittest.TestCase):
    def test_to_word(self):
        self.assertEqual(normalise_route(' cbd to highfield '), 'CBD-HIGHFIELD')
    def test_mixed_reverse(self):
        self.assertEqual(route_distance('Highfield _- mbare'), Decimal('7.3'))
    def test_unknown(self):
        with self.assertRaises(UnknownRoute):
            route_distance('cbd-beitbridge')
