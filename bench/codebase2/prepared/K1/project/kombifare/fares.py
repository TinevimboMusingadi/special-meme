"""Passenger fares.

  fare = band fare for the route's distance (routes.band_fare)
         + a peak surcharge of 20% on weekday peak trips (timeutil.is_peak)
         - a student discount of 25% (school uniform or student card), applied after the surcharge
then rounded to cash (money.round_cash) in the currency the passenger pays.
A ZiG fare is the USD fare converted at the day's rate (ZiG per USD), then rounded to cash.
"""
from decimal import Decimal

from .money import norm_currency, round_cash, usd_to_zig
from .routes import band_fare, route_distance
from .timeutil import is_peak

PEAK_SURCHARGE = Decimal("0.30")
STUDENT_DISCOUNT = Decimal("0.25")


def fare(route, when, student=False, currency="USD", rate=None):
    """Cash fare for one passenger on `route` departing at ISO time `when`."""
    usd = band_fare(route_distance(route))
    if is_peak(when):
        usd = usd * (1 + PEAK_SURCHARGE)
    if student:
        usd = usd * (1 - STUDENT_DISCOUNT)
    if norm_currency(currency) == "ZIG":
        if rate is None:
            raise ValueError("a ZiG fare needs the day's rate")
        return round_cash(usd_to_zig(usd, rate), "ZIG")
    return round_cash(usd, "USD")
