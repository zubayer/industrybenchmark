from scheduler.check import measure
from scheduler.data import MUST, PREFERS, Person, Problem, Shift, lock_conflicts, read_availability, read_csv, read_shifts, read_staff
from scheduler.model import solve
from scheduler.report import codes, coverage_html, grid_html, input_files, left_over, next_week, person_rows, print_html, problems, schedule_csv
from test_data import EVENING, MORNING, NIGHT

NONE = (None,) * 7


def test_codes_are_short_and_different():
    def of(*names):
        return codes(Problem((), tuple(Shift(n, 0, 60, "", (1,) * 7) for n in names)))

    assert of("Morning", "Evening", "Night") == ["M", "E", "N"]
    assert of("Early", "Evening") == ["Ea", "Ev"]
    assert of("Day", "Day long") == ["Day", "Day l"]


def test_problems_in_words():
    skilled = Shift("Night", 1320, 1800, "lead", (2, 0, 0, 0, 0, 0, 1))
    p = Problem((Person("Ana", 3, 5), Person("Ben", 0, 5)), (skilled,))
    m = measure(p, ((0,) + (None,) * 6, NONE))
    assert problems(p, m) == [
        "Monday Night: 1 person short (1 of 2).",
        "Sunday Night: 1 person short (0 of 1).",
        "Monday Night: nobody with the skill lead.",
        "Sunday Night: nobody with the skill lead.",
        "Ana: 1 shift, 2 below the minimum of 3. Ana could work 2 shifts at most.",
    ]
    assert left_over((2, 1, 3)) == "2 people short, 1 shift without the skill, 3 shifts below a minimum"


def test_person_rows_and_next_week():
    p = Problem((Person("Ana", 0, 4), Person("Ben", 0, 0)), (MORNING, EVENING, NIGHT), {(0, 0, 0): PREFERS, (0, 1, 0): PREFERS})
    grid = ((0, None, None, None, None, 2, 2), NONE)
    ana, ben = person_rows(p, grid, measure(p, grid))
    assert ana == {"Name": "Ana", "Shifts": 3, "Could work": 4, "Share": "75%", "Hours": 24.0, "Wishes": "1 of 2"}
    assert ben["Share"] == "none"
    assert next_week(p, grid) == "Ana Night"


def test_names_cannot_become_markup_or_formulas():
    p = Problem((Person("<b>=1+1", 0, 5), Person("=HYPERLINK(1)", 0, 5)), (Shift("<i>Day", 0, 60, "", (1,) * 7),))
    out = solve(p).chosen
    for html in (grid_html(p, out.grid), coverage_html(p, out.measures), print_html(p, out.grid, out.measures, "<script>")):
        assert "<b>=" not in html and "<i>" not in html and "<script>" not in html
    assert "'=HYPERLINK(1)," in schedule_csv(p, out.grid, out.measures)


def test_saved_entries_are_read_back_unchanged():
    staff = (Person("=Ana, the 2nd", 1, 5, frozenset(["lead", "first aid"]), 2), Person("Zoë", 0, 3))
    p = Problem(staff, (MORNING, EVENING, NIGHT), {(0, 3, 1): MUST, (1, 6, 2): PREFERS})
    files = {k: read_csv(v)[0] for k, v in input_files(p).items()}
    shifts, a = read_shifts(files["demand.csv"])
    people, b = read_staff(files["staff.csv"], shifts)
    status, c = read_availability(files["availability.csv"], people, shifts)
    assert a + b + c == [] and Problem(tuple(people), tuple(shifts), status) == p and not lock_conflicts(p)
