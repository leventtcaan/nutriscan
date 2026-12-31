"""Confidence intervals and the exact McNemar test (09 §4). Standard library only (math, statistics).

References (worked examples reproduced in tests/test_eval_stats.py):
- Wilson score interval: Newcombe RG, Stat Med 1998;17(8):857-872, method 3.
- Paired difference: Newcombe RG, Stat Med 1998;17(22):2635-2650, method 10 (Wilson limits, phi with continuity correction).
"""
import math
from statistics import NormalDist


def _z(confidence):
    return NormalDist().inv_cdf(1 - (1 - confidence) / 2)


def wilson(x, n, confidence=0.95):
    """Wilson score interval for x successes in n trials, without continuity correction."""
    if n <= 0 or not 0 <= x <= n:
        raise ValueError(f"need 0 <= x <= n and n > 0, got x={x}, n={n}")
    z2 = _z(confidence) ** 2
    p = x / n
    centre = 2 * n * p + z2
    half = math.sqrt(z2) * math.sqrt(z2 + 4 * n * p * (1 - p))
    denominator = 2 * (n + z2)
    return max(0.0, (centre - half) / denominator), min(1.0, (centre + half) / denominator)


def mcnemar_exact(b, c):
    """Two-sided exact (conditional) McNemar p value: binomial test on the b + c discordant pairs with p = 1/2."""
    n = b + c
    if n == 0:
        return 1.0
    tail = sum(math.comb(n, i) for i in range(min(b, c) + 1))
    return min(1.0, 2 * tail / 2 ** n)


def paired_difference_ci(e, f, g, h, confidence=0.95):
    """Interval for p1 - p2 from a paired 2x2 table (Newcombe method 10).

    e: both positive · f: first positive only · g: second positive only · h: both negative.
    p1 = (e + f) / n, p2 = (e + g) / n, so p1 - p2 = (f - g) / n.
    """
    n = e + f + g + h
    if n <= 0:
        raise ValueError("empty table")
    p1, p2 = (e + f) / n, (e + g) / n
    l1, u1 = wilson(e + f, n, confidence)
    l2, u2 = wilson(e + g, n, confidence)
    denominator = math.sqrt((e + f) * (g + h) * (e + g) * (f + h))
    if denominator == 0:
        phi = 0.0
    elif e * h > f * g:
        phi = max(e * h - f * g - n / 2, 0) / denominator
    else:
        phi = (e * h - f * g) / denominator
    delta = math.sqrt((p1 - l1) ** 2 - 2 * phi * (p1 - l1) * (u2 - p2) + (u2 - p2) ** 2)
    epsilon = math.sqrt((u1 - p1) ** 2 - 2 * phi * (u1 - p1) * (p2 - l2) + (p2 - l2) ** 2)
    return p1 - p2 - delta, p1 - p2 + epsilon
