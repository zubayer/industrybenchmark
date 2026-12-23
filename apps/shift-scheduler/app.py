"""Streamlit page for the Shift Scheduler. Run: streamlit run app.py"""

import io
import re
import zipfile
from pathlib import Path

import pandas as pd
import streamlit as st

from scheduler import report
from scheduler.check import Weights
from scheduler.data import (
    AVAILABLE,
    DAYS,
    LONG_DAYS,
    MAX_NEED,
    MAX_SHIFTS,
    MAX_STAFF,
    SHIFT_COLUMNS,
    STAFF_COLUMNS,
    STATUSES,
    Problem,
    format_time,
    lock_conflicts,
    read_availability,
    read_csv,
    read_shifts,
    read_staff,
    skill_warnings,
    table_kind,
)
from scheduler.model import solve

DATA = Path(__file__).parent / "data"
SAMPLE = {"staff": "sample_staff.csv", "shifts": "sample_demand.csv", "availability": "sample_availability.csv"}
LARGEST_FILE = 1_000_000  # bytes, after unpacking
FILE_NAMES = {"staff": "staff", "shifts": "demand", "availability": "availability"}

st.set_page_config(page_title="Shift Scheduler", page_icon=":material/calendar_month:", layout="centered")
state = st.session_state


def md(text: str) -> str:
    """Shows names as they are typed, never as Markdown."""
    return re.sub(r"([\\`*_\[\]{}()#~$<>|:])", r"\\\1", text)


def bullets(lines: list[str], most: int = 12) -> str:
    more = [f"- and {len(lines) - most} more"] if len(lines) > most else []
    return "\n".join([f"- {md(line)}" for line in lines[:most]] + more)


# ---------- the tables behind the page ----------


def new_ids(n: int) -> list[int]:
    state.last_id = state.get("last_id", 0) + n
    return list(range(state.last_id - n + 1, state.last_id + 1))


def set_table(kind: str, table: pd.DataFrame) -> None:
    """Puts a table under a fresh editor."""
    state[f"{kind}_base"] = state[f"{kind}_now"] = table.reset_index(drop=True)
    state[f"{kind}_editor"] = state.get(f"{kind}_editor", 0) + 1


def edit_table(kind: str, depends_on: tuple = (), **options) -> pd.DataFrame:
    """An editable table whose rows carry a hidden number, so that a person keeps their availability under a new name.

    Streamlit starts an editor afresh, without the edits, when its options change. So the edits move into the table first.
    """
    if state.get(f"{kind}_depends_on") != depends_on:
        state[f"{kind}_depends_on"] = depends_on
        set_table(kind, state[f"{kind}_now"])
    table = st.data_editor(state[f"{kind}_base"], key=f"{kind}_{state[f'{kind}_editor']}", num_rows="dynamic", hide_index=True, **options)
    new = table["id"].isna()
    if new.any():
        table = table.copy()
        table.loc[new, "id"] = new_ids(int(new.sum()))
        table["id"] = table["id"].astype("int64")
        set_table(kind, table)
        st.rerun()
    state[f"{kind}_now"] = table
    return table


def put_tables(staff, shifts, marks: dict) -> None:
    """Replaces all inputs. `marks` has the status of (person, day, shift), counted from 0."""
    state.version = state.get("version", 0) + 1
    people, kinds = new_ids(len(staff)), new_ids(len(shifts))
    set_table("staff", pd.DataFrame([[*row, i] for row, i in zip(staff, people)], columns=[*STAFF_COLUMNS, "id"]))
    set_table("shifts", pd.DataFrame([[*row, i] for row, i in zip(shifts, kinds)], columns=[*SHIFT_COLUMNS, "id"]))
    state.marks = {(people[s], d, kinds[t]): v for (s, d, t), v in marks.items()}
    state.grid_base = None


