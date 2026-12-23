// Opens the built dashboard in jsdom (a simulated page, not a real browser) and clicks through it.
// Usage: npm install jsdom esbuild (once, in this folder), then: node dashboard.test.js
// Parts can run side by side: node dashboard.test.js boxes 0 3 (every third box, from the first), links, flow, late
const { JSDOM, VirtualConsole } = require('jsdom'); const esbuild = require('esbuild');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..'), site = root;
const projects = JSON.parse(fs.readFileSync(path.join(root, 'projects.json'))).flatMap((g) => g.projects);
const opens = projects.filter((p) => ['tool', 'sample', 'preview'].includes(p.status));
const [part = 'all', from = '0', step = '1'] = process.argv.slice(2); const runs = (name) => part === 'all' || part === name;
let checks = 0; const eq = (a, b, m) => { checks++; assert.deepStrictEqual(a, b, m); }, ok = (v, m) => { checks++; assert.ok(v, m); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (test, what) => { for (let i = 0; i < 400; i++) { if (test()) return; await wait(20); } throw new Error('never happened: ' + what); };

// jsdom can't run modules, so the test server turns them into plain scripts. Outside addresses are not loaded.
const plain = (code, dir) => esbuild.buildSync({ stdin: { contents: code, resolveDir: dir, loader: 'js' }, bundle: true, format: 'iife', write: false, supported: {} }).outputFiles[0].text;
let broken = null; // a project whose page is made to fail
const server = http.createServer((req, res) => {
  const f = path.join(site, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!f.startsWith(site) || !fs.existsSync(f) || (broken && f.includes(broken))) { res.writeHead(404); return res.end('gone'); }
  let body = fs.readFileSync(f);
  if (f.endsWith('.html')) {
    let late = '';
    body = String(body).replace(/<script type="module"(?: src="([^"]+)")?>([\s\S]*?)<\/script>/g, (_, src, code) => { late += `<script>${plain(src ? fs.readFileSync(path.join(path.dirname(f), src), 'utf8') : code, path.dirname(src ? path.join(path.dirname(f), src) : f)).replace(/<\/script/g, '<\\/script')}</script>`; return ''; });
    if (f.includes('/apps/')) body = body.replace(/<head(?:\s[^>]*)?>/, (m) => `${m}<script>(${stubs})(window)</script>`); // what jsdom lacks
    const at = body.lastIndexOf('</body>'); body = at < 0 ? body + late : body.slice(0, at) + late + body.slice(at);
  }
  res.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] ?? 'text/plain' }); res.end(body);
});
const errors = [];
function stubs(w) {
  w.matchMedia ??= () => ({ matches: false, addEventListener() {}, addListener() {} }); w.scrollTo = () => {}; w.HTMLElement.prototype.scrollIntoView = () => {};
  w.ResizeObserver ??= class { observe() {} disconnect() {} unobserve() {} }; w.structuredClone ??= (v) => w.JSON.parse(w.JSON.stringify(v));
  w.Chart ??= Object.assign(class { constructor() { this.data = { datasets: [] }; this.options = {}; } update() {} destroy() {} resize() {} static register() {} }, { defaults: { font: {}, plugins: {} } });
}
async function load(url) {
  const vc = new VirtualConsole(); vc.on('jsdomError', (e) => { if (!/Not implemented|Could not load (link|script|iframe)/.test(e.message)) errors.push(url + ': ' + (e.detail?.stack ?? e.message)); }); vc.on('error', (...a) => /acquire context/.test(a.join()) || errors.push(url + ': ' + a.join(' ')));
  const { requestInterceptor } = require('jsdom');
  const dom = await JSDOM.fromURL(url, { runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc, resources: requestInterceptor ? { interceptors: [requestInterceptor((r) => (r.url.startsWith(base) ? undefined : new Response('', { status: 200 })))] } : 'usable', beforeParse: (w) => stubs(w) });
  return dom.window;
}
let base;
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`;
  let w = await load(base + '/index.html'); let d = w.document; const $ = (i) => d.getElementById(i);
  const go = async (id) => { d.querySelector(`.box[href="#${id}"]`).click(); await until(() => !$('view').hidden && w.location.hash === '#' + id, 'open ' + id); };
  const back = async () => { $('back').click(); await until(() => $('view').hidden, 'back'); };
  await wait(30);
  // the boxes
  const boxes = [...d.querySelectorAll('.box')]; eq(boxes.length, projects.length); ok($('view').hidden);
  eq(boxes.map((b) => b.querySelector('h3').textContent), projects.map((p) => p.name));
  // name, credit and profile icons
  const about = JSON.parse(fs.readFileSync(path.join(root, 'site.json'))); const live = about.links.filter((l) => l.url);
  const header = (doc, list) => {
    eq(doc.title, about.name); eq(doc.querySelector('h1').textContent, about.name); eq(doc.querySelector('.credit').textContent, about.credit);
    const icons = [...doc.querySelectorAll('.links a')]; eq(icons.map((a) => a.getAttribute('href')), list.map((l) => l.url));
    icons.forEach((a, i) => { eq(a.target, '_blank'); eq(a.rel, 'noopener noreferrer'); eq(a.getAttribute('aria-label'), `${list[i].name} profile, opens in a new tab`); eq(a.textContent, ''); eq(a.querySelector('svg').getAttribute('aria-hidden'), 'true'); eq(a.querySelector('path').getAttribute('d'), /<path d="([^"]+)"/.exec(fs.readFileSync(path.join(root, 'src/icons', list[i].icon + '.svg'), 'utf8'))[1]); });
  };
  header(d, live);
  if (runs('links')) { // a copy with all five filled in, with none, and with an address of the wrong site
    const copy = fs.mkdtempSync(path.join(require('os').tmpdir(), 'dash-')); for (const f of ['apps', 'src', 'build.py', 'projects.json', 'site.json']) fs.cpSync(path.join(root, f), path.join(copy, f), { recursive: true });
    const build = (urls) => { const list = about.links.map((l, i) => ({ ...l, url: urls[i] })); fs.writeFileSync(path.join(copy, 'site.json'), JSON.stringify({ ...about, links: list })); return [require('child_process').spawnSync('python3', ['build.py'], { cwd: copy, encoding: 'utf8' }), list]; };
    const five = ['https://github.com/a', 'https://www.facebook.com/a', 'https://www.threads.com/@a', 'https://x.com/a', 'https://www.instagram.com/a/'];
    let [run, list] = build(five); eq(run.status, 0, run.stderr); header(new JSDOM(fs.readFileSync(path.join(copy, 'index.html'), 'utf8')).window.document, list);
    [run] = build(['', '', '', '', '']); eq(run.status, 0); eq(new JSDOM(fs.readFileSync(path.join(copy, 'index.html'), 'utf8')).window.document.querySelector('.links'), null);
    for (const bad of ['https://facebook.com.evil.example/a', 'http://x.com/a', 'https://github.com/', 'javascript:alert(1)']) { [run] = build(['', '', '', bad, '']); ok(run.status !== 0 && /X: /.test(run.stderr), bad); }
    fs.rmSync(copy, { recursive: true });
  }
  // every box: right project inside, live, with the same words as on its own
  if (runs('boxes')) for (const p of projects.filter((_, i) => i % step === +from)) {
    await go(p.id); eq($('name').textContent, p.name); ok($('home').inert);
    const shown = [...d.querySelectorAll('iframe')].filter((f) => !f.hidden);
    if (!opens.includes(p)) { eq(shown.length, 0, p.id); ok(!$('about').hidden); ok($('info').hidden); ok($('a-link').hidden); ok($('wait').hidden); eq($('a-line').textContent, p.line); await back(); continue; }
    eq(shown.length, 1, p.id); eq(shown[0].dataset.id, p.id); await until(() => $('wait').hidden, p.id + ' ready');
    ok(d.querySelectorAll('iframe').length <= 6);
    const inner = shown[0].contentDocument; eq(inner.title, /<title>([^<]*)/.exec(fs.readFileSync(path.join(root, 'apps', p.id, 'index.html'), 'utf8'))[1]); ok(inner.location.pathname.startsWith(`/apps/${p.id}/`)); eq(inner.location.hash, p.start ?? ''); await wait(60);
    const alone = await load(`${base}/apps/${p.id}/index.html${p.start ?? ''}`); await wait(60);
    const words = (doc) => { const c = doc.body.cloneNode(true); c.querySelectorAll('script,style').forEach((s) => s.remove()); return c.textContent.replace(/\s+/g, ' ').trim(); };
    for (let i = 0; i < 100 && words(inner) !== words(alone.document); i++) await wait(20); const [x, y] = [words(inner), words(alone.document)]; ok(x.length > 400, p.id); checks++; if (x !== y) { let i = 0; while (x[i] === y[i]) i++; throw new Error(['differs', p.id, JSON.stringify(x.slice(i - 30, i + 60)), JSON.stringify(y.slice(i - 30, i + 60))].join(' ')); }
    alone.close();
    $('info').click(); ok(!$('about').hidden); ok(shown[0].inert); eq($('a-line').textContent, p.line); eq($('a-notes').children.length, p.notes.length + (p.tests ? 1 : 0)); eq($('a-link').getAttribute('href'), `apps/${p.id}/index.html${p.start ?? ''}`); eq($('a-code').href, 'https://github.com/zubayer/industrybenchmark/tree/main/apps/' + p.id); ok(fs.existsSync(path.join(root, 'apps', p.id, 'README.md'))); $('info').click(); ok($('about').hidden); ok(!shown[0].inert);
    await back(); ok(d.activeElement === d.querySelector(`.box[href="#${p.id}"]`));
  }
  if (runs('flow')) {
  // entries survive going to other projects and back, and only six stay open
  const f = (id) => d.querySelector(`iframe[data-id="${id}"]`);
  await go('queue-staffing-lab'); await until(() => $('wait').hidden, 'ready'); await wait(50);
  const first = f('queue-staffing-lab'), box = first.contentDocument.querySelector('input[type=number],input[type=text],input[inputmode]'); box.value = String(Number(box.value) + 3); const typed = box.value;
  for (const id of ['critical-path-planner', 'material-tracker', 'supplier-scorecard']) { await back(); await go(id); await until(() => $('wait').hidden, id); }
  await back(); await go('queue-staffing-lab'); ok(f('queue-staffing-lab') === first); eq(first.contentDocument.getElementById(box.id).value, typed);
  for (const id of ['pfmea-8d-tracker', 'downtime-log', 'line-balance-lab', 'layout-flow-analyzer']) { await back(); await go(id); await until(() => $('wait').hidden, id); ok(d.querySelectorAll('iframe').length <= 6); }
  w.close();
  // straight to one project by its address; unknown names show the boxes
  w = await load(base + '/index.html#supplier-scorecard'); d = w.document; await until(() => d.querySelector('iframe'), 'deep link'); eq(d.getElementById('name').textContent, 'Supplier Scorecard'); w.location.hash = 'nonsense'; await until(() => d.getElementById('view').hidden, 'unknown'); w.close();
  }
  // a project that can't open here offers its own page
  if (runs('late')) { broken = 'material-tracker'; w = await load(base + '/index.html#material-tracker'); d = w.document; ok(!d.getElementById('wait').hidden); ok(d.getElementById('wait-link').hidden); await wait(12000); await until(() => !d.getElementById('wait-link').hidden, 'offer of its own page'); eq(d.getElementById('wait-link').getAttribute('href'), 'apps/material-tracker/index.html'); ok(/did not open/.test(d.getElementById('wait-text').textContent)); w.close(); }
  eq(errors, []);
  console.log(`${part} ${from}: ${checks} checks passed`); process.exit(0);
})().catch((e) => { console.error(e, errors.slice(0, 5)); process.exit(1); });
