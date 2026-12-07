"""Reading vendor sales files.

Format: a text file with a header row. Columns:
  sale_id, meter_no, timestamp, amount, currency, vendor_id
Vendors use comma or semicolon as the separator. Files saved from Excel start with a BOM.
Blank lines are ignored.
"""
import csv
import io
from dataclasses import dataclass
from decimal import Decimal

from .money import to_decimal

REQUIRED = ["sale_id", "meter_no", "timestamp", "amount", "currency", "vendor_id"]


class FormatError(ValueError):
    pass


@dataclass
class Sale:
    sale_id: str
    meter_no: str
    timestamp: str
    amount: Decimal
    currency: str
    vendor_id: str


def parse_text(text):
    lines = [ln for ln in text.splitlines() if ln.strip()]
    if not lines:
        return []
    delim = ";" if lines[0].count(";") > lines[0].count(",") else ","
    reader = csv.DictReader(io.StringIO("\n".join(lines)), delimiter=delim)
    header = [h.strip().lower() for h in (reader.fieldnames or [])]
    missing = [c for c in REQUIRED if c not in header]
    if missing:
        raise FormatError("missing columns: " + ", ".join(missing))
    sales = []
    for n, row in enumerate(reader, 1):
        row = {k.strip().lower(): (v or "").strip() for k, v in row.items() if k}
        try:
            amount = to_decimal(row["amount"].replace(" ", ""))
        except Exception:
            raise FormatError("line %d: bad amount %r" % (n, row["amount"]))
        sales.append(Sale(row["sale_id"], row["meter_no"], row["timestamp"], amount, row["currency"].upper(), row["vendor_id"]))
    return sales


def read_sales(path):
    with open(path, encoding="utf-8-sig") as f:
        return parse_text(f.read())
