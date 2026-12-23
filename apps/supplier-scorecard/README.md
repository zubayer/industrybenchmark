# Supplier Scorecard

A browser tool that scores suppliers on what matters to you, and shows which one costs the least in total.

![The score of the made-up example: Supplier S2 scores 96.7 of 100, S1 76.8 and S3 66.4, with the points behind each score, the weights, and whether first place would change](docs/overview.png)

## What it does, in plain words

A company that needs a part often gets offers from several suppliers. One is cheap but late. One is always on time but expensive. Someone has to choose, and to explain the choice. This tool gives two answers, side by side.

**1. A score out of 100.** You say how much on-time delivery, quality, price and lead time matter to you. These are your **weights**, and they add up to 100. The tool compares each supplier with the best one on the list, and adds up the points.

**2. The total landed cost.** This is what the order costs once it is at your door and the bad parts are dealt with: price, freight, other costs you type in, and the cost of the defects you can expect.

The two can name different suppliers. The tool then says what the better score costs you, and what you get for it.

**An everyday comparison: choosing an apartment.** You care about rent, the trip to work, and how quiet it is.

| The apartment | The tool |
|---|---|
| "The trip to work matters most to me" | Weights |
| 20 minutes beats 40 minutes | Points, compared with the best on the list |
| Low rent, but parking and heating cost extra | A low unit price, but freight and defects cost extra |
| Your friend cares more about quiet and picks another one | Other weights, another winner |
| The best one is taken off the market | One supplier fewer can change the scores of the others |

## A worked example

Weights: on-time delivery 40, quality 40, price 20. The order is 1,000 units, and one bad part costs $20 to deal with.

| Supplier | On time | Defects | Unit price | Freight per unit |
|---|---|---|---|---|
| S1 | 95% | 1% | $10 | $0.20 |
| S2 | 90% | 0.5% | $9 | $1.60 |
| S3 | 98% | 2% | $11 | $0 |

**The score.** The best on-time percent is 98, the lowest defect rate is 0.5%, and the lowest price is $9.

| Supplier | On time | Quality | Price | Score |
|---|---|---|---|---|
| S2 | 40 × 90 ÷ 98 = 36.7 | 40 × 0.5 ÷ 0.5 = 40 | 20 × 9 ÷ 9 = 20 | **96.7** |
| S1 | 40 × 95 ÷ 98 = 38.8 | 40 × 0.5 ÷ 1 = 20 | 20 × 9 ÷ 10 = 18 | **76.8** |
| S3 | 40 × 98 ÷ 98 = 40 | 40 × 0.5 ÷ 2 = 10 | 20 × 9 ÷ 11 = 16.4 | **66.4** |

**The landed cost.** For S1: ($10 + $0.20) × 1,000 = $10,200. It makes 1% × 1,000 = 10 bad parts, and 10 × $20 = $200. Together **$10,400**. In the same way S2 comes to **$10,700** and S3 to **$11,400**.

So S2 has the best score *and* the lowest unit price, but S1 costs $300 less in total, because S2's freight is high. If a bad part cost you more than $80 in place of $20, S2 would be the cheaper one too.

## How to use it

The tool opens with this example, so you can try every step before you type anything of your own.

1. **Read the Score tab.** The first sentence names the best score. Under each supplier you see where its points come from.
2. **Tap Put back** under the ranking. Supplier S4, which has no defects at all, joins the list and takes first place. The yellow note says why that needs care. Tap **Undo** to take it back.
3. **Change a weight** and tap **Use these weights**. If they don't add up to 100, the tool says how much is missing.
4. **Read "Would first place change?"** It tries other choices for you. If first place changes easily, the score is a weak argument.
5. **Tap Cost.** Change the quantity or the cost of one defect, and tap **Use this order**. The last box compares the best score with the lowest cost.
6. **Tap Start my own** in the yellow box, type a name and tap **Save the name**.
7. **Tap Suppliers, then Add a supplier.** Type a name, a price and the freight. Add on-time delivery, defects and lead time if you know them. Then set your weights and your order.
8. **Tap Save as CSV** under Suppliers. That file is your backup. **Read a CSV** brings everything back, with your weights and the order.

**On-time results you already have.** Save the lines as CSV in Delivery and Material Tracker, and tap **Read on-time results** under Suppliers. It fills in the on-time percent of suppliers with the same name.

## Four things to know before you trust a score

