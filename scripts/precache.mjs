// After `vite build`: list every file the app needs to open offline, so the
// service worker can save them all on the first visit (pages are split into
// many small files that would otherwise only be saved once opened).
import {createHash} from 'node:crypto';
import {readdirSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {join, relative} from 'node:path';
import {fileURLToPath} from 'node:url';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const files = [];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full);
    else files.push('/' + relative(dist, full).split('\\').join('/'));
  }
}
walk(dist);

const keep = files.filter(
  (f) =>
    /^\/assets\//.test(f) ||
    /^\/illustrations\//.test(f) ||
    /^\/(favicon[^/]*|apple-touch-icon\.png|workpool-icon\.svg|icon-\d+\.png|manifest\.webmanifest)$/.test(f),
);
const hash = createHash('sha256');
for (const f of keep.sort()) hash.update(f);
hash.update(readFileSync(join(dist, 'index.html')));
const version = hash.digest('hex').slice(0, 12);
writeFileSync(join(dist, 'precache.json'), JSON.stringify({version, files: ['/', ...keep]}));
console.log(`precache.json: ${keep.length + 1} files, version ${version}`);
