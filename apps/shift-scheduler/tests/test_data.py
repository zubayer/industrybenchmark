from pathlib import Path

import pytest
from scheduler.data import (
    MUST,
    PREFERS,
    UNAVAILABLE,
    Person,
    Problem,
    Shift,
    lock_conflicts,
    parse_time,
    read_availability,
    read_csv,
    read_shifts,
    read_staff,
    skill_warnings,
    table_kind,
)

DATA = Path(__file__).parent.parent / "data"
MORNING, EVENING, NIGHT = (Shift(n, a * 60, b * 60, "", (1,) * 7) for n, a, b in (("Morning", 6, 14), ("Evening", 14, 22), ("Night", 22, 30)))
SHIFTS = [MORNING, EVENING, NIGHT]
STAFF = [Person("Ana", 0, 5), Person("Ben", 0, 5)]


def rows(text):
    return read_csv(text)[0]


@pytest.mark.parametrize("demand", ["sample_demand.csv", "sample_demand_busy.csv"])
def test_samples_have_no_errors(demand):
    texts = {name: (DATA / name).read_text() for name in (demand, "sample_staff.csv", "sample_availability.csv")}
    shifts, a = read_shifts(rows(texts[demand]))
    staff, b = read_staff(rows(texts["sample_staff.csv"]), shifts)
    status, c = read_availability(rows(texts["sample_availability.csv"]), staff, shifts)
    p = Problem(tuple(staff), tuple(shifts), status)
    assert a + b + c + lock_conflicts(p) + skill_warnings(p) == []
    assert (len(staff), len(shifts)) == (8, 3)


@pytest.mark.parametrize(
    "text, minutes",
    [("06:00", 360), ("6:00", 360), ("06:00:00", 360), ("6:00 AM", 360), ("12:15 am", 15), ("12:00 PM", 720), ("2:30pm", 870), ("23:59", 1439)],
)
def test_times(text, minutes):
    assert parse_time(text) == minutes


@pytest.mark.parametrize("text", ["", "6", "24:00", "13:00 PM", "0:30 am", "10:60", "six", None, float("nan")])
def test_times_that_are_not(text):
    assert parse_time(text) is None


def test_night_ends_the_next_day():
    shifts, errors = read_shifts(rows("shift,start,end,mon\nNight,22:00,06:00,1\n"))
    assert not errors and shifts[0].end == 30 * 60 and shifts[0].minutes == 480


@pytest.mark.parametrize(
    "line, words",
    [
        ("Morning,06:00,14:00,-1", ["row 2", "Mon", "-1"]),
        ("Morning,06:00,14:00,1.5", ["row 2", "1.5"]),
        ("Morning,06:00,14:00,31", ["row 2", "0 to 30"]),
        ("Morning,06:00,06:00,1", ["row 2", "same time"]),
        ("Morning,soon,14:00,1", ["row 2", "06:00"]),
        (",06:00,14:00,1", ["row 2", "name"]),
        ("Morning,06:00,14:00,0", ["nobody is needed"]),
    ],
)
def test_wrong_shift_rows_are_named(line, words):
    errors = read_shifts(rows(f"shift,start,end,mon\n{line}\n"))[1]
    assert len(errors) == 1 and all(w in errors[0] for w in words)


@pytest.mark.parametrize(
    "line, words",
    [
        ("Ana,4,3,", ["row 2 (Ana)", "minimum (4)", "maximum (3)"]),
        ("Ana,0,8,", ["row 2", "0 to 7"]),
        ("Ana,x,5,", ["row 2", "whole numbers"]),
        ("Ana,0,5,Late", ["row 2", "'Late'"]),
        ("Ben,0,5,\nben,0,5,", ["row 3 (ben)", "twice"]),
    ],
)
def test_wrong_staff_rows_are_named(line, words):
    errors = read_staff(rows(f"name,min_shifts,max_shifts,sunday_before\n{line}\n"), SHIFTS)[1]
    assert len(errors) == 1 and all(w in errors[0] for w in words)


