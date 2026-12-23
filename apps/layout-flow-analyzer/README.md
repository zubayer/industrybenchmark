# Layout Flow Analyzer

A browser tool that shows how far material travels in a facility layout, and which departments to swap to cut it. Enter the departments, a from-to chart of trips between them, and where each one stands.

## In plain words

Moving a part from one department to another costs time and money, and adds nothing to the part. Many plants grew one machine at a time, so departments that trade parts all day can end up at opposite ends of the building.

**Think of your kitchen.** You go from the fridge to the sink twenty times a day, so they belong close together. The roasting pan comes out twice a year, so it can live in the far cupboard.

| In the kitchen | In the tool |
|---|---|
| How often you walk between two spots | Trips |
| How far apart they are | Distance |
| All your walking in a day | The score |
| Two things trade places | A swap |

Trading two things at a time can also leave you stuck: no single trade helps, though moving three things at once would. With up to 8 departments, the tool therefore checks every arrangement too.

One difference: a sink has pipes. The tool doesn't know what is hard to move, so that check is yours.

## What it does


- **The flow × distance score of two layouts,** side by side, with the difference and an optional handling cost per year.
- **Swap suggestions:** pairwise exchange, step by step, with what each swap saves. One tap puts the result in Layout B.
- **An honest limit:** swapping can miss the best layout. With up to 8 departments the tool checks every arrangement and says whether a better one exists.
- **A drawing of each layout,** with thicker lines for more trips, and the distance matrix behind the score.

![The metal shop example: Layout B needs 27.4% less travel than Layout A, two swaps cut it further, and the tool says a better arrangement still exists](docs/screenshot.png)

Plain HTML, CSS and JavaScript with no libraries, build step, account or server. The plan is saved in your browser only.

## Run it

The page uses JavaScript modules, so it needs a small web server rather than a double click on the file:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. Tables can be typed, pasted from a spreadsheet, or opened as CSV files like [`data/sample-from-to.csv`](data/sample-from-to.csv) and [`data/sample-positions.csv`](data/sample-positions.csv).

## How to use it

It opens with a metal shop of 8 departments.

1. Open **Trips** and fill in how many trips a day go from the department on the left to the one on top. A blank cell means none. You can also paste a table and press **Use pasted table**.
2. Open **Layout A** and enter the center point of each department, as x and y. Do the same in **Layout B** for the plan you want to compare.
3. Open **Compare**. For the metal shop it says: "Layout B needs 27.4% less travel than Layout A."
4. Under **Swaps that cut travel**, choose which layout to start from. Each row shows one swap and what it saves. From Layout A, 4 swaps bring 22,960 ft a day down to 12,240 ft.
5. Press the button that puts the swaps in Layout B, and look at the new drawing. **Undo** takes it back.
6. Under **Measuring**, choose the distance type and the unit, and add a trip cost per foot or meter to see dollars a year.

## Worked example

Three departments in a row, 10 apart. This is the "3-department example" in the tool.

| Pair | Trips a day | Distance | Travel |
|---|---|---|---|
| A to B | 10 | 10 | 100 |
| A to C | 5 | 20 | 100 |
| B to C | 2 | 10 | 20 |
| **Score** | | | **220** |

There are three possible swaps:

| Swap | New score |
|---|---|
| **A and B** | 10 × 10 + 5 × 10 + 2 × 20 = **190** |
| A and C | 10 × 10 + 5 × 20 + 2 × 10 = 220 |
| B and C | 10 × 20 + 5 × 10 + 2 × 10 = 270 |

Swapping A and B saves the most, and no swap after that saves anything. All 6 arrangements were checked, and 190 is the lowest.

## Method

| Result | Formula |
|---|---|
| Score | Σ trips × distance, over every pair of departments and both directions |
| Rectilinear distance | \|x₁ − x₂\| + \|y₁ − y₂\| |
| Straight-line distance | √((x₁ − x₂)² + (y₁ − y₂)²) |
| Handling cost per year | score × cost of moving one trip one foot or meter × working days |

**Swap search:** score every exchange of two departments, make the one that saves the most, and repeat until none saves anything. Ties go to the pair listed first.

## Validation

All of this is part of the tests.

- **A published swap search.** Andrew Kusiak's [pairwise exchange example](https://user.engineering.uiowa.edu/~ie166/Private/Lecture/Ch12.pdf) (University of Iowa): the same swaps and scores, 510, 410 and 370. The cost changes of all 18 trial swaps match except one, where the slide shows 40 and working it by hand gives 80.
- **A published best layout.** The 12-department Nugent problem "nug12" from [QAPLIB](https://coral.ise.lehigh.edu/data-sets/qaplib/qaplib-problem-instances-and-solutions): its best arrangement scores 578 here too. Swapping from the plain 1 to 12 order stops at 630.
- **600 random layouts worked out a second way.** `tests/reference/make_reference.py` is a separate Python version that also scores every arrangement. All scores, swaps and best layouts agree.

### How often does swapping find the best layout?

100 random layouts and from-to charts of each size, with a random start:

| Departments | Swapping reached the best |
|---|---|
| 4 | 100 of 100 |
| 5 | 49 of 100 |
| 6 | 46 of 100 |
| 7 | 21 of 100 |
| 8 | 18 of 100 |
| 9 | 5 of 100 |

When it missed, it ended 6.4% above the best on average, and 58.5% above in the worst case. So a swap search is a good first step, not a final answer, and starting from a second layout is worth a try.

## Limits

- Distances are between center points. Real aisles, turns, floors and congestion are not included.
- A swap treats departments as the same size and free to move. Check floor space, docks and utilities first.
- Trips count the same whatever they carry. Use loads or weighted trips in the chart if that matters.
- Up to 30 departments. Every arrangement is checked only up to 8.

## Tests

```bash
node --test
```

This needs Node.js 20 or newer and no packages. Only rebuilding `reference.json` needs Python with NumPy.

## Credits and license

Test data: Nugent, Vollmann and Ruml's problem from QAPLIB (Burkard, Karisch and Rendl), read from [Netlib](https://netlib.org/toms-2014-06-10/754), and the lecture example above.

Released under the [MIT License](LICENSE). The examples in the tool are made up.