**Best means best on this list.** Every score is a comparison with the best supplier here. Add or remove one, and the others' scores move. Sometimes their order does too. In a [published example](https://www.monckton.com/wp-content/uploads/2015/02/Random-Effects-of-Scoring-Price-in-a-Tender-Evaluation.pdf), bidder B beats A by 83.4 to 83. Then a cheap fourth bidder joins, and A beats B by 75.5 to 74.9, though neither changed its bid. The tool takes each supplier off in turn and tells you when that happens.

**Quality is strict.** Half the defects gives twice the points, so 0.5% against 1% halves the score, though 99.5% and 99% of the parts are good. The tool also tries the comparison by good parts, and says if someone else would then be first.

**No defects needs a floor.** Nothing can be divided by 0. So a rate below 0.1%, also 0, counts as 0.1%. You can change that number, and it can decide who wins: in the example S4 is first with 0.1%, S2 with 0.5% and S1 with 1%. A supplier with no defects in ten parts hasn't shown much yet.

**Percent or parts per million (ppm)?** 1% is 10,000 ppm, so a mix-up is a factor of 10,000. You choose the unit next to the number, and the form repeats it both ways: "0.5% = 5,000 ppm, or 1 bad part in 200".

## The rules it follows

| Question | Rule |
|---|---|
| On-time points | Weight × percent ÷ best percent |
| Quality points | Weight × lowest defect rate ÷ defect rate |
| Price points | Weight × lowest unit price ÷ unit price. Freight isn't in it. |
| Lead time points | Weight × shortest lead time ÷ lead time |
| Something is missing | The supplier isn't ranked, and doesn't count as the best of anything, until you add it or set that weight to 0. |
| Equal scores | They share a place. |
| Total landed cost | (Unit price + freight + other cost) × quantity + defect rate × quantity × cost of one defect |
| Other cost | Duty, tariffs, insurance and customs fees per unit. The tool doesn't know them. Blank counts as 0, and the page says so. |
| Not in the landed cost | Money tied up in stock, storage, exchange rates, price changes, payment terms, the cost of late deliveries |

Defects count in both answers, as points and as dollars. So don't add the two together.

## The CSV file

| Column | Holds |
|---|---|
| `supplier`, `unit_price`, `freight_per_unit` | Always needed |
| `on_time_percent`, `lead_time_days`, `other_cost_per_unit`, `notes` | Optional. Type 95 for 95%, not 0.95. |
| `defects`, `defect_unit` | A number, and `percent` or `ppm`. A rate without a unit is refused. |
| `in_comparison` | yes or no |
| `weight_on_time`, `weight_quality`, `weight_price`, `weight_lead_time`, `smallest_defect_percent`, `order_quantity`, `cost_per_defect` | Your weights and the order, the same in every row |
| `defect_percent`, `score`, `rank`, `landed_cost_per_unit`, `total_landed_cost` | Worked out when the file was saved, and skipped when it is read back |

Text that begins with `=`, `+`, `-` or `@` gets an apostrophe in front, so that a spreadsheet can't run it as a formula. Reading the file takes the apostrophe off again.

## Run it

Plain HTML, CSS and JavaScript. No libraries, build step, account or server.

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## How it was checked

All of this is part of the tests.

- **Published examples.** The price points match the four examples in the [UK government's scoring guide](https://gov.uk/guidance/how-to-score-digital-outcomes-and-specialists-suppliers). The totals of the published example above come out the same, before and after the fourth bidder. Its quality marks are out of 40, so the test adds a stand-in bidder with full marks. Without the stand-in the totals differ, and the first two still swap. A [published landed cost](https://www.17track.net/en/blog/landed-cost-explained-formula-shipping-duties-and-a-worked-example) of $1,529.10 for 100 units comes out the same.
- **200 random comparisons worked out a second way.** `tests/reference/make_reference.py` is a separate Python version with exact fractions that shares no code with the tool.
- **How far a weight can move:** the tests step just inside and just outside every limit, and check that first place holds and changes.
- **Awkward entries:** no defects, everyone equal, nobody on time, missing values, wrong units, weights that don't add up.

```bash
node --test
```

This needs Node.js 20 or newer and no packages.

## Where the entries are kept

Entries stay in the browser on that device. Files you choose are read on the device too. The page sends nothing: its security policy lets it load only its own files. Clearing the browser's data deletes the entries, and [Safari can delete them](https://webkit.org/?p=10218) after seven days of use in which the page isn't opened.

## Limits

- One comparison at a time, up to 200 suppliers, on one device.
- One price for each supplier, without quantity discounts, and one currency.
- A score is as good as its numbers. An on-time percent from three deliveries says little.

## License

Released under the [MIT License](LICENSE). All example data is made up.
