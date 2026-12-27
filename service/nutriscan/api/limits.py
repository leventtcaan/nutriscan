"""Bounds on the work one request may cause, and whose quota it uses.

Text length alone does not bound the work: each different unread name is compared with the whole dictionary, a long run
of digits makes the percentage pattern backtrack, and nested brackets or colons recurse. A text over a bound is refused
(422). It is never shortened: a result for part of a label could miss an ingredient (red line 3)."""
import copy
import ipaddress
import re

MAX_DISTINCT_NAMES = 300        # the most any of our 83 real labels needs is 192
MAX_NAME_CHARS = 6000           # all different names together; the most any of the 83 needs is 2,384
MAX_DIGIT_RUN = 40              # a barcode has at most 14 digits
_DIGIT_RUN = re.compile(rf"\d{{{MAX_DIGIT_RUN + 1}}}")


class TextTooComplex(ValueError):
    """Carries no label text."""


def check_text(text: str) -> None:
    if _DIGIT_RUN.search(text):
        raise TextTooComplex


def bounded(dictionary):
    """A view of the dictionary for one request: a name is matched once, and only so many different names are matched."""
    seen, chars = {}, 0

    def match(norm):
        nonlocal chars
        if norm not in seen:
            chars += len(norm)
            if len(seen) >= MAX_DISTINCT_NAMES or chars > MAX_NAME_CHARS:
                raise TextTooComplex
            seen[norm] = dictionary.match(norm)
        return seen[norm]

    view = copy.copy(dictionary)
    view.match = match
    return view


def client_key(host: str) -> str:
    """One IPv6 customer owns a whole /64, so the network is the client; IPv4 addresses count one by one."""
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        return host
    if address.version == 6:
        if address.ipv4_mapped:
            return str(address.ipv4_mapped)
        return str(ipaddress.ip_network((address.packed, 64), strict=False))
    return host
