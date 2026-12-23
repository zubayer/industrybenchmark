import csv
import io

from planner.data import Stop
from planner.export import CSV_COLUMNS, plan_csv, route_rows, sheets_html
from planner.plan import Fleet, build_problem
from planner.solve import solve

DEPOT = Stop("DEPOT", 33.5895, -101.849)
STOPS = [
    Stop('=HYPERLINK("x")', 33.6, -101.85, 4, 540, 600, 10),
    Stop("<b>Café, Main</b>", 33.61, -101.86, 5, None, None, 5),
    Stop("Too big", 33.6, -101.8, 30),
]


def plan():
    return solve(build_problem(DEPOT, STOPS, Fleet(vans=4, capacity=10))).plan


def test_csv_reads_back_and_adds_up():
    result = plan()
    rows = list(csv.DictReader(io.StringIO(plan_csv(result, DEPOT, STOPS))))
    assert list(rows[0]) == CSV_COLUMNS
    assert sum(int(r["delivered"]) for r in rows) == 9
    assert [r["note"] for r in rows if r["note"]] == [
        "leaves the depot",
        "back at the depot",
        "NOT PLANNED. Needs 30, but one van holds 10.",
    ]
    assert float(rows[3]["km_so_far"]) == round(result.distance / 1000, 1)


def test_names_cannot_run_as_formulas_or_markup():
    assert "'=HYPERLINK" in plan_csv(plan(), DEPOT, STOPS)
    page = sheets_html(plan(), DEPOT, STOPS)
    assert "&lt;b&gt;Café, Main&lt;/b&gt;" in page and "<b>Café" not in page


def test_load_counts_down_to_zero():
    rows = route_rows(plan().routes[0], STOPS)
    assert [r["Left on van"] for r in rows][-1] == 0
    assert rows[0]["Left on van"] + rows[0]["Deliver"] == 9


def test_one_sheet_per_van():
    page = sheets_html(plan(), DEPOT, STOPS, van=1)
    assert page.count("<section>") == 1 and "Van 1" in page
