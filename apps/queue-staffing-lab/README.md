# Queue Staffing Lab

A browser tool that answers "how many servers do we need?" for any line: bank tellers, help desk agents, dock doors, repair crews. Enter how fast customers arrive, how fast one server works and the wait you can accept.

## In plain words

With too few people at the counter, customers wait and leave. With too many, you pay people to stand around. The catch is that waiting doesn't grow in step with the work. In the built-in help desk, 7 agents take 60 calls an hour and callers wait 3.7 minutes on average. At 68 calls an hour, the same 7 agents are 97% busy and the wait is 27.5 minutes.

**Think of a highway.** Half full, the traffic flows. Nearly full, one tap on the brakes spreads backward, and it takes ages to clear. Servers need some free time for the same reason: that is when the line catches up after a rush.

| On the highway | In the tool |
|---|---|
| How full the road is | Utilization |
| Time lost in the jam | Average wait |
| One more lane | One more server |

One difference: drivers pick a lane. Here everyone stands in one shared line and goes to the next free server.

## What it does


- **The fewest servers that meet both targets:** a longest average wait, and a share of customers served within a time limit.
- **The queue as it is now:** wait, line length, how busy the servers are, and a warning when the line would never stop growing.
- **Every server count side by side,** as a table and a chart.
- **A check by simulation,** which plays out the same queue without using the formulas.

![Average wait falls from 3.7 minutes with 7 servers to 1.1 minutes with 8, below the 2 minute target](docs/chart.png)

Plain HTML, CSS and JavaScript with no build step, account or server. Your numbers stay in your browser. Only the chart library loads from outside, and the table has the same figures without it.

## Run it

The page uses JavaScript modules, so it needs a small web server rather than a double click on the file:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## How to use it

It opens with the help desk example.

1. Pick a case under **Start from an example**, or type your own: arrivals per hour, how many one server finishes per hour, and the servers you have now.
2. Set **Your targets**: the longest average wait, and the share of customers who should wait no longer than a limit.
3. Read the line at the top. For the help desk it says: "You need 8 servers."
4. Look down **Servers compared** to see what each extra server changes. A tick marks the counts that meet both targets.
5. Press **Run simulation** to test the formula. It should land inside the 95% range about 19 times in 20.
6. Try a change. If each agent finished 12 calls an hour instead of 10, the 7 you have would be enough.
7. **Copy table**, **Download CSV** and **Copy link to this scenario** save the result.

## Worked example

The built-in help desk (made-up numbers) gets λ = 60 calls an hour. One agent finishes μ = 10 an hour, 6 minutes each. The targets are an average wait of 2 minutes and 80% of callers waiting 2 minutes or less.

1. Load a = 60 / 10 = 6, so 6 agents would be busy 100% of the time and the line would never stop growing. At least 7 are needed.
2. With 7 agents, utilization is 60 / 70 = 85.7% and Erlang C gives a 61.4% chance of waiting.
3. Average wait = 0.614 / (70 − 60) hours = **3.68 minutes**, and only 56.0% wait 2 minutes or less. Both targets are missed.
4. With 8 agents the average wait falls to **1.07 minutes** and 81.7% wait 2 minutes or less. Both targets are met.

One more agent cuts the wait by 71%. Waits climb steeply as utilization nears 100%, which is why a team that looks fully used serves people badly.

## Formulas

This is the M/M/c queue: random arrivals, random service times, `c` identical servers and one shared line, first come first served.

| Result | Formula |
|---|---|
| Utilization | `ρ = λ / (cμ)` |
| Chance of waiting (Erlang C) | `B₀ = 1`, `Bₖ = aBₖ₋₁ / (k + aBₖ₋₁)` for k = 1 to c, then `P = B / (1 − ρ(1 − B))` |
| Average wait in line | `Wq = P / (cμ − λ)` |
| Average time in the system | `W = Wq + 1/μ` |
| Average number in line, in the system | `Lq = λWq`, `L = λW` (Little's law) |
| Share waiting at most `t` | `1 − P · e^(−(cμ − λ)t)` |

Building Erlang C one server at a time avoids the factorials in the textbook form, which overflow for large teams.

## Validation

**Formula against simulation,** first run of each built-in example. The simulation averages 20 separate runs of 10,000 customers.

| Example | Servers | Formula wait | Simulated wait | 95% range | Difference |
|---|---|---|---|---|---|
| Help desk | 7 | 3.68 min | 3.49 min | 3.17 to 3.82 min | −5.2% |
| Help desk | 8 | 1.07 min | 1.02 min | 0.94 to 1.11 min | −4.5% |
| Bank tellers | 4 | 2.04 min | 1.97 min | 1.85 to 2.1 min | −3.1% |
| Loading dock | 4 | 39.46 min | 37.86 min | 35.08 to 40.65 min | −4.1% |
| Machine repair crew | 5 | 5.24 min | 5.07 min | 4.64 to 5.49 min | −3.3% |

**Against other sources,** all part of the tests:

- **Published examples.** The County Hospital emergency room (Hillier and Lieberman, *Introduction to Operations Research*, chapter 17) with 1 and 2 doctors, and the [Call Centre Helper worked example](https://www.callcentrehelper.com/erlang-c-formula-example-121281.htm) with 11 to 14 agents: chance of waiting, share within 20 seconds and the answer of 14 agents.
- **150 random queues worked out a second way,** with 1 to 200 servers. `tests/reference/make_reference.py` uses the factorial formula in exact fractions and adds up every possible line length. All figures agree to 8 digits.
- **A second simulation** in Python, built differently and with another random number generator: 1,000,000 customers in each of 5 queues, average wait within 5% of the formula.
- **The 95% range itself.** Over 200 repeats it holds the formula's value about 95% of the time.

## Limits

- Arrivals and service times are random at steady average rates. Rush hours, breaks, appointments and customers who give up are not included. If rates change by the hour, work out each hour on its own.
- Very regular service times give shorter waits than this. More erratic ones give longer waits.
- A small group of machines served by a repair crew needs a different model, because broken machines cannot break again.
- Up to 200 servers. Above 99% busy the simulation is too short for a fair check, and the page says so.

## Tests

```bash
node --test
```

This needs Node.js 20 or newer and no packages.

## Credits and license

The chart uses [Chart.js](https://github.com/chartjs/Chart.js) 4.6.3 (MIT), loaded from jsDelivr at a fixed version with an integrity hash. Random numbers use the mulberry32 generator.

Released under the [MIT License](LICENSE). All built-in examples are made up.
