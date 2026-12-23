"""Streamlit page for the Delivery Route Planner. Run: streamlit run app.py"""

from dataclasses import asdict
from datetime import time
from pathlib import Path

import pandas as pd
import pydeck as pdk
import streamlit as st

from planner.baseline import nearest_neighbor
from planner.data import MAX_STOPS, format_time, parse_stops
from planner.export import km, plan_csv, problem_summary, route_rows, sheets_html, window_text
from planner.plan import Fleet, build_problem, cannot_serve
from planner.solve import NotEnoughCapacity, solve

DATA = Path(__file__).parent / "data"
SAMPLES = {
    "lubbock": ("sample_lubbock.csv", {"vans": 4, "capacity": 40, "hours": 9.0}),
    "tight": ("sample_tight_windows.csv", {"vans": 3, "capacity": 40, "hours": 4.0}),
}
# One color per van, in a fixed order. Vans after the eighth are gray and told apart by their labels.
COLORS = ["#257de0", "#f47230", "#00b894", "#a3195b", "#f2a600", "#008a17", "#6a4ce2", "#ec4647"]
GRAY = "#7a7a7a"

st.set_page_config(page_title="Delivery Route Planner", page_icon="🚚", layout="centered")


def load_sample(key: str) -> None:
    file, fleet = SAMPLES[key]
    st.session_state.stops_text = (DATA / file).read_text(encoding="utf-8")
    st.session_state.shift_start = time(8, 0)
    st.session_state.update(fleet)


def load_upload() -> None:
    file = st.session_state.upload
    if file is None:
        return
    st.session_state.pop("upload_error", None)
    try:
        st.session_state.stops_text = file.getvalue().decode("utf-8-sig")
    except UnicodeDecodeError:
        st.session_state.upload_error = "That file is not plain text. Save it as CSV (UTF-8) and try again."


def color(van: int) -> str:
    return COLORS[van - 1] if van <= len(COLORS) else GRAY


def rgb(hex_color: str) -> list[int]:
    return [int(hex_color[i : i + 2], 16) for i in (1, 3, 5)]


def plural(n: int, word: str) -> str:
    return f"{n} {word}" if n == 1 else f"{n} {word}s"


def route_map(plan, depot, stops, only: int | None) -> pdk.Deck:
    paths, dots, vans = [], [], []
    for van, route in enumerate(plan.routes, start=1):
        if only not in (None, van):
            continue
        shade = rgb(color(van))
        places = [stops[i - 1] for i in route.order]
        paths.append({
            "path": [[p.lon, p.lat] for p in [depot, *places, depot]],
            "color": shade,
            "tip": f"Van {van}: {plural(len(places), 'stop')}, {km(route.distance)} km",
        })  # fmt: skip
        for order, (place, visit) in enumerate(zip(places, route.visits), start=1):
            tip = f"Van {van}, stop {order}: {place.name}\nArrive {format_time(visit.arrive)}, deliver {place.demand}"
            dots.append({"at": [place.lon, place.lat], "color": shade, "label": str(order), "tip": tip})
        far = max(places, key=lambda p: (p.lat - depot.lat) ** 2 + (p.lon - depot.lon) ** 2)
        vans.append({"at": [far.lon, far.lat], "label": f"Van {van}"})
    if only is None:
        for i in plan.left_out:
            place = stops[i - 1]
            dots.append({"at": [place.lon, place.lat], "color": [25, 25, 25], "label": "!", "tip": f"Not planned: {place.name}"})
    home = [{"at": [depot.lon, depot.lat], "label": "Depot", "tip": f"Depot: {depot.name}"}]

    def text(rows, size, ink, **more):
        return pdk.Layer("TextLayer", rows, get_position="at", get_text="label", get_size=size, get_color=ink, **more)

    tag = {"background": True, "get_background_color": [255, 255, 255, 235], "background_padding": [5, 2], "get_pixel_offset": [0, -24]}
    layers = [
        pdk.Layer("PathLayer", paths, get_path="path", get_color="color", width_min_pixels=3, width_max_pixels=3, pickable=True),
        pdk.Layer(
            "ScatterplotLayer", dots, get_position="at", get_fill_color=[255, 255, 255], get_line_color="color", stroked=True,
            radius_min_pixels=11, radius_max_pixels=11, line_width_min_pixels=3, pickable=True,
        ),
        pdk.Layer(
            "ScatterplotLayer", home, get_position="at", get_fill_color=[25, 25, 25], get_line_color=[255, 255, 255], stroked=True,
            radius_min_pixels=8, radius_max_pixels=8, line_width_min_pixels=2, pickable=True,
        ),
        text(dots, 13, [25, 25, 25]),
        text(vans, 14, [25, 25, 25], **tag),
        text(home, 14, [25, 25, 25], **tag),
    ]  # fmt: skip
    points = [[p.lon, p.lat] for p in [depot, *stops]]
    view = pdk.data_utils.compute_view(points, view_proportion=1)
    view.pitch = view.bearing = 0
    view.zoom = max(1, min(view.zoom, 14) - 0.6)  # room for the labels
    # `text` rather than `html`, so a stop name is never read as markup.
    return pdk.Deck(layers=layers, initial_view_state=view, map_style="light", tooltip={"text": "{tip}"})


