// The workbench as a static site (GitHub Pages): the page, the SD card's
// files and a config.json, no server. Nothing reloads on save there.
//
//   node build.js [--config bench.json] [--out site]

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STATIC, readConfig, pageConfig, files, resolve } from './server.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const c = readConfig(arg('--config'));
const out = path.resolve(arg('--out', path.join(HERE, 'site')));

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
fs.cpSync(path.join(HERE, 'web'), out, { recursive: true });
for (const [url, f] of Object.entries(STATIC)) fs.copyFileSync(f, path.join(out, url));
fs.writeFileSync(path.join(out, 'config.json'), JSON.stringify(pageConfig(c, false)));
fs.writeFileSync(path.join(out, '.nojekyll'), '');

// The SD card: the server's mounts, resolved the same way.
for (const p of files(c)) {
  const dst = path.join(out, 'sd', p);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(resolve(c, p), dst);
}
console.log(`${out}: ${files(c).length} SD files`);
