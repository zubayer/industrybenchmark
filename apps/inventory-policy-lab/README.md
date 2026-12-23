# Inventory Policy Lab

A browser tool that answers three questions about a stocked item: how much to order, when to reorder, and how much safety stock to hold. It then tests the answer in a simulated year.

## In plain words

Anyone who keeps things on a shelf, from a hospital pharmacy to a spare parts store, can get it wrong in two ways. Too much stock ties up money and space. Too little leaves the shelf empty when somebody needs it.

**Think of milk at home.** Every trip to the store costs time, so you don't buy one glass at a time. The fridge is small, so you don't buy forty cartons either. You go while there is enough left to last until you're back, and you keep a spare carton in case guests come.

| At home | In the tool |
|---|---|
| Cartons per trip | Order size (EOQ) |
| The level that sends you to the store | Reorder point |
| The spare carton | Safety stock |

One difference: milk goes off. The tool assumes that the item keeps.

## What it does

- **Order size and safety stock:** economic order quantity (EOQ), reorder point, safety stock, a cost curve, and what each service level from 90% to 99.9% costs.
- **Simulation:** 365 days of random demand and lead times. It compares a fixed order size policy (s, Q) with a fixed review day policy (R, S) on the same demand, then repeats the year 200 times.
- **ABC analysis:** paste or upload a list of items to see which few hold most of the value.

Plain HTML, CSS and JavaScript. There is no build step, account or server, and your data stays in your browser.

## Run it

The page uses JavaScript modules, so it needs a small web server rather than a double click on the file:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## How to use it

A sample item is filled in, so every step works before you type anything.

1. On **Order size**, type your own numbers under **Item**. **Use sample values** brings the sample back.
2. Read the answer line. For the sample it says: "Order 407 units each time stock on hand plus on order falls to 238."
3. Under **What each service level costs**, compare the safety stock and yearly cost of each level, then set **Target cycle service level**.
4. Open **Simulation** to see two ordering policies face the same year, and then 200 years. Another **Random seed** gives another year.
5. Open **ABC analysis**, then paste your list, choose a CSV file or press **Use sample items**. In the sample, 7 of 20 items hold 85% of the value.
6. Take it with you: **Copy link** keeps the inputs in a web address, and **Download CSV** saves a table.

## Formulas

| Result | Formula |
|---|---|
| Economic order quantity | `EOQ = sqrt(2 × D × S / H)` |
| Yearly cost at quantity Q | `(D / Q) × S + (Q / 2) × H` |
| Standard deviation of demand during lead time | `σLT = sqrt(L × σd² + d² × σL²)` |
| Safety stock | `SS = z × σLT` |
| Reorder point | `s = d × L + SS` |
| Order-up-to level (periodic review) | `S = d × (R + L) + z × sqrt((R + L) × σd² + d² × σL²)` |

`D` yearly demand, `S` cost per order (in the first two rows), `H` yearly holding cost per unit (unit cost × holding rate), `d` average daily demand, `σd` its standard deviation, `L` average lead time in days, `σL` its standard deviation, `R` days between reviews, `z` the standard normal value for the service level.

## Worked example

These are the sample values in the tool: 20 units a day (standard deviation 6), lead time 9 days (standard deviation 1.5), $45 per order, $18 per unit, 22% holding rate, 95% service level.

1. Yearly demand is 20 × 365 = 7,300 units. Holding one unit for a year costs 18 × 0.22 = $3.96.
2. EOQ = sqrt(2 × 7,300 × 45 / 3.96) = **407 units**, about 18 orders a year. Ordering and holding cost $806 each, **$1,613** together.
3. σLT = sqrt(9 × 6² + 20² × 1.5²) = sqrt(324 + 900) = 34.99 units.
4. Safety stock = 1.645 × 34.99 = **58 units**, which costs $228 a year to hold.
5. Reorder point = 20 × 9 + 58 = **238 units**.

Going from 95% to 99% service raises safety stock from 58 to 81 units and adds about $94 a year.

Over 200 simulated years, 94.3% of order cycles had no stockout (target 95%), 99.8% of units were met from the shelf, and yearly cost averaged $1,849, close to the $1,613 + $228 = $1,841 the formulas predict.

## Two measures of service

**Cycle service level** is the share of order cycles with no stockout. It is what `z` targets. **Fill rate** is the share of units met from the shelf. Most stockouts are only a few units short, so the fill rate is usually much higher. The tool reports both.

## What the simulation assumes

- Daily demand is normal, cut off at zero, and spread evenly through the day.
- (s, Q) orders at the moment stock on hand plus on order reaches `s`. A simulation that checks only at closing time orders late, so it runs out more often than the formula says it should.
- Demand that finds an empty shelf is lost, not back-ordered. Lost sales are counted but not priced.
- A run-in period before day 1 fills the pipeline and is left out of the results.
- When demand swings widely (standard deviation above half the average), the normal distribution fits poorly and real service falls short of the target. The tool says so when this applies.

## ABC classes

Items are ranked by yearly value. Each item gets the class in which its slice of the running total starts: A up to 80%, B up to 95%, C after that. The item that crosses the 80% line is therefore still an A. You can change both limits.

The list needs three columns: `item,annual_units,unit_cost`. Rows that can't be read are listed with their line number.

## Tests

```bash
node --test
```

This needs Node.js 20 or newer and no packages. The tests cover textbook cases, hand-worked simulation days, stock balance for every simulated day, and bad input.

## Credits and license

Charts use [Chart.js](https://github.com/chartjs/Chart.js) 4.6.3 (MIT), loaded from jsDelivr at a fixed version with an integrity hash. The inverse normal function follows Peter Acklam's approximation, and the random numbers use mulberry32 with the Box-Muller method.

Released under the [MIT License](LICENSE). All sample items are made up.
