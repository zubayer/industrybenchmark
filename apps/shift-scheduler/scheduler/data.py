"""Reads and checks the three input tables: staff, shifts with the people needed, and availability."""

import csv
import io
import re
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field

DAYS = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
LONG_DAYS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")
AVAILABLE, PREFERS, UNAVAILABLE, MUST = STATUSES = ("available", "prefers", "unavailable", "must work")
STRENGTH = (AVAILABLE, PREFERS, UNAVAILABLE, MUST)
DAY_MINUTES = 24 * 60
MAX_STAFF, MAX_SHIFTS, MAX_NEED = 30, 5, 30

STAFF_COLUMNS = ("name", "min_shifts", "max_shifts", "skills", "sunday_before")
SHIFT_COLUMNS = ("shift", "start", "end", "needs_skill", *(d.lower() for d in DAYS))
AVAILABILITY_COLUMNS = ("staff", "day", "shift", "status")

Rows = list[tuple[int, Mapping[str, object]]]  # row number shown to the user, and the cells


@dataclass(frozen=True)
class Shift:
    name: str
    start: int  # minutes after midnight
    end: int  # minutes after midnight of the same day, so above 1440 when it ends the next day
    needs_skill: str
    need: tuple[int, ...]  # people needed, Monday to Sunday

    @property
    def minutes(self) -> int:
        return self.end - self.start


@dataclass(frozen=True)
class Person:
    name: str
    min_shifts: int
    max_shifts: int
    skills: frozenset[str] = frozenset()
    sunday_before: int | None = None  # the shift worked on the day before this Monday


@dataclass(frozen=True)
class Problem:
    staff: tuple[Person, ...]
    shifts: tuple[Shift, ...]
    status: Mapping[tuple[int, int, int], str] = field(default_factory=dict)  # (person, day, shift), default available
    exact: bool = True  # exactly the number needed, or at least that number
    rest: int = 8 * 60  # shortest break between two shifts, in minutes

    def state(self, s: int, d: int, t: int) -> str:
        return self.status.get((s, d, t), AVAILABLE)

    def gap(self, d1: int, t1: int, d2: int, t2: int) -> int:
        """Minutes off between shift t1 on day d1 and shift t2 on the later day d2."""
        return (d2 - d1) * DAY_MINUTES + self.shifts[t2].start - self.shifts[t1].end

    def too_close(self, d1: int, t1: int, d2: int, t2: int) -> bool:
        return self.gap(d1, t1, d2, t2) < self.rest

    def can_work(self, s: int, d: int, t: int) -> bool:
        """False when this person is unavailable, or still needs rest after last Sunday's shift."""
        before = self.staff[s].sunday_before
        return self.state(s, d, t) != UNAVAILABLE and (before is None or not self.too_close(-1, before, d, t))

    def room(self, s: int) -> int:
        """The most shifts this person could work: the maximum, or fewer when there are fewer possible days."""
        days = sum(any(self.can_work(s, d, t) and self.shifts[t].need[d] for t in range(len(self.shifts))) for d in range(7))
        return min(self.staff[s].max_shifts, days)

def _text(value: object) -> str:
    if value is None or value != value:  # None or not-a-number, the blanks of an edited table
        return ""
    return " ".join(str(value).split())


def _key(value: object) -> str:
    return _text(value).casefold()


def _whole(value: object, low: int, high: int) -> int | None:
    text = _text(value)
    if re.fullmatch(r"[0-9]{1,6}(\.0*)?", text) and low <= int(float(text)) <= high:
        return int(float(text))
    return None


def parse_time(value: object) -> int | None:
    """Minutes after midnight for 6:00, 06:00, 06:00:00, 6:00 AM or 2:30 pm."""
    match = re.fullmatch(r"([0-9]{1,2}):([0-9]{2})(?::[0-9]{2})?\s*([ap]m)?", _key(value))
    if not match:
        return None
    hour, minute, half = int(match[1]), int(match[2]), match[3]
    if half:
        if not 1 <= hour <= 12:
            return None
        hour = hour % 12 + (12 if half == "pm" else 0)
    return hour * 60 + minute if hour < 24 and minute < 60 else None


def format_time(minutes: int) -> str:
    return f"{minutes // 60 % 24:02d}:{minutes % 60:02d}"


