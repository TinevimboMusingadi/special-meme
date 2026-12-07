"""Meter numbers and token display."""


def luhn_ok(digits):
    total = 0
    for i, ch in enumerate(reversed(digits)):
        d = int(ch)
        if i % 2 == 1:
            d *= 2
            if d > 9:
                d -= 9
        total += d
    return total % 10 == 0


def valid_meter(meter_no):
    """A meter number has 11 digits and a Luhn check digit."""
    m = meter_no.replace(" ", "").replace("-", "")
    return len(m) == 11 and m.isdigit() and luhn_ok(m)


def format_token(token):
    """20 digits shown in five groups of four: 1234-5678-9012-3456-7890."""
    t = "".join(ch for ch in token if ch.isdigit())
    if len(t) != 20:
        raise ValueError("a token has 20 digits")
    return "-".join(t[i:i + 5] for i in range(0, 20, 4))