def load_texts(texts: dict[str, str]) -> list[str]:
    """Checks CSV texts and loads them when nothing is wrong. Returns what is wrong."""
    shifts, errors = read_shifts(read_csv(texts["shifts"])[0])
    staff, more = read_staff(read_csv(texts["staff"])[0], shifts)
    marks, last = read_availability(read_csv(texts["availability"])[0], staff, shifts) if not errors + more else ({}, [])
    if wrong := errors + more + last:
        return wrong
    put_tables(
        [[q.name, q.min_shifts, q.max_shifts, "; ".join(sorted(q.skills)), "" if q.sunday_before is None else shifts[q.sunday_before].name] for q in staff],
        [[s.name, format_time(s.start), format_time(s.end), s.needs_skill, *s.need] for s in shifts],
        marks,
    )
    return []


def load_sample(demand: str = SAMPLE["shifts"]) -> None:
    files = SAMPLE | {"shifts": demand}
    load_texts({kind: (DATA / name).read_text(encoding="utf-8") for kind, name in files.items()})
    state.pop("upload_note", None)
    state.exact, state.rest, state.wish, state.fair = True, 8.0, 1, 1


def start_own() -> None:
    put_tables([["", 0, 5, "", ""]], [["Morning", "06:00", "14:00", "", *[1] * 7], ["Evening", "14:00", "22:00", "", *[1] * 7]], {})
    state.pop("upload_note", None)


def unpack(files) -> list[tuple[str, bytes]]:
    found = []
    for file in files:
        if not file.name.lower().endswith(".zip"):
            found.append((file.name, file.getvalue()))
            continue
        with zipfile.ZipFile(io.BytesIO(file.getvalue())) as z:
            inside = [i for i in z.infolist() if i.filename.lower().endswith(".csv")][:10]
            if sum(i.file_size for i in inside) > LARGEST_FILE:
                raise ValueError("The files in that ZIP are too large.")
            found += [(i.filename, z.read(i)) for i in inside]
    return found


def load_upload() -> None:
    files = state.get(f"upload_{state.get('uploads', 0)}")
    if not files:
        return
    problem, exact, texts, errors = state.get("problem"), state.exact, {}, []
    try:
        for name, data in unpack(files):
            text = data.decode("utf-8-sig")
            kind = table_kind(read_csv(text)[1])
            if kind is None:
                errors.append(f"{name}: these columns are not known. Save your entries first to see how the files look.")
            elif kind in texts:
                errors.append(f"{name}: there is already another {FILE_NAMES[kind]} file.")
            else:
                texts[kind] = text
    except (UnicodeDecodeError, zipfile.BadZipFile, ValueError, RuntimeError, NotImplementedError) as error:
        errors.append(str(error) if type(error) is ValueError else "That file can't be read. Save it as CSV (UTF-8) and try again.")
    if not errors and texts:
        cleared = "availability" not in texts
        now = report.input_files(problem) if problem else {}
        for kind in ("staff", "shifts"):
            if kind not in texts and f"{FILE_NAMES[kind]}.csv" not in now:
                errors.append(f"Add your {FILE_NAMES[kind]} file too.")
            texts.setdefault(kind, now.get(f"{FILE_NAMES[kind]}.csv", ""))
        texts.setdefault("availability", "staff,day,shift,status\n")
        errors = errors or load_texts(texts)
        if not errors:
            note = "Your files are loaded."
            state.upload_note = ("ok", note + (" There was no availability file, so everyone is available all week." if cleared else ""))
    if errors:
        state.upload_note = ("error", "Nothing was loaded. Fix this first:\n\n" + bullets(errors))
    state.exact = exact
    state.uploads = state.get("uploads", 0) + 1  # empties the upload box


def filled(table: pd.DataFrame) -> list[tuple[int, dict]]:
    """The rows of an edited table that hold something, each with its hidden number."""
    rows = [{k: "" if pd.isna(v) else v for k, v in row.items()} for row in table.to_dict("records")]
    text = ("name",) if "name" in table else ("shift", "start", "end")
    return [(int(row["id"]), row) for row in rows if any(str(row[k]).strip() for k in text)]


if "marks" not in state:
    load_sample()

st.title("Shift Scheduler")
st.write("Who works when next week? Type who you have and how many people each shift needs. The page finds a schedule that keeps your rules, or shows which rule is in the way.")

