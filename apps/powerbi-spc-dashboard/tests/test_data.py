"""Checks on the data files, the control chart math and the generated docs.

Run from the repository root:  python -m unittest discover -s tests -v
"""

import csv
import re
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import build_docs  # noqa: E402
import make_data  # noqa: E402
import spc  # noqa: E402

HEADERS = {
    "calendar.csv": ["date", "day_no", "year", "month_no", "month", "week_start", "weekday"],
    "inspections.csv": ["date", "line", "shift", "units_inspected", "units_defective"],
    "measurements.csv": ["date", "line", "subgroup", "sample_no", "diameter_mm"],
    "downtime.csv": ["date", "line", "shift", "cause", "minutes"],
}


def words(path):
    return (ROOT / path).read_text(encoding="utf-8")


class DataFiles(unittest.TestCase):
    def test_headers_and_row_counts(self):
        rows = {"calendar.csv": 120, "inspections.csv": 480, "measurements.csv": 1200, "downtime.csv": 800}
        for name, header in HEADERS.items():
            with open(spc.DATA / name, newline="", encoding="utf-8") as f:
                data = list(csv.reader(f))
            self.assertEqual(data[0], header, name)
            self.assertEqual(len(data) - 1, rows[name], name)
            self.assertTrue(all(len(r) == len(header) and all(r) for r in data), name)

    def test_calendar_has_every_day_once(self):
        rows = spc.read("calendar.csv")
        start = date(2026, 7, 1)
        for i, r in enumerate(rows):
            d = start + timedelta(days=i)
            self.assertEqual(r["date"], d.isoformat())
            self.assertEqual(int(r["day_no"]), i + 1)
            self.assertEqual((int(r["year"]), int(r["month_no"])), (d.year, d.month))
            self.assertEqual(date.fromisoformat(r["week_start"]).weekday(), 0)
            self.assertLess((d - date.fromisoformat(r["week_start"])).days, 7)

    def test_every_date_is_in_the_calendar(self):
        known = {r["date"] for r in spc.read("calendar.csv")}
        for name in ("inspections.csv", "measurements.csv", "downtime.csv"):
            self.assertLessEqual({r["date"] for r in spc.read(name)}, known, name)

    def test_inspections_are_possible(self):
        seen = set()
        for r in spc.read("inspections.csv"):
            n, bad = int(r["units_inspected"]), int(r["units_defective"])
            self.assertTrue(200 <= n <= 260)
            self.assertTrue(0 <= bad <= n)
            seen.add((r["date"], r["line"], r["shift"]))
        self.assertEqual(len(seen), 480)

    def test_five_samples_in_every_subgroup(self):
        groups = {}
        for r in spc.read("measurements.csv"):
            groups.setdefault((r["date"], r["line"], r["subgroup"]), []).append(int(r["sample_no"]))
            self.assertTrue(24.9 < float(r["diameter_mm"]) < 25.1)
        self.assertEqual(len(groups), 240)
        self.assertTrue(all(g == [1, 2, 3, 4, 5] for g in groups.values()))

    def test_downtime_is_possible(self):
        for r in spc.read("downtime.csv"):
            self.assertIn(r["cause"], make_data.CAUSES)
            self.assertGreater(int(r["minutes"]), 0)
            self.assertLess(int(r["minutes"]), 720)
            self.assertIn(r["line"], "AB")
            self.assertIn(r["shift"], ("Day", "Night"))

    def test_same_seed_gives_identical_files(self):
        with tempfile.TemporaryDirectory() as one, tempfile.TemporaryDirectory() as two:
            make_data.write_all(one)
            make_data.write_all(two)
            for name in HEADERS:
                first = (Path(one) / name).read_bytes()
                self.assertEqual(first, (Path(two) / name).read_bytes(), name)
                self.assertEqual(first, (spc.DATA / name).read_bytes(), f"data/{name} is out of date")