if "stops_text" not in st.session_state:
    load_sample("lubbock")

st.title("Delivery Route Planner")
st.write("Which van goes where, and in what order? Load your stops, set your fleet, and get routes that fit every van and time window.")

st.header("1. Stops")
left, right = st.columns(2)
left.button("Load 25 sample stops", on_click=load_sample, args=("lubbock",), width="stretch")
right.button("Load tight time windows", on_click=load_sample, args=("tight",), width="stretch")
with st.expander("Use your own stops"):
    st.file_uploader("Upload a CSV file", type=["csv", "txt"], key="upload", on_change=load_upload)
    st.text_area("Or paste and edit rows here", key="stops_text", height=220)
    st.caption(
        "Columns: name, lat, lon, demand, and if you like tw_start, tw_end (times such as 09:00) and service_min. "
        f"Name the depot row DEPOT, or put it first. Up to {MAX_STOPS} stops."
    )
if message := st.session_state.get("upload_error"):
    st.error(message)

parsed = parse_stops(st.session_state.stops_text)
if parsed.errors:
    st.error("Fix these rows first:\n\n" + "\n".join(f"- {line}" for line in parsed.errors[:10]).replace("$", r"\$"))
    if len(parsed.errors) > 10:
        st.caption(f"And {len(parsed.errors) - 10} more.")
for note in parsed.notes:
    st.info(note.replace("$", r"\$"))

st.header("2. Fleet")
a, b = st.columns(2)
vans = a.number_input("Number of vans", 1, 30, key="vans")
capacity = b.number_input("Capacity per van", 1, 1_000_000, key="capacity", help="In the same unit as demand: boxes, pallets or kilograms.")
start = a.time_input("Shift starts", key="shift_start")
hours = b.number_input("Shift length (hours)", 0.5, 24.0, step=0.5, key="hours")
speed = a.number_input("Average speed (km/h)", 5, 120, 40, key="speed", help="Real roads are longer than the straight lines used here, so choose a speed below what vans really drive.")
limit = b.slider("Longest search (seconds)", 2, 30, 10, key="limit")
seed = st.number_input("Random seed", 0, 1_000_000, 42, key="seed", help="The search makes random choices. The same seed repeats them.")

shift_start = start.hour * 60 + start.minute if start else 0
fleet = Fleet(int(vans), int(capacity), float(speed), shift_start, round(hours * 60))
ready = not parsed.errors
if fleet.shift_end > 24 * 60:
    st.error("The shift runs past midnight. Start earlier or make it shorter.")
    ready = False

if ready:
    problem = build_problem(parsed.depot, parsed.stops, fleet)
    st.caption(f"{problem_summary(problem)}. The fleet holds {fleet.vans * fleet.capacity:,}.")

inputs = (st.session_state.stops_text, asdict(fleet), int(limit), int(seed))
if st.button("Plan routes", type="primary", disabled=not ready, width="stretch"):
    old = st.session_state.get("result")
    st.session_state.result = None
    try:
        with st.spinner(f"Searching for good routes, up to {limit} seconds..."):
            solved = solve(problem, seconds=limit, seed=int(seed))
        st.session_state.result = {
            "inputs": inputs,
            "solved": solved,
            "simple": nearest_neighbor(problem),
            "depot": parsed.depot,
            "stops": parsed.stops,
            "fleet": fleet,
            "before": old if old and old["inputs"][0] == inputs[0] and old["inputs"] != inputs else None,
        }
        if st.session_state.result["before"]:
            st.session_state.result["before"]["before"] = None  # keep one step of history
        st.session_state.shown_van = "All vans"
    except NotEnoughCapacity as error:
        st.error(str(error))

