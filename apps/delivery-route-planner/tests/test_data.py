from pathlib import Path

import pytest

from planner.data import MAX_STOPS, format_time, parse_stops, parse_time

HEAD = "name,lat,lon,demand,tw_start,tw_end,service_min\n"
DEPOT = "DEPOT,33.5895,-101.849,,,,\n"
DATA = Path(__file__).parent.parent / "data"


def test_good_file():
    parsed = parse_stops(HEAD + DEPOT + "Cafe 1,33.5,-101.9,3,08:00,10:00,15\nCafe 2,33.6,-101.8,4,,,\n")
    assert parsed.errors == parsed.notes == []
    assert parsed.depot.name == "DEPOT"
    first, second = parsed.stops
    assert (first.demand, first.tw_start, first.tw_end, first.service_min) == (3, 480, 600, 15)
    assert (second.tw_start, second.tw_end, second.service_min) == (None, None, 0)


@pytest.mark.parametrize("file", ["sample_lubbock.csv", "sample_tight_windows.csv"])
def test_samples_are_clean(file):
    parsed = parse_stops((DATA / file).read_text())
    assert parsed.errors == parsed.notes == []
    assert len(parsed.stops) == (25 if "lubbock" in file else 10)


@pytest.mark.parametrize(
    ("row", "message"),
    [
        ("Shop,33.5,-101.9,many,,,", 'Row 3: demand must be a whole number, 0 or more, not "many".'),
        ("Shop,33.5,-101.9,2.5,,,", 'Row 3: demand must be a whole number, 0 or more, not "2.5".'),
        ("Shop,33.5,-101.9,-2,,,", "Row 3: demand must be"),
        ("Shop,33.5,-101.9,nan,,,", "Row 3: demand must be"),
        ("Shop,33.5,-101.9,1e999,,,", "Row 3: demand must be"),
        ("Shop,33.5,-101.9,,,,", "Row 3: demand is missing."),
        ("Shop,133.5,-101.9,2,,,", "Row 3: lat must be a latitude"),
        ("Shop,33.5,-181,2,,,", "Row 3: lon must be a longitude"),
        ("Shop,,-101.9,2,,,", "Row 3: lat is missing."),
        (",33.5,-101.9,2,,,", "Row 3: the name is missing."),
        ("Shop,33.5,-101.9,2,morning,,", 'Row 3: tw_start must be a time such as 09:00, not "morning".'),
        ("Shop,33.5,-101.9,2,12:00,09:00,", "Row 3: the time window ends (09:00) before it starts (12:00)."),
        ("Shop,33.5,-101.9,2,,,soon", "Row 3: service_min must be"),
        ("Joe's, Main St,33.5,-101.9,2,,,", "Row 3: has more values than there are columns."),
    ],
)
def test_bad_rows_name_the_row_and_the_rule(row, message):
    parsed = parse_stops(HEAD + DEPOT + row + "\n")
    assert parsed.stops == []
    assert any(message in error for error in parsed.errors), parsed.errors


def test_every_bad_row_is_listed():
    parsed = parse_stops(HEAD + DEPOT + "A,x,-101.9,1,,,\nB,33.5,-101.9,1,,,\nC,33.5,y,z,,,\n")
    assert [error[:6] for error in parsed.errors] == ["Row 3:", "Row 5:", "Row 5:"]


def test_header_problems():
    assert "Missing: demand" in parse_stops("name,lat,lon\nA,1,2\n").errors[0]
    assert "appear twice: lat" in parse_stops("name,lat,lat,lon,demand\nA,1,2,3,4\n").errors[0]
    assert "no stops yet" in parse_stops("  \n ").errors[0]
    assert "at least one stop" in parse_stops(HEAD + DEPOT).errors[0]


def test_other_ways_people_save_files():
    rows = parse_stops("\ufeffName;Lat;Lon;Demand\r\nDepot;33.5;-101.9;\r\n\r\nCafé;33.6;-101.8;4\r\n")
    assert rows.errors == [] and rows.stops[0].name == "Café"
    pasted = parse_stops("name\tlat\tlon\tdemand\tTW Start\nDEPOT\t33.5\t-101.9\t0\t\nBig, old shop\t33.6\t-101.8\t4\t9:00:00 AM\n")
    assert pasted.stops[0].name == "Big, old shop" and pasted.stops[0].tw_start == 540


def test_which_row_is_the_depot():
    first = parse_stops("name,lat,lon,demand\nWarehouse,33.5,-101.9,0\nA,33.6,-101.8,1\n")
    assert first.depot.name == "Warehouse" and "first row" in first.notes[0]
    later = parse_stops("name,lat,lon,demand\nA,33.6,-101.8,1\ndepot,33.5,-101.9,0\n")
    assert later.depot.name == "depot" and [s.name for s in later.stops] == ["A"]
    assert "Only one row" in parse_stops("name,lat,lon,demand\nDEPOT,1,1,0\nDEPOT,1,1,0\nA,1,1,1\n").errors[0]


def test_notes_for_likely_mistakes():
    parsed = parse_stops("name,lat,lon,demand\nDEPOT,33.5,-101.9,7\nA,33.6,101.8,1\nB,33.6,-101.8,1\nB,33.6,-101.7,1\n")
    text = " ".join(parsed.notes)
    assert parsed.errors == []
    assert "missing minus sign" in text and "more than once" in text and "depot row are ignored" in text


def test_too_many_stops():
    rows = "".join(f"S{i},33.5,-101.9,1,,,\n" for i in range(MAX_STOPS + 1))
    assert f"up to {MAX_STOPS} stops" in parse_stops(HEAD + DEPOT + rows).errors[0]
    assert parse_stops(HEAD + DEPOT + rows.split("\n", 1)[1]).errors == []


@pytest.mark.parametrize(
    ("text", "minutes"),
    [("9:00", 540), ("09:05", 545), ("9:00 AM", 540), ("12:00 am", 0), ("12:30 PM", 750), ("1:15 p.m.", 795), ("24:00", 1440), ("17:00:00", 1020)],
)
def test_times(text, minutes):
    assert parse_time(text) == minutes


@pytest.mark.parametrize("text", ["9", "9.30", "25:00", "24:01", "10:60", "13:00 PM", "0:30 AM", "noon", ""])
def test_bad_times(text):
    with pytest.raises(ValueError):
        parse_time(text)


def test_format_time():
    assert [format_time(m) for m in (None, 0, 545, 1440)] == ["", "00:00", "09:05", "24:00"]
