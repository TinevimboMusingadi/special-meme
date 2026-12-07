import unittest
from datetime import date
from decimal import Decimal

from kombifare.routes import route_distance

class BugK3(unittest.TestCase):
    def test_lower_case(self):
        self.assertEqual(route_distance('cbd-mbare'), Decimal('5.0'))