a, b, c = st.columns(3)
a.button("Sample week", on_click=load_sample, width="stretch")
b.button("Week that can't work", on_click=load_sample, args=("sample_demand_busy.csv",), width="stretch")
c.button("Start my own", on_click=start_own, width="stretch")
with st.expander("Load files I saved"):
    st.file_uploader(
        "The ZIP file from this page, or its CSV files", type=["csv", "zip"], accept_multiple_files=True, key=f"upload_{state.get('uploads', 0)}", on_change=load_upload
    )
if note := state.get("upload_note"):
    (st.success if note[0] == "ok" else st.error)(note[1])

# ---------- 1. shifts ----------

st.header("1. Shifts")
st.write("How many people does each shift need? Type 0 when it is closed.")
people_column = {day.lower(): st.column_config.NumberColumn(day, min_value=0, max_value=MAX_NEED, step=1, width=52) for day in DAYS}
shifts_table = edit_table(
    "shifts",
    column_config={
        "shift": st.column_config.TextColumn("Shift", max_chars=30, pinned=True),
        "start": st.column_config.TextColumn("Start", help="Such as 06:00 or 6:00 AM", width=70),
        "end": st.column_config.TextColumn("End", help="A shift that ends earlier than it starts ends the next day.", width=70),
        "needs_skill": st.column_config.TextColumn("Needs skill", help="At least one person with this skill has to be there. Leave it blank if anyone will do."),
        **people_column,
    },
    column_order=["shift", *people_column, "start", "end", "needs_skill"],
)
shift_rows = filled(shifts_table)
shifts, errors = read_shifts([(n, row) for n, (_, row) in enumerate(shift_rows, start=1)])
shift_names = [s.name for s in shifts]

# ---------- 2. staff ----------

st.header("2. Staff")
st.write("How many shifts can each person work in the week, and what is the least you promised them?")
staff_table = edit_table(
    "staff",
    depends_on=tuple(shift_names),
    column_order=STAFF_COLUMNS,
    column_config={
        "name": st.column_config.TextColumn("Name", max_chars=40, pinned=True),
        "min_shifts": st.column_config.NumberColumn("Least", min_value=0, max_value=7, step=1, width=60),
        "max_shifts": st.column_config.NumberColumn("Most", min_value=0, max_value=7, step=1, width=60),
        "skills": st.column_config.TextColumn("Skills", help="Separate skills with a semicolon."),
        "sunday_before": st.column_config.SelectboxColumn(
            "Sunday before", options=["", *shift_names], help="The shift this person works on the day before this week, so that Monday leaves enough rest."
        ),
    },
)
staff_rows = filled(staff_table)
staff, more = read_staff([(n, row) for n, (_, row) in enumerate(staff_rows, start=1)], shifts)
errors += more

# ---------- 3. availability ----------

st.header("3. Availability")
status = {}
if errors:
    st.info("Fix the notes in step 4 first. Then this table opens.")
else:
    st.write("Everyone is available until you say otherwise.")
    staff_ids, shift_ids = [label for label, _ in staff_rows], [label for label, _ in shift_rows]
    names = dict(zip(staff_ids, (q.name for q in staff)))
    shift_of = dict(zip(shift_ids, shift_names))
    who = st.selectbox("Person", staff_ids, format_func=lambda i: names.get(i, "?"), key=f"person_{state.version}")

    grid_key = f"marks_{state.version}_{state.get('fills', 0)}_{who}_{'_'.join(map(str, shift_ids))}"
    if not state.grid_base or state.grid_base[0] != grid_key:  # the table under an open editor must not change
        cells = {str(t): [state.marks.get((who, d, t), AVAILABLE) for d in range(7)] for t in shift_ids}
        state.grid_base = (grid_key, pd.DataFrame({"day": list(LONG_DAYS), **cells}))
    marked = st.data_editor(
        state.grid_base[1],
        key=grid_key,
        hide_index=True,
        disabled=["day"],
        column_config={
            "day": st.column_config.TextColumn("Day", width=95),
            **{str(t): st.column_config.SelectboxColumn(shift_of[t], options=list(STATUSES), required=True, width=110) for t in shift_ids},
        },
    )
    for t in shift_ids:
        for d, value in enumerate(marked[str(t)]):
            state.marks[who, d, t] = value

    def fill(person: int, columns: list[int]) -> None:
        for d in range(7) if state.fill_day == "Every day" else [LONG_DAYS.index(state.fill_day)]:
            for t in columns if state.fill_shift == "all" else [state.fill_shift]:
                state.marks[person, d, t] = state.fill_status
        state.fills = state.get("fills", 0) + 1

    with st.expander(f"Set several at once for {md(names[who])}"):
        x, y, z = st.columns(3)
        x.selectbox("Day", ["Every day", *LONG_DAYS], key="fill_day")
        y.selectbox("Shift", ["all", *shift_ids], format_func=lambda t: "Every shift" if t == "all" else shift_of.get(t, "?"), key="fill_shift")
        z.selectbox("Set to", STATUSES, index=2, key="fill_status")
        st.button("Set", on_click=fill, args=(who, shift_ids), width="stretch")
    st.caption("**prefers** is a wish: it is granted when the rules allow it. **must work** is fixed before the search starts.")
    where = {label: i for i, label in enumerate(staff_ids)}
    column = {label: i for i, label in enumerate(shift_ids)}
    status = {(where[i], d, column[t]): v for (i, d, t), v in state.marks.items() if i in where and t in column and v != AVAILABLE}

