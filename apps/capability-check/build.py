import pathlib
b=pathlib.Path(__file__).parent
h=(b/'src/app.html').read_text()
h=h.replace('/*CORE*/',(b/'src/core.js').read_text())
h=h.replace('/*SAMPLE_X*/',(b/'test/sample_xbar.csv').read_text().strip())
h=h.replace('/*SAMPLE_P*/',(b/'test/sample_p.csv').read_text().strip())
(b/'index.html').write_text(h); print(len(h),'bytes')
