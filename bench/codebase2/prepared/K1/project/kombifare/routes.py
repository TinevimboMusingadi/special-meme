"""Routes and distance bands for Harare commuter omnibuses (kombis).

Official route names are FROM-TO in capitals, for example "CBD-MBARE". Conductors type them in many
ways: lower case, spaces or underscores around the dash, extra spaces, or the word "to"
("cbd to mbare"). normalise_route() turns all of these into the official name. A route is the same
in both directions: "MBARE-CBD" is the CBD-MBARE route.

Adult one-way fares go by distance band (USD):
  up to and including 5 km     0.50
  over 5 km, up to 15 km       1.00
  over 15 km, up to 30 km      1.50
  over 30 km                   2.00
"""
import re
from decimal import Decimal

from .money import to_decimal

ROUTES = {
    "CBD-AVONDALE": Decimal("4.2"),
    "CBD-MBARE": Decimal("5.0"),
    "CBD-HIGHFIELD": Decimal("11.5"),
    "CBD-BUDIRIRO": Decimal("15.0"),
    "CBD-CHITUNGWIZA": Decimal("27.0"),
    "CBD-NORTON": Decimal("40.0"),
    "MBARE-HIGHFIELD": Decimal("7.3"),
}
BANDS = [(Decimal("5"), Decimal("0.50")), (Decimal("15"), Decimal("1.00")), (Decimal("30"), Decimal("1.50")),
         (None, Decimal("2.00"))]


class UnknownRoute(ValueError):
    pass


def normalise_route(name):
    s = str(name).strip().upper()
    s = re.sub(r"\s+TO\s+", "-", s)
    s = re.sub(r"[\s_]*-[\s_]*", "-", s)
    return re.sub(r"[\s_]+", " ", s)


def route_distance(name):
    """Distance in km of a route, in either direction. Unknown routes raise UnknownRoute."""
    key = normalise_route(name)
    if key in ROUTES:
        return ROUTES[key]
    a, _, b = key.partition("-")
    if b and "%s-%s" % (b, a) in ROUTES:
        return ROUTES["%s-%s" % (b, a)]
    raise UnknownRoute("unknown route: %s" % name)


def band_fare(km):
    """Adult USD fare for a distance, from BANDS (see the module docstring)."""
    km = to_decimal(km)
    for limit, price in BANDS:
        if limit is None or km <= limit:
            return price
    raise AssertionError("unreachable")
