"""Straight-line distances and travel times between points on the map."""

import math

EARTH_RADIUS_M = 6_371_008.8  # mean Earth radius in meters


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> int:
    """Great-circle distance in whole meters."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * EARTH_RADIUS_M * math.asin(min(1.0, math.sqrt(a))))


def travel_min(meters: int, speed_kmh: float) -> int:
    """Travel time in whole minutes, rounded up so a van is never promised too early."""
    if speed_kmh <= 0:
        raise ValueError("Speed must be above zero.")
    # The tiny subtraction stops 12.000000000000002 minutes from becoming 13.
    return max(0, math.ceil(meters * 60 / (speed_kmh * 1000) - 1e-9))


def matrices(points: list[tuple[float, float]], speed_kmh: float) -> tuple[list[list[int]], list[list[int]]]:
    """Distance (meters) and travel time (minutes) between every pair of points."""
    distance = [[haversine_m(*a, *b) for b in points] for a in points]
    duration = [[travel_min(d, speed_kmh) for d in row] for row in distance]
    return distance, duration
