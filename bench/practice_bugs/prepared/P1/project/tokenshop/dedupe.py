"""Vendors sometimes upload the same sale twice (a retry after a network error).
The sale_id is the same, but the vendor system may change its case or add spaces."""


def normalise_id(sale_id):
    return sale_id.strip().upper()


def remove_duplicates(sales):
    """Keep the first record of each sale_id, in the original order."""
    seen = set()
    out = []
    for s in sales:
        key = normalise_id(s.sale_id)
        if key in seen:
            continue
        seen.add(key)
        out.append(s)
    return out
