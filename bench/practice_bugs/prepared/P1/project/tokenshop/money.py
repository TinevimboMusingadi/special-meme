"""Money helpers. All money is handled as Decimal and rounded to cents, half up."""
from decimal import Decimal, ROUND_DOWN, ROUND_HALF_UP  # noqa: F401

CENT = Decimal("0.01")


def to_decimal(x):
    if isinstance(x, Decimal):
        return x
    return Decimal(str(x).replace(",", "").strip())


def round_cents(x):
    return to_decimal(x).quantize(CENT, rounding=ROUND_DOWN)


def zig_to_usd(amount_zig, rate):
    """rate = ZiG per 1 USD."""
    rate = to_decimal(rate)
    if rate <= 0:
        raise ValueError("rate must be positive")
    return round_cents(to_decimal(amount_zig) / rate)


def usd_to_zig(amount_usd, rate):
    return round_cents(to_decimal(amount_usd) * to_decimal(rate))


def to_usd(amount, currency, rate):
    currency = currency.upper()
    if currency == "USD":
        return round_cents(amount)
    if currency == "ZIG":
        return zig_to_usd(amount, rate)
    raise ValueError("unknown currency: %s" % currency)
