# Capital Request Builder

A browser tool that answers one question about an equipment purchase, **does it pay off?**, and turns the answer into a one-page capital request.

## In plain words

An engineer finds a machine that would save hours of hand work. The manager's first question is "is it worth the money?". A good answer needs more than the price: how much it saves each year, for how long, and what else the money could do.

**Think of buying a coffee machine to stop paying for coffee at a café.**

| At home | In the tool |
|---|---|
| The price of the machine | First cost |
| Café money saved, less the beans | Net savings a year |
| When the savings have covered the price | Payback |
| The interest you want your money to earn anyway | MARR (minimum attractive rate of return) |
| How much better off you are than with that interest, in today's money | NPV |
| The interest rate that would do exactly as well as the machine | IRR |

One difference: a savings account pays what it promises. Savings from a machine are an estimate, so the tool also shows what happens when they come in lower.

## What it does

- **Costs and savings:** price, installation and training against labor hours, scrap and downtime, less added maintenance.
- **Results:** NPV (net present value, also called present worth), IRR (internal rate of return), simple and discounted payback, and the cash flow by year.
- **What if the savings are off?** NPV with savings 20% and 10% lower and 10% higher, and how far they can fall before NPV reaches zero.
- **After tax, if wanted,** with MACRS depreciation (modified accelerated cost recovery system).
- **A one-page request** with purpose, options, numbers and recommendation, ready to print or save as PDF.

![The printed request for the made-up example: a case sealer for $85,000 that earns more than the 12% MARR, with an NPV of $19,660, an IRR of 18.76% and a simple payback of 3.84 years](docs/request.png)

Plain HTML, CSS and JavaScript. No libraries, build step, account or server.

## Run it

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. It starts with a made-up request to try. **Start my own request** switches to an empty one.

## How to use it

1. Look at the example under **2. Result**, then press **Start my own request**.
2. Under **1. Numbers**, enter the price, installation, training and other costs. Then add the life in years, the MARR (ask finance for it) and the salvage value.
3. Enter what it saves each year in labor, scrap and downtime. Leave a line blank if it doesn't apply. The tax part is optional.
4. Press **See the result**. The line at the top says whether the purchase earns more than the MARR.
5. Read **What if the savings are off?** before you trust it. It names the drop in savings at which NPV reaches zero.
6. Press **Write the request**, fill in the purpose, options, basis and recommendation, and press **Print or save as PDF**.

**Save to a file** under Numbers keeps a copy to open again later.

## Worked examples

**By hand:** $10,000 today saves $3,000 a year for 5 years. The MARR (minimum attractive rate of return) is 10%.

| Result | Working | |
|---|---|---|
| NPV | 3,000 × 3.79079 − 10,000 | **$1,372.36** |
| IRR | the rate at which NPV is zero | 15.24% |
| Simple payback | 10,000 ÷ 3,000 | 3.33 years |
| Discounted payback | 4 years, then 490.40 ÷ 1,862.76 of year 5 | 4.26 years |

To see the same in the tool, enter a price of 10,000, a life of 5, a MARR of 10, and 100 labor hours at $30.

**The example in the tool:** a $68,000 case sealer, with $17,000 for installation, training and freight.

| Savings a year | Working | |
|---|---|---|
| Labor | 620 hours × $32 | $19,840 |
| Scrap | 1,500 cases × $2.40 | $3,600 |
| Downtime | 18 hours × $150 | $2,700 |
| Added maintenance | | −$4,000 |
| **Net savings** | | **$22,140** |

Over 7 years, with $8,000 salvage and a 12% MARR, NPV is $19,660. With savings 20% lower it is −$4,199, so the request hangs on the labor estimate. After 25% tax with 7-year MACRS depreciation, it is $8,143 at the same MARR.

## Method