def read_csv(text: str) -> tuple[Rows, tuple[str, ...]]:
    """Rows of a CSV text with their row number in the file, and its column names in lower case."""
    text = text.lstrip("\ufeff")
    first = text.split("\n", 1)[0]
    delimiter = max(",;\t", key=first.count)
    lines = list(csv.reader(io.StringIO(text), delimiter=delimiter))
    if not lines:
        return [], ()
    names = tuple(_key(name).replace(" ", "_") for name in lines[0])
    rows = [(n, dict(zip(names, line))) for n, line in enumerate(lines[1:], start=2) if any(cell.strip() for cell in line)]
    # Files saved here put an apostrophe before text that a spreadsheet would run as a formula. Take it off again.
    return [(n, {k: re.sub(r"^'(?=[=+\-@])", "", v) for k, v in row.items()}) for n, row in rows], names


def table_kind(columns: Iterable[str]) -> str | None:
    """Which of the three tables has these columns."""
    have = set(columns)
    for kind, needed in {"availability": {"staff", "day", "shift", "status"}, "shifts": {"shift", "start", "end"}, "staff": {"name"}}.items():
        if needed <= have:
            return kind
    return None


def read_shifts(rows: Rows) -> tuple[list[Shift], list[str]]:
    shifts, errors, seen = [], [], set()
    for n, row in rows:
        name = _text(row.get("shift"))
        where = f"Shifts, row {n}" + (f" ({name})" if name else "")
        if not name:
            errors.append(f"{where}: type a name for the shift.")
            continue
        if name.casefold() in seen:
            errors.append(f"{where}: this name is there twice.")
        seen.add(name.casefold())
        start, end = parse_time(row.get("start")), parse_time(row.get("end"))
        if start is None or end is None:
            errors.append(f"{where}: type start and end as times, such as 06:00 and 14:00.")
            start, end = 0, 1
        elif start == end:
            errors.append(f"{where}: start and end are the same time.")
        need = []
        for day in DAYS:
            cell = row.get(day.lower())
            people = _whole(cell, 0, MAX_NEED) if _text(cell) else 0
            if people is None:
                errors.append(f"{where}: people needed on {day} is {_text(cell)!r}. Use a whole number from 0 to {MAX_NEED}.")
            need.append(people or 0)
        shifts.append(Shift(name, start, end if end > start else end + DAY_MINUTES, _text(row.get("needs_skill")), tuple(need)))
    if not shifts and not errors:
        errors.append("Shifts: add at least one shift.")
    if len(shifts) > MAX_SHIFTS:
        errors.append(f"Shifts: {len(shifts)} shifts are too many. This tool takes up to {MAX_SHIFTS}.")
    if shifts and not errors and not any(any(s.need) for s in shifts):
        errors.append("Shifts: nobody is needed on any day. Type how many people each shift needs.")
    return shifts, errors


def read_staff(rows: Rows, shifts: list[Shift]) -> tuple[list[Person], list[str]]:
    staff, errors, seen = [], [], set()
    index = {s.name.casefold(): i for i, s in enumerate(shifts)}
    for n, row in rows:
        name = _text(row.get("name"))
        where = f"Staff, row {n}" + (f" ({name})" if name else "")
        if not name:
            errors.append(f"{where}: type a name.")
            continue
        if name.casefold() in seen:
            errors.append(f"{where}: this name is there twice. Add an initial to tell them apart.")
        seen.add(name.casefold())
        low = _whole(row.get("min_shifts"), 0, 7) if _text(row.get("min_shifts")) else 0
        high = _whole(row.get("max_shifts"), 0, 7) if _text(row.get("max_shifts")) else 7
        if low is None or high is None:
            errors.append(f"{where}: minimum and maximum shifts are whole numbers from 0 to 7.")
        elif low > high:
            errors.append(f"{where}: the minimum ({low}) is above the maximum ({high}).")
        before = _key(row.get("sunday_before"))
        if before and before not in index:
            errors.append(f"{where}: there is no shift called {_text(row.get('sunday_before'))!r} for the Sunday before.")
        skills = frozenset(s.strip().casefold() for s in re.split(r"[;,]", _text(row.get("skills"))) if s.strip())
        staff.append(Person(name, low or 0, high or 0, skills, index.get(before)))
    if not staff and not errors:
        errors.append("Staff: add at least one person.")
    if len(staff) > MAX_STAFF:
        errors.append(f"Staff: {len(staff)} people are too many. This tool takes up to {MAX_STAFF}.")
    return staff, errors


