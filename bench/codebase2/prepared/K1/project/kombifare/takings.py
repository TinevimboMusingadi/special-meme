"""Daily takings sheet for a kombi owner.

Each record is one departure: when it left, which kombi, the route, how many passengers paid and the
fare each passenger paid, in USD or ZiG. For every Harare day the sheet shows:
  departures   number of departures
  passengers   total paying passengers
  gross_usd    all fares collected, in USD (ZiG converted at `rate` ZiG per USD), to the cent
  rank_fees    US$2.00 for every departure that leaves a city rank (a route that starts at CBD)
  net_usd      gross_usd - rank_fees
Days are listed in date order.
"""
from collections import OrderedDict
from dataclasses import dataclass
from decimal import Decimal

from .money import to_decimal, to_usd
from .routes import normalise_route
from .timeutil import business_day, parse_ts

RANK_FEE = Decimal("2.00")
CITY_RANK = "CBD"


@dataclass
class Departure:
    departed: str
    kombi: str
    route: str
    passengers: int
    fare: Decimal
    currency: str = "USD"


def daily_takings(departures, rate):
    days = {}
    for d in sorted(departures, key=lambda d: parse_ts(d.departed)):
        row = days.setdefault(business_day(d.departed), {
            "departures": 0, "passengers": 0, "gross_usd": Decimal("0.00"), "rank_fees": Decimal("0.00"),
            "net_usd": Decimal("0.00")})
        gross = to_usd(to_decimal(d.fare) * d.passengers, d.currency, rate)
        row["departures"] += 1
        row["passengers"] += d.passengers
        row["gross_usd"] += gross
        if normalise_route(d.route).startswith(CITY_RANK + "-"):
            row["rank_fees"] += RANK_FEE
        row["net_usd"] = row["gross_usd"] - row["rank_fees"]
    return OrderedDict(sorted(days.items()))
