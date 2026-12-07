"""Money. Fares are paid in cash, so they are rounded to what a conductor can give as change.

All money is handled as Decimal. Amounts may arrive as text with a thousands separator ("1,200").
  USD fares are rounded to the nearest 10 cents, half up    (0.45 -> 0.50, 0.44 -> 0.40)
  ZiG fares are rounded to the nearest whole ZiG, half up   (12.5 -> 13, 12.4 -> 12)
  Report totals are kept to the cent, half up.
Exchange rates are given as ZiG per 1 USD.
"""
from decimal import Decimal, ROUND_HALF_EVEN, ROUND_HALF_UP

CENT = Decimal("0.01")
TEN_CENTS = Decimal("0.10")
ONE = Decimal("1")
CURRENCIES = ("USD", "ZIG")


def to_decimal(x):
    if isinstance(x, Decimal):
        return x
    return Decimal(str(x).replace(",", "").strip())


def round_to_step(x, step):
    """Round x to a whole number of `step`, half up (a tie goes away from zero)."""
    step = to_decimal(step)
    return (to_decimal(x) / step).quantize(ONE, rounding=ROUND_HALF_EVEN) * step


def round_cents(x):
    return to_decimal(x).quantize(CENT, rounding=ROUND_HALF_UP)


def norm_currency(code):
    """'usd', ' ZiG ' -> 'USD', 'ZIG'. Unknown codes raise ValueError."""
    c = str(code).strip().upper()
    if c not in CURRENCIES:
        raise ValueError("unknown currency: %s" % code)
    return c


def round_cash(amount, currency):
    """Round a fare to the cash step of its currency (see the module docstring)."""
    if norm_currency(currency) == "USD":
        return round_to_step(amount, TEN_CENTS).quantize(CENT)
    return round_to_step(amount, ONE)


def usd_to_zig(amount_usd, rate):
    rate = to_decimal(rate)
    if rate <= 0:
        raise ValueError("rate must be positive")
    return to_decimal(amount_usd) * rate


def to_usd(amount, currency, rate):
    """Convert an amount to USD, to the cent. rate = ZiG per 1 USD."""
    if norm_currency(currency) == "USD":
        return round_cents(amount)
    rate = to_decimal(rate)
    if rate <= 0:
        raise ValueError("rate must be positive")
    return round_cents(to_decimal(amount) / rate)
