import pytest

from planner.geo import haversine_m, matrices, travel_min

LUBBOCK, AMARILLO = (33.5779, -101.8552), (35.2220, -101.8313)


def test_lubbock_to_amarillo_is_about_183_km():
    assert haversine_m(*LUBBOCK, *AMARILLO) == pytest.approx(183_000, abs=2_000)


def test_known_arcs():
    # One degree along the equator or a meridian is a 360th of the circumference.
    degree = 2 * 3.141592653589793 * 6_371_008.8 / 360
    assert haversine_m(0, 0, 0, 1) == pytest.approx(degree, abs=1)
    assert haversine_m(10, 20, 11, 20) == pytest.approx(degree, abs=1)
    assert haversine_m(0, 179.5, 0, -179.5) == pytest.approx(degree, abs=1)  # across the date line
    assert haversine_m(90, 0, -90, 0) == pytest.approx(180 * degree, abs=1)


def test_same_point_and_direction():
    assert haversine_m(*LUBBOCK, *LUBBOCK) == 0
    assert haversine_m(*LUBBOCK, *AMARILLO) == haversine_m(*AMARILLO, *LUBBOCK)


@pytest.mark.parametrize(
    ("meters", "speed", "minutes"),
    [(0, 40, 0), (1, 40, 1), (8_000, 40, 12), (8_001, 40, 13), (100_000, 60, 100), (700, 42, 1), (2_100, 42, 3)],
)
def test_minutes_round_up(meters, speed, minutes):
    assert travel_min(meters, speed) == minutes


def test_speed_must_be_positive():
    with pytest.raises(ValueError):
        travel_min(1000, 0)


def test_matrices():
    distance, duration = matrices([LUBBOCK, AMARILLO], 60)
    assert distance[0][0] == duration[1][1] == 0
    assert duration[0][1] == duration[1][0] == 183
