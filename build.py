#!/usr/bin/env python3
"""Builds index.html from site.json (name, credit, profile links), projects.json, src/ and the titles of the pages in apps/. Usage: python3 build.py"""
import html, json, re, sys
from pathlib import Path
from urllib.parse import urlsplit

here = Path(__file__).resolve().parent
STATUS = {'tool': 'Working tool', 'sample': 'Saved sample', 'preview': 'Preview only', 'private': 'Private project', 'progress': 'In progress'}
OPENS = {'tool', 'sample', 'preview'}
HOSTS = {'github': ['github.com'], 'facebook': ['facebook.com'], 'threads': ['threads.com', 'threads.net'], 'x': ['x.com', 'twitter.com'], 'instagram': ['instagram.com']}
NUMBERS = 'no one two three four five six seven eight nine ten'.split()

about = json.loads((here / 'site.json').read_text())
groups = json.loads((here / 'projects.json').read_text())
projects = [p for g in groups for p in g['projects']]
problems, store_keys = [], {}
ids = [p['id'] for p in projects]
problems += [f'{i}: used twice' for i in {i for i in ids if ids.count(i) > 1}]
for p in projects:
    pid = p['id']
    if not re.fullmatch(r'[a-z0-9-]+', pid): problems.append(f'{pid}: use only a-z, 0-9 and - in an id')
    if p['status'] not in STATUS: problems.append(f'{pid}: status must be one of {", ".join(STATUS)}')
    p['opens'] = p['status'] in OPENS
    page = here / 'apps' / pid / 'index.html'
    if p['opens'] and not page.is_file(): problems.append(f'{pid}: apps/{pid}/index.html is missing')
    if not p['opens'] and page.parent.exists(): problems.append(f'{pid}: has files in apps/ but a status that never opens them')
    p['start'] = p.get('start', '')  # the part of the page to open at, like #capacity
    if p['opens']: p['code'] = about['code'] + pid
    if p['opens'] and page.is_file():
        title = re.search(r'<title>(.*?)</title>', page.read_text(), re.S)
        if title: p['title'] = html.unescape(title[1]).strip()
        else: problems.append(f'{pid}: apps/{pid}/index.html has no title')
    # Projects share one browser storage here, so two of them must not use the same name in it.
    for f in page.parent.rglob('*'):
        if f.suffix in {'.html', '.js'} and 'test' not in str(f.relative_to(page.parent)):
            for key in re.findall(r"\b(?:STORE|KEY) = '([^']+)'", f.read_text()):
                if store_keys.setdefault(key, pid) != pid: problems.append(f'{pid}: saves under "{key}", like {store_keys[key]}')
links = [l for l in about['links'] if l['url']]  # an icon without an address is left out
for l in links:
    url = urlsplit(l['url']); host = (url.hostname or '').removeprefix('www.').removeprefix('m.')
    if url.scheme != 'https' or host not in HOSTS.get(l['icon'], []) or url.path in ('', '/'):
        problems.append(f'{l["name"]}: {l["url"]} is not the https:// address of a profile there')
for d in (here / 'apps').iterdir():
    if d.name not in ids: problems.append(f'{d.name}: is in apps/ but not in projects.json')
if problems: sys.exit('Not built:\n- ' + '\n- '.join(sorted(problems)))

e = html.escape
def box(p):
    return (f'<a class="box" href="#{p["id"]}"><svg viewBox="0 0 72 44" aria-hidden="true">{p["icon"]}</svg><h3>{e(p["name"])}</h3>'
            f'<p>{e(p["line"])}</p><p class="status {p["status"]}">{STATUS[p["status"]]}</p></a>')
boxes = '\n'.join(f'<section><h2>{e(g["group"])}</h2>\n<div class="grid">\n' + '\n'.join(map(box, g['projects'])) + '\n</div></section>' for g in groups)
def link(l):  # only the shape is taken from the icon file: some places that store the files add notes of their own to them
    shape = re.search(r'<path d="([^"]+)"', (here / 'src' / 'icons' / f'{l["icon"]}.svg').read_text())[1]
    svg = f'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="{shape}"/></svg>'
    return f'<li><a href="{e(l["url"])}" target="_blank" rel="noopener noreferrer" aria-label="{e(l["name"])} profile, opens in a new tab" title="{e(l["name"])}">{svg}</a></li>'
icons = '<ul class="links" aria-label="Profiles">' + ''.join(map(link, links)) + '</ul>' if links else ''
tally = {s: sum(p['status'] == s for p in projects) for s in STATUS}
num = lambda n: NUMBERS[n] if n <= 10 else str(n)
counts = f'{len(projects)} projects, {num(tally["tool"])} of them working tools.'
data = json.dumps([{k: p[k] for k in ('id', 'name', 'line', 'like', 'notes', 'tests', 'opens', 'start', 'code', 'title') if k in p} for p in projects], ensure_ascii=False).replace('<', '\\u003c')

page = (here / 'src' / 'index.html').read_text()
for name, value in {'NAME': e(about['name']), 'CREDIT': e(about['credit']), 'LINKS': icons, 'COUNTS': counts, 'BOXES': boxes, 'DATA': data}.items(): page = page.replace('{{' + name + '}}', value)
(here / 'index.html').write_text(page)
print(f'Built index.html with {len(projects)} boxes, {sum(p["opens"] for p in projects)} of them open here.')