class PublishedExamples(unittest.TestCase):
    """Montgomery, Introduction to Statistical Quality Control, chapters 6 and 7."""

    def test_p_chart(self):
        cans = [12, 15, 8, 10, 4, 7, 16, 9, 14, 10, 5, 6, 17, 12, 22,
                8, 10, 5, 13, 11, 20, 18, 24, 15, 9, 12, 7, 13, 9, 6]
        center, low, high = spc.p_limits(cans, [50] * 30)
        self.assertEqual(sum(cans), 347)
        self.assertAlmostEqual(center, 0.2313, 4)
        self.assertAlmostEqual(low[0], 0.0524, 4)
        self.assertAlmostEqual(high[0], 0.4102, 4)
        self.assertEqual(spc.outside([c / 50 for c in cans], low, high), [15, 23])

    def test_xbar_chart_from_the_piston_ring_summary(self):
        _, low, high, _ = spc.xbar_limits([74.001] * 25, [0.0094] * 25, 5)
        self.assertAlmostEqual(high, 74.014, 3)
        self.assertAlmostEqual(low, 73.988, 3)

    def test_c4_constants(self):
        for n, value in ((2, 0.7979), (5, 0.9400), (10, 0.9727), (25, 0.9896)):
            self.assertAlmostEqual(spc.c4(n), value, 4)


class SignalRules(unittest.TestCase):
    def test_limits_themselves_are_inside(self):
        self.assertEqual(spc.outside([1, 2, 3, 3.1, 0.9], [1] * 5, [3] * 5), [4, 5])

    def test_run_needs_eight_points(self):
        self.assertEqual(spc.runs([-1] + [1] * 7 + [-1], 0), [])
        self.assertEqual(spc.runs([-1] + [1] * 8 + [-1], 0), [(2, 9, "above")])
        self.assertEqual(spc.runs([-1] * 9, 0), [(1, 9, "below")])

    def test_point_on_the_center_line_neither_counts_nor_breaks(self):
        self.assertEqual(spc.runs([1] * 4 + [0] + [1] * 3, 0), [])
        self.assertEqual(spc.runs([1] * 4 + [0] + [1] * 4, 0), [(1, 9, "above")])

    def test_p_limits_stay_between_zero_and_one(self):
        _, low, high = spc.p_limits([1, 0, 0], [20, 20, 20])
        self.assertEqual(low[0], 0)
        _, low, high = spc.p_limits([19, 20, 20], [20, 20, 20])
        self.assertEqual(high[0], 1)


class PlannedSignals(unittest.TestCase):
    def test_line_b_defects_shift_after_day_90(self):
        c = spc.defect_chart("B")
        before = sum(c["bad"][:90]) / sum(c["seen"][:90])
        after = sum(c["bad"][90:]) / sum(c["seen"][90:])
        self.assertGreater(after, 1.5 * before)
        self.assertGreater(min(c["outside"]), 90)
        self.assertGreaterEqual(len(c["outside"]), 10)

    def test_line_b_diameter_drifts_after_day_70(self):
        c = spc.diameter_chart("B")
        self.assertGreater(min(c["outside"]), 70)
        self.assertGreaterEqual(len(c["outside"]), 20)
        self.assertEqual(c["runs"][0][2], "above")

    def test_line_a_stays_quiet(self):
        self.assertLessEqual(len(spc.defect_chart("A")["outside"]), 1)
        self.assertEqual(spc.defect_chart("A")["runs"], [])
        self.assertEqual(spc.diameter_chart("A")["outside"], [])
        self.assertEqual(spc.diameter_chart("A")["runs"], [])

    def test_baseline_has_no_signals(self):
        for chart in (spc.defect_chart("A"), spc.defect_chart("B"), spc.diameter_chart("A"), spc.diameter_chart("B")):
            self.assertFalse([p for p in chart["outside"] if p <= spc.BASELINE_DAYS])
            self.assertFalse([r for r in chart["runs"] if r[0] <= spc.BASELINE_DAYS])

    def test_older_way_of_averaging_sds_flags_the_same_days(self):
        for line in "AB":
            new, old = spc.diameter_chart(line), spc.diameter_chart(line, pooled=True)
            self.assertEqual(new["outside"], old["outside"])
            self.assertLess(abs(new["high"][0] - old["high"][0]), 0.001)