# ---------- 4. rules ----------

st.header("4. Rules and wishes")
exact = st.radio(
    "People on each shift", [True, False], format_func=lambda x: "Exactly the number needed" if x else "At least the number needed", key="exact",
    captions=["", "Extra people come in only when someone would otherwise get too few shifts."],
)  # fmt: skip
rest = st.number_input(
    "Shortest break between two shifts (hours)", 0.0, 24.0, step=0.5, key="rest", help="With 8 hours, nobody works a night shift that ends at 06:00 and a morning shift that starts at 06:00."
)
st.write("When a wish and a fair share pull apart, how much does each count?")
a, b = st.columns(2)
wish = a.slider("Each wish that comes true", 0, 10, key="wish", help="Points gained")
fair = b.slider("Every 10 points of unfairness", 0, 10, key="fair", help="Points lost. Unfairness is the gap between the highest and the lowest share of possible shifts.")
with st.expander("Search settings"):
    seconds = st.slider("Longest search (seconds)", 1, 30, 20)
    seed = st.number_input("Random seed", 0, 1_000_000, 42, help="Often several schedules are equally good. Another seed may show another one.")
st.caption("This page keeps the rules you type. It doesn't know the labor law, contracts or union rules where you are, so check those yourself.")

problem = Problem(tuple(staff), tuple(shifts), status, exact, round(rest * 60))
if not errors:
    errors = lock_conflicts(problem)
state.problem = None if errors else problem
if errors:
    st.error("Fix this first:\n\n" + bullets(errors))
else:
    for line in skill_warnings(problem):
        st.warning(md(line))
    needed, room = sum(sum(s.need) for s in shifts), sum(q.max_shifts for q in staff)
    st.write(f"The week needs **{needed}** shifts filled. Your staff can work **{room}** at most.")
    st.download_button("Save my entries (ZIP)", lambda: report.inputs_zip(problem), "shift-scheduler-entries.zip", "application/zip", on_click="ignore")

inputs = (problem, wish, fair, int(seconds), int(seed))
if st.button("Make the schedule", type="primary", disabled=bool(errors), width="stretch"):
    with st.spinner("Searching..."):
        state.result = (inputs, solve(problem, Weights(wish, fair), seconds, int(seed)))
    state.view = "This one"

# ---------- 5. result ----------

