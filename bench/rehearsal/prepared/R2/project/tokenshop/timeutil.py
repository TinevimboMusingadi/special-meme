"""Times. Chiedza Power works in Harare time (CAT, UTC+2, no daylight saving).

Vendors send ISO times. Some include an offset (+02:00 or Z), some do not. A time without an
offset is already Harare time.
"""
from datetime import datetime, timedelta, timezone

CAT = timezone(timedelta(hours=2), "CAT")


def parse_ts(text):
    text = text.strip()
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    dt = datetime.fromisoformat(text)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=CAT)
    return dt.astimezone(CAT)


def business_day(text):
    """The report day of a sale is its date in Harare time."""
    return parse_ts(text).date()


def month_key(text):
    d = business_day(text)
    return "%04d-%02d" % (d.year, d.month)
