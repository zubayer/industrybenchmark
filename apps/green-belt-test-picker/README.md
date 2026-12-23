# Green Belt Test Picker

A phone-friendly quiz for one skill: reading a situation and picking the right Lean Six Sigma tool. It says at once why a tool fits and why the others don't.

![A question about failed units per day. The c chart was picked, the p chart fits better, and the reason and the control chart are shown below](docs/question.png)

## What it does, in plain words

Statistics software does the arithmetic. It doesn't tell you *which* test or chart to use. If you pick the wrong one, you still get a number, and the number can mislead you. That choice is also what interviewers like to ask about.

The quiz trains the choice. You read a short situation with a small table, pick one of four tools, and see:

- **why** the right tool fits,
- **why not** the one you picked, if it was another one,
- **a picture** of the data, how the analysis goes, and a sentence you could say in an interview.

There are 50 situations for 18 tools. All of them are made up.

**An everyday comparison: a doctor choosing an examination.** A good doctor doesn't start with the X-ray machine. The doctor asks a few questions first, and the answers point to the examination.

| At the doctor | In the quiz |
|---|---|
| "What is the problem?" | What do you want to know: a difference, a link, or whether a process is stable? |
| "Where does it hurt, and since when?" | What do you record: a measurement, pass or fail, or a number of defects? How many groups? |
| An X-ray is good for bones, not for a fever | A p chart is good for failed units, not for counted scratches |
| The wrong examination also gives a result, just not an answer | The wrong test also gives a number |

## A worked example

You check whether two gauges read the same. The same 10 shafts are measured once with each gauge.

| Shaft | Gauge A, mm | Gauge B, mm | B − A, µm |
|---|---|---|---|
| 1 | 20.012 | 20.015 | 3 |
| 2 | 20.005 | 20.006 | 1 |
| 3 | 19.998 | 20.002 | 4 |
| … | … | … | … |
| 10 | 20.010 | 20.012 | 2 |

**Ask the questions.** You compare groups. You record a measurement. You ask about the average. There are two groups. Are the same items in both? *Yes*, each shaft was measured with both gauges. That leads to the **paired t-test**.

**The right tool.** Work with the 10 differences. Their average is 2.4 µm and their standard deviation is 1.26 µm. So t = 2.4 ÷ (1.26 ÷ √10) = **6.00**, and p is below 0.001. Gauge B reads higher.

**The wrong tool, on the same numbers.** A 2-sample t-test forgets which readings belong together. The shafts differ from each other by about 8 µm, and that hides the 2.4 µm. It gives t = **0.65** and p = 0.52: "no difference shown". The arithmetic is right and the conclusion misses the point.

## How to use it

1. **Tap Start a round.** You get 10 situations. To practice one topic, choose it first.
2. **Read the situation and the question in bold.** Before you look at the options, say to yourself which tool you would use and why.
3. **Tap a tool.** The answer comes at once.
4. **Read the reason, then tap Next question.** For more, scroll down: the picture, the other tools, the calculation and the interview sentence.
5. **Tap Review missed ones** at the end. A missed question stays on that list until you get it right.
6. **Open Helper** when you have a question of your own. It asks up to five short questions and names the tool, or says that the quiz doesn't cover it.
7. **Open Tools** and write one or two sentences about a tool in your own words. If you can explain it simply, you know it.
8. **Open Progress** to see your topics and what you mix up. **Save as CSV** keeps a copy, and **Read a CSV** brings it to another device.

A quiz trains recognizing. To learn doing, take one situation a week and work it out in a spreadsheet or in statistics software.

## What it covers

| Topic | Tools |
|---|---|
| Comparing averages | 1-sample t-test, 2-sample t-test, paired t-test, one-way ANOVA (analysis of variance) |
| Percents and categories | 1-proportion test, 2-proportion test, chi-square test |
| Links and predictions | Correlation, regression |
| Control charts | I-MR (individuals and moving range), X-bar and R, p, c, u |
| Spread and capability | Capability study (Cp, Cpk), test for equal variances |
| Finding where to start | Pareto chart, fishbone diagram |

## How the answers were checked

- **Against published sources.** What the tool cards say follows the [NIST/SEMATECH e-Handbook of Statistical Methods](https://www.itl.nist.gov/div898/handbook/), and for Pareto charts and fishbone diagrams [ASQ](https://asq.org/quality-resources/quality-tools). Every card links to its page.
- **Against a published guide to choosing tests.** The helper's path was compared with 17 example questions in [Penn State's STAT 500, lesson 12](https://online.stat.psu.edu/stat500/Lesson12). It leads to the same method each time.
- **By solving the quiz without the key.** An AI reviewer that saw only the questions chose the same tool in all 50. A second one looked for mistakes in the explanations, and about 30 sentences were corrected. A few questions were reworded after that, without changing an answer.
- **Every number twice.** `tests/reference/make_reference.py` works out the results again from the tables and pictures, with formulas that first reproduce the handbook's own examples, and compares them with [SciPy](https://scipy.org).
- **No two right answers.** Some tools give the same answer, such as chi-square and the 2-proportion test on a 2 by 2 table. A test makes sure that they never stand side by side as options.

No statistics teacher or Black Belt has reviewed it yet. If something looks wrong, look it up in the source on the card.

```bash
node --test
```

This needs Node.js 20 or newer and no packages. The Python script is only needed after changing a situation.

## Run it

Plain HTML, CSS and JavaScript. No libraries, build step, account or server.

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. After the first visit it is meant to open without a connection too. After changing a file, run `npm run stamp`, so that devices fetch the new version.

**Add a situation:** copy one in `data/scenarios.json`, change it, and run the tests. They say what is missing.

| File | What it does |
|---|---|
| `data/scenarios.json` | The 50 situations |
| `js/tools.js` | The 18 tool cards |
| `js/decide.js` | The helper's questions |
| `js/bank.js` | Checks the situations and mixes the options |
| `js/progress.js`, `js/csv.js` | Score, topics, review, and the file |
| `js/charts.js` | The pictures |
| `js/main.js`, `js/platform.js` | The page, saving, and working offline |

## Where your progress is kept

Answers and notes stay in the browser on that device. The page sends nothing: its security policy lets it load only its own files. Clearing the browser's data deletes your progress, and [Safari can delete it](https://webkit.org/?p=10218) after seven days of use in which the page isn't opened. Save it as CSV now and then.

## Limits

- It covers choosing a tool. It doesn't run an analysis on your data.
- It isn't an exam, doesn't copy exam questions, and isn't connected to any certificate.
- With 50 situations you will start to remember them. A few answers per topic are a hint, not a measurement.
- Real cases are less tidy than these. When in doubt, plot the data and ask someone who knows the process.

## License

Released under the [MIT License](LICENSE).