@pytest.mark.parametrize(
    "line, words",
    [
        ("Zed,Mon,Morning,prefers", ["row 2", "'Zed'"]),
        ("Ana,Someday,Morning,prefers", ["row 2", "'Someday'"]),
        ("Ana,Mon,Late,prefers", ["row 2", "'Late'"]),
        ("Ana,Mon,Morning,maybe", ["row 2", "'maybe'"]),
        ("Ana,Mon,Morning,unavailable\nAna,Mon,all,must work", ["row 3", "row 2", "unavailable"]),
    ],
)
def test_wrong_availability_rows_are_named(line, words):
    errors = read_availability(rows(f"staff,day,shift,status\n{line}\n"), STAFF, SHIFTS)[1]
    assert len(errors) == 1 and all(w in errors[0] for w in words)


@pytest.mark.parametrize("lines", ["ana,all,Morning,prefers\nAna,Sunday,all,unavailable", "Ana,Sunday,all,unavailable\nana,all,Morning,prefers"])
def test_unavailable_beats_a_wish_in_either_order(lines):
    status, errors = read_availability(rows(f"staff,day,shift,status\n{lines}\n"), STAFF, SHIFTS)
    assert not errors
    assert [status[0, d, 0] for d in range(7)] == [PREFERS] * 6 + [UNAVAILABLE]
    assert status[0, 6, 2] == UNAVAILABLE and len(status) == 9


def test_files_from_other_spreadsheets():
    assert rows("\ufeffName;Max shifts\nZoë;3\n") == [(2, {"name": "Zoë", "max_shifts": "3"})]
    assert rows("name\n'=Ana\n\n'Tis\n") == [(2, {"name": "=Ana"}), (4, {"name": "'Tis"})]
    assert table_kind(("staff", "day", "shift", "status")) == "availability"
    assert table_kind(("a", "b")) is None


def fixed(marks, staff=STAFF, **more):
    return lock_conflicts(Problem(tuple(staff), tuple(SHIFTS), {k: MUST for k in marks}, **more))


def test_fixed_shifts_that_break_a_rule():
    assert fixed([(0, 0, 0)]) == []
    assert "one shift a day" in fixed([(0, 0, 0), (0, 0, 1)])[0]
    assert "too short" in fixed([(0, 0, 2), (0, 1, 0)])[0]
    assert "needs exactly 1" in fixed([(0, 0, 0), (1, 0, 0)])[0]
    assert fixed([(0, 0, 0), (1, 0, 0)], exact=False) == []
    assert "maximum is 1" in fixed([(0, 0, 0), (0, 1, 0)], [Person("Ana", 0, 1)])[0]
    assert "Sunday before" in fixed([(0, 0, 0)], [Person("Ana", 0, 5, frozenset(), 2)])[0]


def test_room_counts_only_days_that_are_possible():
    off = {(0, d, t): UNAVAILABLE for d in range(5) for t in range(3)}
    p = Problem((Person("Ana", 0, 5), Person("Ben", 0, 3)), tuple(SHIFTS), off)
    assert (p.room(0), p.room(1)) == (2, 3)
    monday = Problem((Person("Ana", 0, 7, frozenset(), 2),), (MORNING, NIGHT, NIGHT))
    only_morning = Problem((Person("Ana", 0, 7, frozenset(), 1),), (MORNING, Shift("Night", 1320, 1800, "", (0,) * 7)))
    assert (monday.room(0), only_morning.room(0)) == (7, 6)


def test_skill_that_nobody_has():
    shift = Shift("Night", 1320, 1800, "Lead", (1,) * 7)
    assert "'Lead'" in skill_warnings(Problem(tuple(STAFF), (shift,)))[0]
    assert not skill_warnings(Problem((Person("Ana", 0, 5, frozenset(["lead"])),), (shift,)))