def read_availability(rows: Rows, staff: list[Person], shifts: list[Shift]) -> tuple[dict[tuple[int, int, int], str], list[str]]:
    """Reads rows of staff, day, shift, status. `all` works for the day and the shift. What is not listed is available.

    Rows may overlap, such as "prefers all mornings" and "unavailable all Sunday". Then the stronger status counts.
    """
    people = {p.name.casefold(): i for i, p in enumerate(staff)}
    names = {s.name.casefold(): i for i, s in enumerate(shifts)}
    days = {k.casefold(): i for i, pair in enumerate(zip(DAYS, LONG_DAYS)) for k in pair}
    status, set_by, errors = {}, {}, []
    for n, row in rows:
        where, bad = f"Availability, row {n}", False
        cells = {k: _key(row.get(k)) for k in AVAILABILITY_COLUMNS}
        shown = {k: _text(row.get(k)) for k in AVAILABILITY_COLUMNS}
        for column, known, what in (("staff", people, "nobody on the staff list is"), ("shift", names, "no shift is")):
            if cells[column] not in known and not (column == "shift" and cells[column] == "all"):
                errors.append(f"{where}: {what} called {shown[column]!r}.")
                bad = True
        if cells["day"] not in days and cells["day"] != "all":
            errors.append(f"{where}: {shown['day']!r} is not a day. Use Mon to Sun, or all.")
            bad = True
        if cells["status"] not in STATUSES:
            errors.append(f"{where}: {shown['status']!r} is not a status. Use {', '.join(STATUSES[:-1])} or {STATUSES[-1]}.")
            bad = True
        if bad:
            continue
        for d in range(7) if cells["day"] == "all" else [days[cells["day"]]]:
            for t in range(len(shifts)) if cells["shift"] == "all" else [names[cells["shift"]]]:
                spot, new = (people[cells["staff"]], d, t), cells["status"]
                old = status.get(spot, new)
                if {old, new} in ({UNAVAILABLE, AVAILABLE}, {UNAVAILABLE, MUST}):
                    errors.append(f"{where}: {shown['staff']} on {DAYS[d]}, {shifts[t].name} is {new} here but {old} in row {set_by[spot]}.")
                    break
                if spot not in status or STRENGTH.index(new) > STRENGTH.index(old):
                    status[spot], set_by[spot] = new, n
    return {k: v for k, v in status.items() if v != AVAILABLE}, errors


def lock_conflicts(p: Problem) -> list[str]:
    """`must work` cells that break a rule nothing may break. Without these, there is always a schedule to show."""
    errors = []
    locks = sorted(k for k, v in p.status.items() if v == MUST)
    for s, person in enumerate(p.staff):
        mine = [(d, t) for q, d, t in locks if q == s]
        spot = [f"{DAYS[d]} {p.shifts[t].name}" for d, t in mine]
        for i, (d, t) in enumerate(mine):
            before = person.sunday_before
            if before is not None and p.too_close(-1, before, d, t):
                errors.append(f"{person.name} must work {spot[i]}, but that is too soon after {p.shifts[before].name} on the Sunday before.")
            for j in range(i + 1, len(mine)):
                if mine[j][0] == d:
                    errors.append(f"{person.name} must work {spot[i]} and {spot[j]}, but one shift a day is the limit.")
                elif p.too_close(d, t, *mine[j]):
                    errors.append(f"{person.name} must work {spot[i]} and {spot[j]}, but the break between them is too short.")
        if len(mine) > person.max_shifts:
            errors.append(f"{person.name} must work {len(mine)} marked shifts, but the maximum is {person.max_shifts}.")
    for d in range(7):
        for t, shift in enumerate(p.shifts):
            fixed = sum(p.state(s, d, t) == MUST for s in range(len(p.staff)))
            if fixed and not shift.need[d]:
                errors.append(f"Someone must work {DAYS[d]} {shift.name}, but nobody is needed then.")
            elif p.exact and fixed > shift.need[d]:
                errors.append(f"{fixed} people must work {DAYS[d]} {shift.name}, but it needs exactly {shift.need[d]}.")
    return errors


def skill_warnings(p: Problem) -> list[str]:
    return [
        f"{shift.name} needs someone with the skill {shift.needs_skill!r}, but nobody on the staff list has it."
        for shift in p.shifts
        if shift.needs_skill and any(shift.need) and not any(shift.needs_skill.casefold() in q.skills for q in p.staff)
    ]
