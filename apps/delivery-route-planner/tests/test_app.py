"""Runs the real page with Streamlit's own test tool. No browser is involved."""

from datetime import time

import pytest
from conftest import ROOT
from streamlit.testing.v1 import AppTest


@pytest.fixture
def page():
    return AppTest.from_file(str(ROOT / "app.py"), default_timeout=60).run()


def press(page, label):
    return next(b for b in page.button if b.label == label).click().run()


def words(page):
    return " ".join(str(e.value) for kind in ("markdown", "caption", "error", "success", "warning", "info") for e in getattr(page, kind))


def test_sample_to_routes(page):
    assert not page.exception and "25 stops, total demand 135" in words(page)
    press(page, "Plan routes")
    assert not page.exception
    assert page.metric[0].value == "25 of 25" and page.metric[1].value == "4 of 4"
    assert "shorter" in words(page) and "Every stop is served" in words(page)
    tables = [d.value for d in page.dataframe]
    assert len(tables) == 5 and sum(len(t) for t in tables[:4]) == 25
    assert sum(t["Deliver"].sum() for t in tables[:4]) == 135
    assert len(page.get("download_button")) == 6


def test_map_can_show_one_van(page):
    press(page, "Plan routes")
    page.selectbox(key="shown_van").select("Van 2").run()
    assert not page.exception


def test_changing_the_fleet_marks_the_plan_as_old_then_compares(page):
    press(page, "Plan routes")
    page.number_input(key="capacity").set_value(45).run()
    assert "changed something" in words(page)
    press(page, "Plan routes")
    assert "3 vans instead of 4" in words(page) and "changed something" not in words(page)


def test_tight_sample_with_two_vans_names_the_stop_left_out(page):
    press(page, "Load tight time windows")
    page.number_input(key="vans").set_value(2).run()
    press(page, "Plan routes")
    assert not page.exception
    assert page.metric[0].value == "9 of 10" and "1 stop not planned" in words(page)


def test_not_enough_capacity(page):
    page.number_input(key="vans").set_value(3).run()
    press(page, "Plan routes")
    assert "Not enough capacity: the stops need 135, but 3 vans × 40 hold 120" in words(page)
    assert not page.exception and not page.metric


def test_bad_rows_and_night_shift_block_the_button(page):
    page.text_area(key="stops_text").set_value("name,lat,lon,demand\nDEPOT,33.5,-101.9,0\nA,33.6,-101.8,lots\n").run()
    assert "Row 3: demand must be a whole number" in words(page)
    assert next(b for b in page.button if b.label == "Plan routes").disabled
    press(page, "Load 25 sample stops")
    page.time_input(key="shift_start").set_value(time(20, 0)).run()
    assert "past midnight" in words(page) and not page.exception


def test_upload(page):
    page.file_uploader(key="upload").upload("mine.csv", b"name,lat,lon,demand\nDEPOT,33.5,-101.9,0\nA,33.6,-101.8,4\n", "text/csv").run()
    assert not page.exception and "1 stop, total demand 4" in words(page)
    press(page, "Plan routes")
    assert page.metric[0].value == "1 of 1"
