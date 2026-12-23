"""Read stops from CSV text and turn problems into messages a person can act on."""

import csv
import io
import math
import re
from dataclasses import dataclass

from planner.geo import haversine_m

MAX_STOPS = 200
MAX_NUMBER = 1_000_000
FAR_KM = 300
REQUIRED = ["name", "lat", "lon", "demand"]
OPTIONAL = ["tw_start", "tw_end", "service_min"]


@dataclass(frozen=True)
class Stop:
    name: str
    lat: float
    lon: float
    demand: int = 0
    tw_start: int | None = None  # minutes after midnight
    tw_end: int | None = None  # latest time the van may arrive
    service_min: int = 0


@dataclass
class ParsedStops:
    depot: Stop | None
    stops: list[Stop]
    errors: list[str]
    notes: list[str]


def format_time(minutes: int | None) -> str:
    """540 becomes 09:00."""
    return "" if minutes is None else f"{minutes // 60:02d}:{minutes % 60:02d}"


def parse_time(text: str) -> int:
    """Accept 9:00, 09:00, 09:00:00 and 9:00 AM. Returns minutes after midnight."""
    match = re.fullmatch(r"(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp])?\.?(?:[Mm]\.?)?", text.strip())
    if not match:
        raise ValueError
    hour, minute, half = int(match[1]), int(match[2]), (match[3] or "").lower()
    if half:
        if not 1 <= hour <= 12:
            raise ValueError
        hour = hour % 12 + (12 if half == "p" else 0)
    if minute > 59 or hour > 24 or (hour == 24 and minute):
        raise ValueError
    return hour * 60 + minute


def _whole(text: str) -> int:
    value = float(text)
    if not math.isfinite(value) or value != int(value) or not 0 <= value <= MAX_NUMBER:
        raise ValueError
    return int(value)


def _coordinate(text: str, limit: int) -> float:
    value = float(text)
    if not math.isfinite(value) or abs(value) > limit:
        raise ValueError
    return value


def _quote(text: str) -> str:
    return f'"{text[:40]}{"..." if len(text) > 40 else ""}"'


def _read_row(cells: dict[str, str], row: int) -> tuple[Stop | None, list[str]]:
    errors: list[str] = []
    out: dict = {"name": cells["name"]}
    if not cells["name"]:
        errors.append(f"Row {row}: the name is missing.")

    checks = {
        "lat": (lambda t: _coordinate(t, 90), "must be a latitude from -90 to 90"),
        "lon": (lambda t: _coordinate(t, 180), "must be a longitude from -180 to 180"),
        "demand": (_whole, "must be a whole number, 0 or more"),
        "tw_start": (parse_time, "must be a time such as 09:00"),
        "tw_end": (parse_time, "must be a time such as 17:00"),
        "service_min": (_whole, "must be whole minutes, 0 or more"),
    }
    is_depot = cells["name"].upper() == "DEPOT"
    for column, (convert, rule) in checks.items():
        text = cells.get(column, "")
        if not text:
            if column in REQUIRED and not (column == "demand" and is_depot):
                errors.append(f"Row {row}: {column} is missing.")
            continue
        try:
            out[column] = convert(text)
        except (ValueError, OverflowError):
            errors.append(f"Row {row}: {column} {rule}, not {_quote(text)}.")
    if errors:
        return None, errors

    stop = Stop(**out)
    if stop.tw_start is not None and stop.tw_end is not None and stop.tw_end < stop.tw_start:
        return None, [f"Row {row}: the time window ends ({format_time(stop.tw_end)}) before it starts ({format_time(stop.tw_start)})."]
    return stop, []


def parse_stops(text: str) -> ParsedStops:
    """Read CSV text. Tabs and semicolons work too, so a paste from a spreadsheet is fine."""
    text = text.lstrip("\ufeff")
    if not text.strip():
        return ParsedStops(None, [], ["There are no stops yet. Upload a file, paste some rows or load a sample."], [])

    header_line = next(line for line in text.splitlines() if line.strip())
    delimiter = max(",;\t", key=header_line.count)
    try:
        reader = csv.reader(io.StringIO(text, newline=""), delimiter=delimiter)
        # Number rows the way a spreadsheet does: the header is row 1.
        rows = [(i, [c.strip() for c in cells]) for i, cells in enumerate(reader, start=1)]
    except csv.Error as error:
        return ParsedStops(None, [], [f"This does not read as a CSV file ({error})."], [])
    rows = [(i, cells) for i, cells in rows if any(cells)]

    header = [c.lower().replace(" ", "_") for c in rows[0][1]]
    missing = [c for c in REQUIRED if c not in header]
    if missing:
        return ParsedStops(None, [], [f"The first row must name the columns. Missing: {', '.join(missing)}."], [])
    repeated = sorted({c for c in header if c in REQUIRED + OPTIONAL and header.count(c) > 1})
    if repeated:
        return ParsedStops(None, [], [f"These columns appear twice: {', '.join(repeated)}."], [])

    errors: list[str] = []
    good: list[tuple[int, Stop]] = []
    for number, cells in rows[1:]:
        stop, problems = _read_row(dict(zip(header, cells + [""] * len(header))), number)
        if len(cells) > len(header) and (problems or any(cells[len(header) :])):
            errors.append(f"Row {number}: has more values than there are columns. Put quotes around a name that contains a comma.")
            continue
        errors += problems
        if stop:
            good.append((number, stop))
    if len(rows) - 1 < 2:
        errors.append("Add a depot row and at least one stop.")
    if len(rows) - 2 > MAX_STOPS:
        errors.append(f"This app plans up to {MAX_STOPS} stops. This list has {len(rows) - 2}.")
    named = [number for number, stop in good if stop.name.upper() == "DEPOT"]
    if len(named) > 1:
        errors.append(f"Only one row can be named DEPOT. Rows {', '.join(map(str, named))} are.")
    if errors:
        return ParsedStops(None, [], errors, [])

    depot_row = named[0] if named else good[0][0]
    depot = next(stop for number, stop in good if number == depot_row)
    stops = [stop for number, stop in good if number != depot_row]

    notes = []
    if not named:
        notes.append(f"No row is named DEPOT, so the first row, {_quote(depot.name)}, is the depot.")
    if depot.demand or depot.service_min or depot.tw_start is not None or depot.tw_end is not None:
        notes.append("Demand, time window and service minutes on the depot row are ignored.")
    names = [stop.name for stop in stops]
    twins = sorted({name for name in names if names.count(name) > 1})
    if twins:
        notes.append(f"These names appear more than once: {', '.join(map(_quote, twins[:5]))}. Each row is planned as its own stop.")
    far = [s.name for s in stops if haversine_m(depot.lat, depot.lon, s.lat, s.lon) > FAR_KM * 1000]
    if far:
        notes.append(f"More than {FAR_KM} km from the depot: {', '.join(map(_quote, far[:5]))}. Check for a missing minus sign or swapped lat and lon.")
    return ParsedStops(depot, stops, [], notes)
