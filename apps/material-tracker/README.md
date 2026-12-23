# Delivery and Material Tracker

A browser tool that shows which ordered items are late, which are due next, and which suppliers keep their promises.

![The overview of the made-up example: 2 lines are overdue, 56% on time, 2.6 days late on average, the overdue lines, what is due in the next 7 days, and the on-time share of each supplier](docs/overview.png)

## What it does, in plain words

When a company buys something, it sends the supplier a **purchase order (PO)**. A PO says what is wanted, how many, and by when. One PO can hold several items, and each item is one **line**. PO 4501, line 2 is written here as 4501-2.

The supplier promises a date for each line. A project needs those dates to hold: electricians can't connect a switchboard that is still on a truck. So someone writes down every promise, checks each day what has arrived, and calls the suppliers whose items are late. That job is called **expediting**, and this tool does its bookkeeping.

**An everyday comparison: hosting a potluck dinner.** Each guest promises a dish by 6 PM. You keep a list on the fridge.

| The potluck | The tool |
|---|---|
| A guest | A supplier |
| "I'll bring salad by 6" | A line with a promised date |
| 6:20, and no salad | Overdue |
| Half the rolls came, the rest are in the oven | Partial: still open |
| "Are you on your way?" | The text under **Ask suppliers** |
| Who came on time last year | On-time percent by supplier |

You wouldn't call a guest reliable because the dishes they *did* bring were on time, while two never came. The tool doesn't either.

## A worked example

Four lines have arrived:

| Line | Promised | Arrived | Days late | On time? |
|---|---|---|---|---|
| 1 | May 4 | May 4 | 0 | yes |
| 2 | May 6 | May 5 | 0 (a day early) | yes |
| 3 | May 8 | May 8 | 0 | yes |
| 4 | May 11 | May 13 | 2 | no |

- **On time** = 3 ÷ 4 = **75%**
- **Average days late** = (0 + 0 + 0 + 2) ÷ 4 = **0.5 days**
- **Average of the late lines alone** = 2 ÷ 1 = **2 days**

Now add a fifth line, promised on May 18. Today is May 20 and it isn't here, so it is 2 days late so far.

- **On time** = 3 ÷ 5 = **60%**. Counting only what arrived would still say 75% and hide the problem.
- **Average days late** = (0 + 0 + 0 + 2 + 2) ÷ 5 = **0.8 days**

## How to use it

The tool opens with a made-up server room job, so you can try every step before you type anything of your own.

1. **Read the Overview.** The first sentence says how many lines are overdue and how many are due in the next 7 days. Below it are four numbers, two short lists, and a bar for each supplier.
2. **Tap Lines, then Received today** next to an item. Its status changes to Received with today's date. A message with **Undo** appears at the top.
3. **Tap Edit** on a line to change anything. Choose the status **Partial** and a box appears for how many are here so far.
4. **Tap Ask suppliers** and choose a supplier. You see a text with that supplier's late and coming lines. Tap **Copy the text** and paste it into an email.
5. **Tap Start my own** in the yellow box. Type a name for your job and tap **Save the name**.
6. **Tap Lines, then Add a line.** Type the PO number, item, supplier and quantity, and the date the supplier promised. Tap **Save**. The line appears in the list.
7. **Each day,** open the Overview, mark what came, and ask about what didn't.
8. **Tap Save as CSV** under Lines from time to time. That file is your backup, and it opens in Excel or Google Sheets. **Read a CSV** brings it back.

To enter many lines at once, save the example as CSV, replace its rows in a spreadsheet, and read the file back.

## The rules it follows

| Question | Rule |
|---|---|
| When is a line late? | From the day after the promised date. Due today is not late yet. |
| Which lines count toward on-time percent? | Lines that arrived, plus lines that are overdue. A line that isn't due yet doesn't count. |
| What about early? | Early is on time, with 0 days late. It doesn't make up for another late line. |
| What is Partial? | Some of it is here. The line stays open, and can become overdue, until the rest arrives. The arrival date is the day the *last* of it came. |
| What is "due in the next 7 days"? | Today and the six days after it. A calendar week would show almost nothing on a Friday. |
| What if there is no promised date? | The line can't be late or on time, so it isn't counted. It is listed under Ask suppliers instead. |
| What if the supplier moves the date? | Keep the first promise, and put the new date in the notes. Otherwise the delay disappears from the results. |
| Which days? | Calendar days, on the device's own calendar. |
| What is owner-furnished equipment? | Equipment that the building's owner buys, often for the contractor to install. It gets its own filter and count. |

Companies differ on these points, so check the definition before you compare percentages. Some count early arrivals as misses, some allow a day or two of grace, and some wait for the promised date to pass before an early line counts.

## The CSV file

| Column | Holds |
|---|---|
| `po_number`, `line` | Together they name one line. Leave `line` blank for a new one. |
| `item`, `supplier`, `quantity` | Always needed |
| `quantity_received` | How many are here |
| `order_date`, `promised_date`, `actual_date` | Like 2026-05-20 or 5/20/2026 (month first) |
| `status` | Ordered, Shipped, Partial or Received |
| `owner_furnished` | yes or no |
| `notes` | Anything |
| `days_late`, `on_time` | Worked out on the day the file was saved, and skipped when it is read back. `on_time` is blank for lines that don't count yet. |

On-time percent for a supplier = its `yes` rows ÷ its rows where `on_time` isn't blank.

Two things to know about spreadsheets: Excel drops the zeros at the start of a PO number like 00451, and text that begins with `=`, `+`, `-` or `@` gets an apostrophe in front, so that it can't run as a formula. Reading the file takes the apostrophe off again.

## Run it

Plain HTML, CSS and JavaScript. No libraries, build step, account or server.

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## How it was checked

All of this is part of the tests.

- **Three published examples.** A [supplier delivery measure](https://www.m365.fm/community/library/mirko-p-supplier-on-time-delivery-and-otif-in-dax-with-explicit-due-/) gives 4 of 7 on time, or 3 of 7 when a short delivery counts as a miss. The [TL 9000 telecom quality standard](https://www.tl9000.org/handbooks/documents/meas-ex-5-4.pdf) gives 6 of 9. An [article on promised weeks](https://www.17track.net/en/blog/how-to-calculate-on-time-delivery-by-promised-week) gives 62.5%.
- **Where this tool differs from them.** TL 9000's example has a tenth line that came early without the customer's consent, and counts it as a miss (6 of 10). Here early is on time (7 of 10). The supplier measure leaves out a line that came before its promised date had passed. Here it counts at once.
- **200 random jobs worked out a second way.** `tests/reference/make_reference.py` is a separate Python version that shares no code with the tool.
- **Dates:** due today against tomorrow, a leap day, a clock change, a new year, and the local day in three time zones.
- **CSV:** every field comes back unchanged, with quotes, line breaks and text that looks like a formula.

```bash
node --test
```

This needs Node.js 20 or newer and no packages.

## Where the entries are kept

Entries stay in the browser on that device. The page sends nothing: its security policy lets it load only its own files. Clearing the browser's data deletes the entries, and [Safari can delete them](https://webkit.org/?p=10218) after seven days of use in which the page isn't opened.

## Limits

- One person on one device. There is no sharing, sign-in or change history.
- Up to 2,000 lines, with one arrival date each. Separate truckloads of one line aren't kept apart.
- Weekends and holidays count as days.

## License

Released under the [MIT License](LICENSE). All example data is made up.
