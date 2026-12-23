"""Uses the page the way a person would, with Streamlit's own test tool. No browser is involved."""

import io
import json
import zipfile
from pathlib import Path

import pytest
from streamlit.proto.WidgetStates_pb2 import WidgetState
from streamlit.testing.v1 import AppTest

APP = str(Path(__file__).parent.parent / "app.py")


@pytest.fixture
def page():
    at = AppTest.from_file(APP, default_timeout=60).run()
    assert not at.exception
    return at


def press(at, label):
    next(b for b in at.button if b.label == label).click().run()
    assert not at.exception
    return at


def edit(at, table, held=None, **changes):
    """Sends what the browser sends after an edit: all changes to this table since it was drawn."""
    editor = at.data_editor[table]
    states = at._tree.get_widget_states()
    empty = {"edited_rows": {}, "added_rows": [], "deleted_rows": []}
    for other, value in (held or {}).items():
        states.widgets.append(WidgetState(id=at.data_editor[other].proto.id, string_value=json.dumps(empty | value)))
    states.widgets.append(WidgetState(id=editor.proto.id, string_value=json.dumps(empty | changes)))
    at._run(states)
    assert not at.exception
    return at


def marks(at):
    return dict(at.session_state.problem.status)


def names(at):
    return [q.name for q in at.session_state.problem.staff]


SHIFTS, STAFF, GRID = 0, 1, 2


def test_sample_gives_a_schedule(page):
    press(page, "Make the schedule")
    assert [s.value for s in page.success] == ["Every shift is covered and every rule is met."]
    assert "23 of 26" in str(page.table[0].value)


def test_impossible_week_names_the_open_shift_and_the_rule(page):
    press(press(page, "Week that can't work"), "Make the schedule")
    assert "No schedule can meet all the rules" in page.error[0].value
    assert "1 person short" in page.error[0].value
    assert "If nobody had a maximum" in str(page.table[0].value)


def test_old_schedule_is_marked_after_a_change(page):
    press(page, "Make the schedule")
    page.number_input(key="rest").set_value(11.0).run()
    assert "You changed something" in page.warning[0].value


def test_edits_reach_the_schedule(page):
    edit(page, STAFF, edited_rows={"0": {"name": "Anna", "max_shifts": 4}})
    q = page.session_state.problem.staff[0]
    assert (q.name, q.max_shifts) == ("Anna", 4)


def test_a_new_name_keeps_the_availability(page):
    before = marks(page)
    edit(page, STAFF, edited_rows={"0": {"name": "Zoe"}})
    assert names(page)[0] == "Zoe" and marks(page) == before


def test_deleted_person_leaves_nothing_to_a_new_one(page):
    """Hana is last and has marks. After she is deleted, a new last person must start without them."""
    assert any(s == 7 for s, _, _ in marks(page))
    edit(page, STAFF, deleted_rows=[7], added_rows=[{"name": "Ivy", "max_shifts": 5}])
    assert names(page)[-1] == "Ivy" and len(names(page)) == 8
    assert not any(s == 7 for s, _, _ in marks(page))
    edit(page, STAFF, added_rows=[{"name": "Jo"}])
    assert page.session_state.staff_base["id"].is_unique


def test_deleting_someone_in_the_middle_moves_nobody_elses_marks(page):
    before = marks(page)
    edit(page, STAFF, deleted_rows=[1])
    assert names(page) == ["Ana", "Chen", "Dara", "Eli", "Farah", "Gus", "Hana"]
    assert marks(page) == {(s - (s > 1), d, t): v for (s, d, t), v in before.items() if s != 1}


def test_adding_a_shift_keeps_edits_in_the_staff_table(page):
    """The list of shifts is an option of the staff table, and changed options make Streamlit forget edits."""
    typed = {"edited_rows": {"0": {"max_shifts": 4}}}
    edit(page, STAFF, **typed)
    edit(page, SHIFTS, held={STAFF: typed}, edited_rows={"0": {"shift": "Early"}})
    p = page.session_state.problem
    assert p.shifts[0].name == "Early" and p.staff[0].max_shifts == 4


def test_availability_grid(page):
    column = str(page.session_state.shifts_base["id"][2])
    edit(page, GRID, edited_rows={"0": {column: "unavailable"}})
    assert marks(page)[0, 0, 2] == "unavailable"
    for person in (1, 0):  # look at someone else and come back
        page.selectbox[0].set_value(page.session_state.staff_base["id"][person]).run()
        assert not page.exception
    assert marks(page)[0, 0, 2] == "unavailable"


def test_fixed_shifts_that_clash_are_explained(page):
    first, second = page.session_state.shifts_base["id"][:2]
    edit(page, GRID, edited_rows={"0": {str(first): "must work", str(second): "must work"}})
    assert "one shift a day" in page.error[0].value


def test_set_several_at_once(page):
    page.selectbox(key="fill_day").set_value("Tuesday").run()
    press(page, "Set")
    assert all(marks(page)[0, 1, t] == "unavailable" for t in range(3))


def test_wrong_entries_are_explained_and_block_the_button(page):
    edit(page, STAFF, edited_rows={"0": {"min_shifts": 6}})
    assert "Staff, row 1 \\(Ana\\)" in page.error[0].value
    assert next(b for b in page.button if b.label == "Make the schedule").disabled


def test_start_my_own(page):
    press(page, "Start my own")
    assert "add at least one person" in page.error[0].value
    edit(page, STAFF, edited_rows={"0": {"name": "Ivy"}})
    assert names(page) == ["Ivy"] and not marks(page)


def upload(at, *files):
    at.file_uploader[0].set_value([(name, data, "text/csv") for name, data in files]).run()
    assert not at.exception
    return at


def test_saved_entries_come_back(page):
    from scheduler.report import inputs_zip

    edit(page, STAFF, edited_rows={"0": {"name": "Zoe"}})
    saved = page.session_state.problem
    press(page, "Start my own")
    upload(page, ("entries.zip", inputs_zip(saved)))
    assert page.session_state.problem == saved
    assert "loaded" in page.success[0].value


def test_bad_files_change_nothing(page):
    before = page.session_state.problem
    upload(page, ("availability.csv", b"staff,day,shift,status\nZed,Mon,Morning,prefers\n"))
    assert "row 2" in page.error[0].value and "Zed" in page.error[0].value
    assert page.session_state.problem == before
    for data in (b"PK\x03\x04 broken", b""):
        upload(page, ("entries.zip", data))
        assert page.error and page.session_state.problem == before


def test_zip_that_unpacks_to_too_much_is_refused(page):
    big = io.BytesIO()
    with zipfile.ZipFile(big, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("staff.csv", "a" * 5_000_000)
    upload(page, ("entries.zip", big.getvalue()))
    assert "too large" in page.error[0].value


def test_names_are_never_read_as_markup(page):
    edit(page, STAFF, edited_rows={"0": {"name": "<img src=x>", "min_shifts": 5}})
    press(page, "Make the schedule")
    html = " ".join(part.proto.body for part in page.get("html"))
    assert "&lt;img src=x&gt;" in html and "<img" not in html
