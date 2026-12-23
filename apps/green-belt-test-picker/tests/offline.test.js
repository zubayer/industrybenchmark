import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { fingerprint, listed, stamp, worker } from '../tools/stamp-offline.js';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('the offline copy is up to date', () => {
  assert.equal(stamp(), fingerprint(), 'A stored file changed. Run "npm run stamp".');
});

test('the offline copy holds every file the page uses, and the page loads nothing from other sites', () => {
  const files = new Set(listed());
  const html = read('index.html');
  const used = [...html.matchAll(/<(?:link|script|img)[^>]*(?:href|src)="([^"]+)"/g)].map((m) => m[1]);
  const icons = JSON.parse(read('manifest.webmanifest')).icons.map((i) => i.src);
  const modules = readdirSync(new URL('../js/', import.meta.url)).map((name) => `js/${name}`);
  assert.ok(files.has('data/scenarios.json'));
  for (const file of [...used, ...icons, ...modules]) assert.ok(files.has(file), file);
  assert.ok(used.length >= 5);
  assert.doesNotMatch(read('css/styles.css'), /url\(|@import/);
});

/** Runs sw.js with a small stand-in for the browser's cache and network. */
function device() {
  const caches = new Map();
  const handlers = {};
  const net = { on: true, asked: 0 };
  const base = 'https://example.test/green-belt-test-picker/';
  const key = (r) => new URL(typeof r === 'string' ? r : r.url, base).href;
  const fetch = async (r) => {
    net.asked++;
    if (!net.on) throw new TypeError('offline');
    return `network:${key(r)}`;
  };
  const open = async (name) => {
    if (!caches.has(name)) caches.set(name, new Map());
    const kept = caches.get(name);
    return {
      addAll: async (list) => { for (const r of list) kept.set(key(r), await fetch(r)); },
      match: async (r, { ignoreSearch } = {}) => kept.get(ignoreSearch ? key(r).split('?')[0] : key(r)),
    };
  };
  class Request { constructor(url, init = {}) { Object.assign(this, { url: key(url), method: 'GET', mode: 'cors' }, init); } }
  const self = { addEventListener: (name, fn) => { handlers[name] = fn; }, location: new URL(base), clients: { claim: async () => {} } };
  vm.runInNewContext(worker(), { self, caches: { open, keys: async () => [...caches.keys()], delete: async (n) => caches.delete(n) }, fetch, Request, URL, Promise });
  const send = async (name) => { let work; handlers[name]({ waitUntil: (p) => { work = p; } }); await work; };
  const get = (url, init) => { let answer; handlers.fetch({ request: new Request(url, init), respondWith: (p) => { answer = p; } }); return answer; };
  return { caches, net, send, get, base };
}

test('after one visit every file opens with the network off', async () => {
  const phone = device();
  phone.caches.set('green-belt-test-picker-old', new Map()).set('another-app', new Map());
  await phone.send('install');
  await phone.send('activate');
  assert.deepEqual([...phone.caches.keys()], ['another-app', `green-belt-test-picker-${stamp()}`]);
  Object.assign(phone.net, { on: false, asked: 0 });
  for (const file of listed()) assert.equal(await phone.get(file), `network:${new URL(file, phone.base).href}`);
  assert.equal(await phone.get('./?from=icon', { mode: 'navigate' }), `network:${phone.base}`);
  assert.equal(await phone.get('index.html', { mode: 'navigate' }), `network:${phone.base}`);
  assert.equal(phone.net.asked, 0);
  assert.equal(phone.get('https://other.test/x'), undefined);
});
