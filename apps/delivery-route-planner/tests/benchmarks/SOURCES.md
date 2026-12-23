# Benchmark files

| File | Problem | Copied from |
|---|---|---|
| `E-n22-k4.txt` | Christofides and Eilon, 21 stops | [PyVRP tests](https://github.com/PyVRP/PyVRP/tree/v0.14.1/tests/data), MIT License |
| `RC208.vrp` | Solomon, 100 stops with time windows | [PyVRP tests](https://github.com/PyVRP/PyVRP/tree/v0.14.1/tests/data), MIT License |
| `X-n101-k25.vrp`, `X-n106-k14.vrp` | Uchoa et al., 100 and 105 stops | [PyVRP/Instances](https://github.com/PyVRP/Instances/tree/main/CVRP), MIT License |

Published answers used in `tests/benchmark_cases.py`:

- E-n22-k4: 375, given as optimal in the file itself.
- RC208 with its first 25 and 50 stops: 269.1 and 476.7, from the [table of optimal values](https://hjemmesider.diku.dk/~spooren/solomon/rc12solu.htm) kept at the University of Copenhagen.
- RC208 with 100 stops: 776.1, the best known solution in the PyVRP tests.
- X-n101-k25 and X-n106-k14: 27,591 and 26,362, the best known solutions in PyVRP/Instances, taken from CVRPLIB.

Rounding follows each source: nearest whole number for E and X, cut to one decimal for RC208.

MIT License, Copyright (c) 2020 Thibaut Vidal (HGS-CVRP), (c) 2022 ORTEC (HGS-DIMACS), (c) since 2022 PyVRP contributors, (c) 2023 PyVRP. Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
