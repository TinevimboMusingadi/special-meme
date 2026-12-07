"""Times. Kombi operators work in Harare time (CAT, UTC+2, no daylight saving).

Tills send ISO times. Some end in Z (UTC) or carry an offset; a time without an offset is already
Harare time.

Peak hours, Monday to Friday only, in Harare time:
  morning peak   06:00 to 08:59
  evening peak   16:00 to 18:59
Saturdays and Sundays have no peak at all.
"""
from datetime import datetime, timedelta, timezone

CAT = timezone(timedelta(hours=2), "CAT")
PEAKS = [(6, 9), (16, 19)]  # [start hour, end hour)


def parse_ts(text):
    """Parse an ISO time and return it as an aware datetime in Harare time."""
    text = text.strip()
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    dt = datetime.fromisoformat(text)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=CAT)
    return dt.astimezone(CAT)


def business_day(text):
    """The day a departure counts for: its date in Harare time."""
    return parse_ts(text).date()


def is_peak(text):
    """True if the time falls in a weekday peak (see the module docstring)."""
    dt = parse_ts(text)
    if dt.weekday() >= 5:
        return False
    return any(start <= dt.hour < end for start, end in PEAKS)