result = st.session_state.get("result")
if result:
    solved, simple, depot, stops = result["solved"], result["simple"], result["depot"], result["stops"]
    plan = solved.plan
    st.header("3. Routes")
    if result["inputs"] != inputs:
        st.warning("You changed something after this plan was made. Press **Plan routes** to update it.")

    if plan.left_out:
        names = [f"- **{stops[i - 1].name}**: {reason}" for i, reason in sorted(plan.left_out.items())]
        st.error(f"{plural(len(names), 'stop')} not planned:\n\n" + "\n".join(names).replace("$", r"\$"))
    else:
        st.success("Every stop is served, on time and within capacity.")

    one, two, three = st.columns(3)
    one.metric("Stops served", f"{plan.served} of {len(stops)}")
    two.metric("Vans used", f"{len(plan.routes)} of {result['fleet'].vans}")
    three.metric("Total distance", f"{km(plan.distance):,} km")

    if simple.served != plan.served:
        st.write(
            f"The simple plan (always drive to the nearest stop that fits) serves {simple.served} of {len(stops)} stops, "
            f"so its {km(simple.distance):,} km is not a fair comparison."
        )
    elif simple.distance:
        saved = simple.distance - plan.distance
        share = abs(saved) / simple.distance
        st.write(
            f"The simple plan (always drive to the nearest stop that fits) needs {km(simple.distance):,} km "
            f"with {plural(len(simple.routes), 'van')}. This plan is **{km(abs(saved)):,} km ({share:.1%}) "
            f"{'shorter' if saved >= 0 else 'longer'}**." + ("" if saved >= 0 else " Allow a longer search and plan again.")
        )
    if before := result["before"]:
        last = before["solved"].plan
        change = plan.distance - last.distance
        st.write(
            f"Compared with your last plan for these stops: {plan.served} stops served instead of {last.served}, "
            f"{plural(len(plan.routes), 'van')} instead of {len(last.routes)}, "
            f"{km(abs(change)):,} km {'more' if change > 0 else 'less'}."
        )

    if plan.routes:
        choices = ["All vans"] + [f"Van {n}" for n in range(1, len(plan.routes) + 1)]
        shown = st.selectbox("Show on the map", choices, key="shown_van")
        only = None if shown == "All vans" else int(shown.split()[1])
        st.pydeck_chart(route_map(plan, depot, stops, only), height=440, alt="Map of the routes. The tables below list the same stops.")
        st.caption("Lines are straight, not roads. Real driving distances are longer. The numbers are the order of the stops.")

    for van, route in enumerate(plan.routes, start=1):
        st.html(
            f'<h3 style="margin:0"><span style="color:{color(van)}" aria-hidden="true">&#9679;</span> Van {van}: '
            f"{plural(len(route.visits), 'stop')}, {km(route.distance)} km</h3>"
        )
        st.write(
            f"Leaves at {format_time(route.depart)} carrying {route.load} of {result['fleet'].capacity}. Back at {format_time(route.back)}."
        )
        st.dataframe(pd.DataFrame(route_rows(route, stops)), hide_index=True)
        st.download_button(
            f"Route sheet for van {van}", sheets_html(plan, depot, stops, van), f"route-sheet-van-{van}.html", "text/html", on_click="ignore"
        )

    if plan.routes:
        st.subheader("Totals")
        rows = [
            {"Van": str(n), "Stops": len(r.visits), "Load": r.load, "Km": km(r.distance), "Leaves": format_time(r.depart), "Back": format_time(r.back)}
            for n, r in enumerate(plan.routes, start=1)
        ]
        rows.append({
            "Van": "All", "Stops": plan.served, "Load": sum(r.load for r in plan.routes), "Km": km(plan.distance),
            "Leaves": format_time(min(r.depart for r in plan.routes)), "Back": format_time(max(r.back for r in plan.routes)),
        })  # fmt: skip
        st.dataframe(pd.DataFrame(rows), hide_index=True)
    if plan.left_out:
        rows = [
            {"Not planned": stops[i - 1].name, "Deliver": stops[i - 1].demand, "Window": window_text(stops[i - 1]), "Why": reason}
            for i, reason in sorted(plan.left_out.items())
        ]
        st.dataframe(pd.DataFrame(rows), hide_index=True)

    c, d = st.columns(2)
    # The mark at the start tells Excel the file is UTF-8, so accents survive.
    c.download_button(
        "Download all routes (CSV)", ("\ufeff" + plan_csv(plan, depot, stops)).encode(), "routes.csv", "text/csv", on_click="ignore", width="stretch"
    )
    if plan.routes:
        d.download_button(
            "All route sheets (to print)", sheets_html(plan, depot, stops), "route-sheets.html", "text/html", on_click="ignore", width="stretch"
        )

    with st.expander("About this answer"):
        ending = (
            f"The search ended by itself after {solved.rounds:,} rounds in {solved.seconds:.1f} seconds, because it had stopped finding shorter plans. "
            "The same stops, settings and seed give this plan again."
            if solved.settled
            else f"The time limit ended the search after {solved.rounds:,} rounds. A longer search may find a shorter plan, "
            "and running it again may give a slightly different one."
        )
        st.write(ending)
        st.write(
            "This is a good plan, not a proven best one. The planner serves as many stops as it can first, then keeps the total distance low. "
            "It does not try to use fewer vans, share the work evenly or cut waiting time. Every plan is rechecked against the capacity, time window and shift rules before it is shown."
        )

st.divider()
st.caption(
    "Your stops go to the computer that runs this app, which is your own when you start it yourself. The app keeps them in memory only. "
    "The map background comes from CARTO, whose servers see which area you look at."
)