if state.get("result"):
    used, out = state.result
    p = used[0]
    st.header("5. Schedule")
    if used != inputs:
        st.warning("You changed something after this schedule was made. Press **Make the schedule** to update it.")

    views = {"This one": out.chosen, "Wishes first": out.wishes_first, "Fairness first": out.fairness_first}
    m = views[state.get("view") or "This one"].measures  # the one picked below
    if m.rules_met:
        st.success("Every shift is covered and every rule is met.")
    else:
        lead = "**No schedule can meet all the rules.** This one comes closest." if out.rules_proven else (
            "**No schedule that meets all the rules was found.** The search ended before it could tell whether there is one. Allow more seconds and try again."
        )  # fmt: skip
        st.error(lead + " Still open:\n\n" + bullets(report.problems(p, m)))
        if m.short:
            st.caption("Which shift stays open can differ between equally good schedules. How many people are missing does not.")
        st.subheader("Which rule is in the way?")
        if out.reliefs:
            st.write("The same week again, with one change at a time:")
            st.table(pd.DataFrame({"Change": [md(r.rule) for r in out.reliefs], "Still open": [report.left_over(r.tiers) for r in out.reliefs]}).set_index("Change"))
            st.caption("Changes that are not listed don't help on their own.")
        else:
            st.write("No single change helps on its own. Look at the open shifts above, and change two things together.")
        if not out.reliefs_complete:
            st.caption("The time ran out before every change was tried to the end, so this list may miss one.")

    view = st.segmented_control("Show", list(views), key="view", required=True)
    shown = views[view]
    m = shown.measures
    title = st.text_input("Title for printing", "Weekly schedule", max_chars=80)
    st.html(f"<style>{report.STYLE}</style>")  # on its own, because Streamlit handles a style alone in a special way
    st.html(report.grid_html(p, shown.grid) + report.key_html(p))

    st.subheader("What each choice costs")
    rows = []
    for name, answer in views.items():
        shares = [report.share(load, room) for load, room in zip(answer.measures.loads, answer.measures.rooms) if room]
        rows.append({
            "Schedule": name, "Wishes granted": f"{answer.measures.wishes} of {sum(answer.measures.asked)}",
            "Shares of possible shifts": f"{report.percent(min(shares))} to {report.percent(max(shares))}" if shares else "none",
            "Gap": f"{report.percent(answer.measures.gap)[:-1]} points",
        })  # fmt: skip
    st.table(pd.DataFrame(rows).set_index("Schedule"))
    if len({(x.measures.wishes, x.measures.gap) for x in views.values()}) == 1:
        st.write("Nothing has to be given up here: the same schedule grants the most wishes and shares the work most evenly.")
    else:
        st.write("**Wishes first** grants as many wishes as it can, then shares the work evenly. **Fairness first** does it the other way round.")

    st.subheader("Each person")
    st.dataframe(pd.DataFrame(report.person_rows(p, shown.grid, m)), hide_index=True)
    st.caption("Share is shifts worked out of shifts this person could work: the most they may work, or fewer when they are available on fewer days.")
    st.subheader("People on each shift")
    st.html(report.coverage_html(p, m))
    st.caption("People at work / people needed")
    if sunday := report.next_week(p, shown.grid):
        st.info("For next week, fill in **Sunday before** with: " + md(sunday) + ".")

    a, b = st.columns(2)
    # The mark at the start tells Excel that the file is UTF-8, so accents survive.
    a.download_button("Schedule as CSV", ("\ufeff" + report.schedule_csv(p, shown.grid, m)).encode(), "schedule.csv", "text/csv", on_click="ignore", width="stretch")
    b.download_button("Page to print", report.print_html(p, shown.grid, m, title), "schedule.html", "text/html", on_click="ignore", width="stretch")

    with st.expander("How sure is this answer?"):
        if shown.proven:
            st.write("Proven best: no other schedule does better on these goals. Others may be just as good.")
        else:
            st.write("This is a good schedule, but the search ended before it could prove that nothing better exists.")
        if shown.repeatable:
            st.write("The same entries, settings and seed give the same schedule again.")
        else:
            st.write("The time limit ended the search, so running it again may give a different schedule.")
        st.write(
            f"The search took {out.seconds:.1f} seconds. Goals count in this order: every shift covered, the needed skill there, everyone at their minimum, "
            "no extra people, and then wishes and fairness by your weights. Every schedule is checked against the rules a second time before it is shown."
        )

st.divider()
st.caption(
    "Your entries go to the computer that runs this app, which is your own when you start it yourself. The app keeps them in memory only, so save them before you close the page. "
    f"Up to {MAX_STAFF} people and {MAX_SHIFTS} shifts."
)