| Result | How |
|---|---|
| First cost | price + installation + training + other, all paid today (year 0) |
| Net savings a year | labor + scrap + downtime − added maintenance, the same every year |
| NPV | every cash flow ÷ (1 + MARR)^year, added up |
| IRR | every rate at which NPV is zero, found by bisection between the turning points of the curve |
| Payback | when the running total reaches zero and stays there, without interest or at the MARR |
| Break-even | the change in savings at which NPV is zero. Maintenance and costs stay as entered |

### Choices worth knowing

- **Timing.** NPV and IRR use the course convention that each year's cash flow comes at the end of the year. Both paybacks assume that savings arrive evenly through the year. Counting whole years only, the discounted payback above would be 5 years.
- **More than one IRR.** A high removal cost at the end makes the cash flow change sign twice. If several rates from 0% up make NPV zero, the tool lists them and says to go by NPV. If none does, it says that too. When it shows a single IRR, "IRR above the MARR" and "NPV above zero" always agree.
- **A negative IRR** means that less comes back than was spent.
- **Salvage value** doesn't count toward payback until the last year. A result that needs it says so.
- **Labor savings** are real only if the hours stop being paid or go to other paid work. The form says so, because this is the first thing a reviewer asks.

### Tax

Leave the tax rate blank for a result before tax. The request always states which one it is.

- Price, installation and other costs are depreciated, and training is deducted in year 1.
- MACRS rates are from Table A-1 (half-year convention) in [IRS Publication 946 for 2025](https://www.irs.gov/publications/p946). As it says, the year of a sale gets half of the full year's depreciation.
- "All in year 1" is the 100% special depreciation allowance, for property that qualifies and was acquired after January 19, 2025. Whether equipment qualifies is a question for a tax department.
- All tax counts at the end of its year, so the first deduction comes one year after the purchase. Some courses put a full first-year deduction at year 0, which gives a slightly higher NPV.
- A loss is assumed to save tax on the company's other profits. State tax, the section 179 deduction and the mid-quarter convention are left out.

## Validation

All of this is part of the tests.

- **Published textbook examples.** From the slides for White, Case and Pratt, *Principles of Engineering Economic Analysis* ([chapter 5](https://faculty.ksu.edu.sa/sites/default/files/Ch05.pdf), [chapter 8](https://faculty.ksu.edu.sa/sites/default/files/Ch08.pdf)): a $500,000 machine with a present worth of $87,650, an IRR of 13.80% and a payback of 5.41 years, five more projects, and a cash flow with three rates of return (20%, 40% and 50%). Their discounted payback comes from a logarithm formula and can differ by up to 0.01 year: 8.16 there, 8.17 here.
- **A second textbook.** From Schmid and Vanderby, [*Engineering Economics*](https://openpress.usask.ca/engecon/?p=415): an IRR of 25% and a payback of 4.4 years.
- **Published tax examples.** Depreciation amounts from Publication 946, and two examples from [a paper on teaching engineering economy](https://peer.asee.org/33428.pdf) (Eschenbach, Lavelle and Lewis, 2019).
- **300 random projects worked out a second way,** 228 of them after tax. `tests/reference/make_reference.py` is a separate Python version with exact fractions, a book-value ledger for tax and a different method for IRR. All results agree.
- **300 more cash flows** with many changes of sign, some built to have two to four known rates. The tool finds the same rates.

## Where the entries are kept

Entries stay in the browser on that device. The page has no server, and its security policy lets it load only its own files.

- Clearing the browser's data deletes them, and [Safari can delete them](https://webkit.org/?p=10218) after seven days of use in which the page isn't opened.
- **Save to a file** under Numbers keeps a copy, and **Open a saved file** brings it back on any device.
- Changes to the example are never saved.

## Limits

- One purchase at a time. Alternatives are described in words. To compare two machines, work out the extra cost and extra savings of the dearer one.
- The same savings every year, for 1 to 40 years, in US dollars, without inflation or loans.
- The word fields have length limits so that the request fits one Letter page.
- A planning tool, not tax or accounting advice.

## Tests

```bash
node --test
```

This needs Node.js 20 or newer and no packages.

## License

Released under the [MIT License](LICENSE). All example data is made up.
