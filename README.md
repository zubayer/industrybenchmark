# Industrial Engineering Workbench

**by Zubayer** · [GitHub](https://github.com/zubayer) · [Facebook](https://www.facebook.com/zubayer) · [Threads](https://www.threads.com/@zubayer) · [X](https://x.com/aurthohin) · [Instagram](https://www.instagram.com/zubayer/)

Industrial engineering tools on one page: staffing, line balance, capacity, quality, project control, cost and supply. Pick a box, and the tool opens inside the page.

## In plain words

An industrial engineer answers questions like these all week. How many people does this counter need? Which station slows the line? Does this machine pay for itself? Each question has its own method, and each method here has its own small tool.

**Think of a workbench in a garage.** Every tool hangs in its own place on the wall. You take down the one you need, use it, and hang it back. The bench doesn't do the work, but it saves you from searching three drawers for a wrench.

| At the workbench | On this page |
|---|---|
| The wall of tools | The boxes, in five groups |
| Taking down a tool | Tapping a box |
| Hanging it back | **Projects**, at the top left |
| The label on the handle | **About**: what the tool does, a comparison and its limits |
| Tools left out on the bench | The last six projects stay open, so what you typed is still there |

## An example: does a late supplier still deserve first place?

1. Open **Delivery and Material Tracker**. It starts with a made-up list of orders. On its **Lines** tab, choose **Save as CSV**.
2. Go back with **Projects** and open **Supplier Scorecard**.
3. On its **Suppliers** tab, choose **Read on-time results** and pick the file. The scores change to match what was really delivered.

Change a weight, and you see whether first place holds.

## How to use it

You need a browser, and Python 3 to serve the files. Nothing gets installed.

```
git clone https://github.com/zubayer/industrybenchmark
cd industrybenchmark
python3 -m http.server 8000
```

Open <http://localhost:8000>. Opening `index.html` by double-click isn't enough, because browsers don't let such a page load the tools.

- **Open a project:** tap its box. **Go back:** tap **Projects**, or use the browser's back button.
- **Read about it:** tap **About**. From there you can open the project on its own, or go to its code and guide.
- **Keep your entries:** they stay in your browser and are never sent anywhere. Some tools forget them when the page closes, so save anything you need as a file.

## The projects

Each folder has its own README with an explanation, an example, the steps, and how the math was checked.

| Project | What it does | Status |
|---|---|---|
| [Queue Staffing Lab](apps/queue-staffing-lab/) | How many people a counter, help desk or dock needs. | Working tool |
| [Line Balance Lab](apps/line-balance-lab/) | Shares assembly work so every station keeps up. | Working tool |
| [Layout Flow Analyzer](apps/layout-flow-analyzer/) | How far material travels, and which departments to swap. | Working tool |
| [Capacity Loading Planner](apps/capacity-loading-planner/) | Whether a week of orders fits your people and machines. | Working tool |
| [Shift Scheduler](apps/shift-scheduler/) | Who works when next week, with every shift covered. | Saved sample |
| [Capability Check](apps/capability-check/) | Whether a process is steady and stays inside its limits. | Working tool |
| [PFMEA and 8D Tracker](apps/pfmea-8d-tracker/) | What could go wrong first, and how to fix what did. | Working tool |
| [Downtime Log](apps/downtime-log/) | Log machine stops and see what costs the most time. | Working tool |
| [Green Belt Test Picker](apps/green-belt-test-picker/) | A quiz on picking the right Lean Six Sigma tool. | Working tool |
| [Power BI Control Chart Dashboard](apps/powerbi-spc-dashboard/) | Preview of a quality report, with the guide to build it. | Preview only |
| [Critical Path Planner](apps/critical-path-planner/) | Which activities decide the finish date. | Working tool |
| [Project Controls Tracker](apps/project-controls-tracker/) | What is waiting, and whether cost and schedule hold. | Working tool |
| [Capital Request Builder](apps/capital-request-builder/) | Whether a machine pays off, on one page for a manager. | Working tool |
| [Inventory Policy Lab](apps/inventory-policy-lab/) | How much to order, when, and how much spare to keep. | Working tool |
| [Delivery and Material Tracker](apps/material-tracker/) | Which ordered items are late, and who keeps promises. | Working tool |
| [Supplier Scorecard](apps/supplier-scorecard/) | Scores suppliers your way, and finds the lowest total cost. | Working tool |
| [Delivery Route Planner](apps/delivery-route-planner/) | Which van goes where, in what order, and when. | Saved sample |
| RenderCV Resumes | One master resume that builds a clean PDF per job type. | Private project |
| Repo Maintenance | Upkeep for two earlier apps, Markdown Lab and EcoCalc. | In progress |

**Working tool** takes your own numbers. **Saved sample** shows results from a Python app whose code is in the folder. **Preview only** means that the Power BI report isn't built yet: its data, formulas and build guide are here. A **private project** has only a description. All example data is made up.

## Change or add something

- **Name, credit and profile links:** edit `site.json`. An icon shows only when it has an address.
- **A new project:** put its page in `apps/new-project/index.html` and add an entry to `projects.json`. Then run `python3 build.py`, which writes `index.html`. It stops and says why if a page is missing, a name is used twice, or two tools would save under the same name in the browser.
- **Put it online:** the files in this folder are the finished site. On GitHub that is **Settings**, **Pages**, branch `main`, folder `/ (root)`.

## Tests and limits

`tests/dashboard.test.js` opens every box in a simulated page. It checks that the right project appears and shows the same words as on its own, that entries survive going back and forth, and that a project which can't open is offered on its own.

```
cd tests
npm install jsdom esbuild
node dashboard.test.js
```

Each project also has its own tests, described in its README. The dashboard hasn't been checked in every browser or with a screen reader.

## Licenses and credits

- Projects with a `LICENSE` file in their folder are under the MIT license. The dashboard itself and the two projects without that file, Capability Check and Capacity Loading Planner, have no license yet.
- Downtime Log and Project Controls Tracker include [Chart.js](https://www.chartjs.org) (MIT license, notice in each `vendor` folder). Inventory Policy Lab, Line Balance Lab and Queue Staffing Lab load it from a public address.
- The profile icons come from [Simple Icons](https://simpleicons.org) (CC0). The logos belong to their companies.
