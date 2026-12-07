"""Daily sales report."""
from collections import OrderedDict
from decimal import Decimal

from .dedupe import remove_duplicates
from .money import to_usd
from .tariff import units_for_amount
from .timeutil import business_day, month_key


def daily_report(sales, rate):
    """Return {date: {"sales": n, "usd": Decimal, "kwh": Decimal}} in date order.

    Duplicates are removed first. ZiG sales are converted at `rate` (ZiG per USD).
    kWh use the stepped tariff, counting what each meter bought earlier in the same month.
    """
    sales = remove_duplicates(sales)
    sales = sorted(sales, key=lambda s: (business_day(s.timestamp), s.timestamp))
    bought = {}
    out = OrderedDict()
    for s in sales:
        day = business_day(s.timestamp)
        usd = to_usd(s.amount, s.currency, rate)
        key = (s.meter_no, month_key(s.timestamp))
        kwh = units_for_amount(usd, bought.get(key, 0))
        bought[key] = bought.get(key, 0) + kwh
        row = out.setdefault(day, {"sales": 0, "usd": Decimal("0.00"), "kwh": Decimal("0.00")})
        row["sales"] += 1
        row["usd"] += s.amount
        row["kwh"] += kwh
    return out
