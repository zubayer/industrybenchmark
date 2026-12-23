// Writes a fingerprint of the stored files into sw.js, so that devices fetch the new version after a change.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const read = (file) => readFileSync(new URL(file, root));
export const worker = () => read('sw.js').toString();
export const listed = () => [...worker().match(/const FILES = \[(.*?)\]/s)[1].matchAll(/'(.*?)'/g)].map((m) => m[1]);
export const stamp = () => worker().match(/const VERSION = '(.*?)'/)[1];

export function fingerprint() {
  const hash = createHash('sha256');
  for (const file of listed()) hash.update(`${file}\n`).update(read(file === './' ? 'index.html' : file));
  return hash.digest('hex').slice(0, 12);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(new URL('sw.js', root), worker().replace(/const VERSION = '.*?'/, `const VERSION = '${fingerprint()}'`));
  console.log(`Offline copy: ${fingerprint()}`);
}