class Documents(unittest.TestCase):
    def test_generated_files_are_up_to_date(self):
        for path, content in build_docs.outputs().items():
            found = path.read_text(encoding="utf-8")
            if path.suffix == ".svg":  # some storage adds a tag saying where the file came from
                found = re.sub(r"<metadata>.*?</metadata>", "", found, flags=re.S)
                found = re.sub(r' xmlns:c2pa="[^"]*"', "", found)
            self.assertTrue(found == content, f"run build_docs.py: {path.name} is out of date")

    def test_measures_use_real_tables_and_columns(self):
        dax = re.sub(r'"[^"]*"', '""', re.sub(r"//.*", "", words("powerbi/measures.dax")))
        columns = {(n[:-4], c) for n, cs in HEADERS.items() for c in cs}
        defined = set(re.findall(r"MEASURE (\w+)\[([^\]]+)\]", dax))
        used = set(re.findall(r"'?(\w+)'?\[([^\]]+)\]", dax))
        self.assertEqual(used - columns - defined, set())
        names = {m for _, m in defined}
        self.assertEqual(len(names), 21)
        alone = set(re.findall(r"(?<![\w'])\[([^\]]+)\]", dax)) - {"No", "Power BI", "Expected", "Minutes"}
        self.assertEqual(alone - names, set())

    def test_each_measure_is_defined_before_it_is_used(self):
        seen = set()
        for _, _, name, note, formula in build_docs.measures(words("powerbi/measures.dax")):
            used = set(re.findall(r"(?<![\w'])\[([^\]]+)\]", formula))
            self.assertLessEqual(used, seen, name)
            self.assertTrue(note, f"{name} needs a description")
            seen.add(name)

    def test_brackets_balance(self):
        dax = re.sub(r'"[^"]*"', "", re.sub(r"//.*", "", words("powerbi/measures.dax")))
        for a, b in ("()", "[]"):
            self.assertEqual(dax.count(a), dax.count(b))

    def test_guide_names_only_real_fields(self):
        guide = words("docs/BUILD_ON_PC.md")
        columns = {(n[:-4], c) for n, cs in HEADERS.items() for c in cs}
        for ref in re.findall(r"`(\w+)\[(\w+)\]`", guide):
            self.assertIn(ref, columns)
        names = {m[2] for m in build_docs.measures(words("powerbi/measures.dax"))}
        for name in ("Units Defective", "Units Inspected", "Mean Diameter", "Samples Measured", "Diameter SD",
                     "Total Downtime", "Downtime Share", "Cumulative Downtime Share"):
            self.assertIn(name, names)
            self.assertIn(f"`{name}`", guide)

    def test_data_dictionary_covers_every_column(self):
        text = words("docs/DATA.md")
        for name, cs in HEADERS.items():
            section = text.split(f"## {name}")[1].split("\n## ")[0]
            for c in cs:
                self.assertIn(f"| `{c}` |", section, name)

    def test_showcase_page(self):
        page = re.sub(r"<!--.*?-->", "", words("index.html"), flags=re.S)
        self.assertIn("made up", page.lower())
        self.assertNotIn("<script", page)
        self.assertNotRegex(page, r'(src|srcset)="https?:')
        self.assertNotRegex(page, r'<link[^>]+href="https?:')
        for tag in re.findall(r"<img[^>]*>", page):
            self.assertRegex(tag, r'alt="[^"]{20,}"')
        for target in re.findall(r'(?:src|href)="(?!https?:|#)([^"]+)"', page):
            self.assertTrue((ROOT / target).exists(), target)

    def test_previews_say_what_they_are(self):
        for path in (ROOT / "images").glob("preview_*.svg"):
            ET.parse(path)
            self.assertIn("Not a Power BI screenshot", path.read_text(encoding="utf-8"))

    def test_no_power_bi_files_in_the_repository(self):
        found = [p for ext in ("pbix", "pbit", "pbiviz") for p in ROOT.rglob(f"*.{ext}")]
        self.assertEqual(found, [])


if __name__ == "__main__":
    unittest.main()
