"""Stepped domestic tariff. The price per kWh goes up as a customer buys more in one month.

A levy of 6% is taken off every purchase first. The rest buys units:
  first 50 kWh in the month      USD 0.04 per kWh
  next 150 kWh (51 to 200)       USD 0.09 per kWh
  above 200 kWh                  USD 0.14 per kWh
"""
from decimal import Decimal, ROUND_DOWN

from .money import round_cents, to_decimal

LEVY = Decimal("0.06")
BLOCKS = [(Decimal("50"), Decimal("0.04")), (Decimal("200"), Decimal("0.09")), (None, Decimal("0.14"))]
KWH = Decimal("0.01")


def levy(amount_usd):
    return round_cents(to_decimal(amount_usd) * LEVY)


def units_for_amount(amount_usd, bought_this_month_kwh=0):
    """kWh for a purchase, given the kWh the meter already bought this month."""
    money = to_decimal(amount_usd) - levy(amount_usd)
    used = to_decimal(bought_this_month_kwh)
    units = Decimal("0")
    for limit, price in BLOCKS:
        if money <= 0:
            break
        if limit is not None and used >= limit:
            continue
        room = None if limit is None else limit - used
        can_buy = money / price
        take = can_buy if room is None or can_buy <= room else room
        units += take
        used += take
        money -= take * price
    return units.quantize(KWH, rounding=ROUND_DOWN)
