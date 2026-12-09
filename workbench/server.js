// The workbench server: the page, a virtual SD card built from folders
// in the repo, the themes, and a feed that tells the page when a file
// changed so it can reload the script.
//
//   node server.js [--config bench.json] [--port 5480]
//
// bench.json (paths relative to it):
//   { "name": "...",
//     "sd": [ { "at": "/", "dir": "../gallery" },
//             { "at": "/SCRIPTS/TOOLS/UIGALLERY/blocks.lua", "dir": "../blocks/blocks.lua" } ],
//     "themes": [ "themes" ],          // folders of <name>/theme.yml
//     "preludes": [ "/BENCH/fake.lua" ] // SD paths run before the script
//   }
// BENCH_THEMES=E:/THEMES adds a folder of themes, e.g. the radio's own.

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MODULES = path.join(HERE, 'node_modules');
export const STATIC = {
  '/fengari-web.js': path.join(MODULES, 'fengari-web/dist/fengari-web.js'),
  '/roboto-400.woff2': path.join(MODULES, '@fontsource/roboto/files/roboto-latin-400-normal.woff2'),
  '/roboto-700.woff2': path.join(MODULES, '@fontsource/roboto/files/roboto-latin-700-normal.woff2'),
};
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.lua': 'text/plain',
  '.woff2': 'font/woff2', '.json': 'application/json', '.css': 'text/css' };

export function readConfig(file) {
  file = path.resolve(file || path.join(HERE, 'bench.json'));
  const c = JSON.parse(fs.readFileSync(file, 'utf8'));
  const base = path.dirname(file);
  c.file = file;
  c.sd = (c.sd || []).map((m) => ({ at: m.at, dir: path.resolve(base, m.dir) }));
  // longest first, so a file mount wins over the folder it's in
  c.sd.sort((a, b) => b.at.length - a.at.length);
  c.themes = (c.themes || []).map((d) => path.resolve(base, d));
  if (!c.themes.includes(path.join(HERE, 'themes'))) c.themes.unshift(path.join(HERE, 'themes'));
  if (process.env.BENCH_THEMES) c.themes.push(path.resolve(process.env.BENCH_THEMES));
  c.preludes = c.preludes || [];
  return c;
}

// An SD path to a file on disk, or undefined.
export function resolve(c, p) {
  p = path.posix.normalize('/' + p);
  for (const m of c.sd) {
    if (p === m.at) return m.dir;
    const at = m.at.endsWith('/') ? m.at : m.at + '/';
    if (p.startsWith(at)) {
      const f = path.join(m.dir, p.slice(at.length));
      if (fs.existsSync(f)) return f;
    }
  }
  return undefined;
}

function list(c, p) {
  p = path.posix.normalize('/' + p).replace(/\/$/, '') + '/';
  const names = new Set();
  for (const m of c.sd) {
    const at = m.at.endsWith('/') ? m.at : m.at + '/';
    if (p.startsWith(at)) {
      const d = path.join(m.dir, p.slice(at.length));
      if (fs.existsSync(d) && fs.statSync(d).isDirectory()) for (const n of fs.readdirSync(d)) names.add(n);
    } else if (m.at.startsWith(p)) {
      names.add(m.at.slice(p.length).split('/')[0]); // a mount inside this folder
    }
  }
  names.delete('');
  return [...names].sort();
}

// Every file on the bench SD card, as SD paths.
export function files(c) {
  const out = new Set();
  const walk = (dir, at) => {
    for (const n of fs.readdirSync(dir)) {
      const f = path.join(dir, n);
      if (fs.statSync(f).isDirectory()) walk(f, at + n + '/');
      else out.add(at + n);
    }
  };
  for (const m of c.sd) {
    if (!fs.existsSync(m.dir)) continue;
    if (fs.statSync(m.dir).isFile()) out.add(m.at);
    else walk(m.dir, m.at.endsWith('/') ? m.at : m.at + '/');
  }
  return [...out].sort();
}

// What the page loads first; build.js writes the same as a file.
export function pageConfig(c, live) {
  return { name: c.name || path.basename(path.dirname(c.file)), live, scripts: scripts(c), themes: themes(c),
    preludes: c.preludes, files: files(c) };
}

export function scripts(c) {
  const out = [];
  for (const n of list(c, '/SCRIPTS/TOOLS')) if (n.toLowerCase().endsWith('.lua')) out.push({ path: '/SCRIPTS/TOOLS/' + n, kind: 'tool' });
  for (const n of list(c, '/WIDGETS')) if (resolve(c, `/WIDGETS/${n}/main.lua`)) out.push({ path: `/WIDGETS/${n}/main.lua`, kind: 'widget' });
  return out;
}

// EdgeTX's theme.yml: a summary with a name, then colors as 0xRRGGBB.
export function themes(c) {
  const out = [];
  for (const d of c.themes) {
    if (!fs.existsSync(d)) continue;
    for (const n of fs.readdirSync(d).sort()) {
      const f = path.join(d, n, 'theme.yml');
      if (!fs.existsSync(f)) continue;
      const t = { name: n, colors: {} };
      let section = '';
      for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
        const top = line.match(/^(\w+):/);
        if (top) { section = top[1]; continue; }
        const kv = line.match(/^\s+(\w+):\s*"?([^"#]*?)"?\s*$/);
        if (!kv) continue;
        if (section === 'summary' && kv[1] === 'name' && kv[2].trim()) t.name = kv[2].trim();
        if (section === 'colors') t.colors[kv[1].toUpperCase()] = '#' + kv[2].replace(/^0x/i, '').padStart(6, '0').toLowerCase();
      }
      if (Object.keys(t.colors).length) out.push(t);
    }
  }
  // EdgeTX's own first: the default
  return out.sort((a, b) => (b.name.startsWith('EdgeTX') - a.name.startsWith('EdgeTX')));
}

export function startServer({ config, port = 5480, quiet = false } = {}) {
  const c = typeof config === 'object' ? config : readConfig(config);
  const feeds = new Set();
  const send = (res, code, type, body) => {
    res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    res.end(body);
  };

  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const p = decodeURIComponent(u.pathname);
    if (p.startsWith('/sd/')) {
      const f = resolve(c, p.slice(3));
      if (!f || fs.statSync(f).isDirectory()) return send(res, 404, 'text/plain', 'not found');
      return send(res, 200, 'text/plain; charset=utf-8', fs.readFileSync(f));
    }
    if (p === '/config.json') return send(res, 200, 'application/json', JSON.stringify(pageConfig(c, true)));
    if (p === '/api/changes') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      res.write(': hello\n\n');
      feeds.add(res);
      req.on('close', () => feeds.delete(res));
      return;
    }
    const f = STATIC[p] || path.join(HERE, 'web', p === '/' ? 'index.html' : p);
    if (!f.startsWith(path.join(HERE, 'web')) && !STATIC[p]) return send(res, 403, 'text/plain', 'no');
    if (!fs.existsSync(f)) return send(res, 404, 'text/plain', 'not found');
    send(res, 200, TYPES[path.extname(f)] || 'application/octet-stream', fs.readFileSync(f));
  });

  // Tell open pages when a file under a mount (or the bench) changes.
  let timer = null, changed = '';
  const dirs = new Set(c.sd.map((m) => (fs.existsSync(m.dir) && fs.statSync(m.dir).isFile() ? path.dirname(m.dir) : m.dir)));
  dirs.add(path.join(HERE, 'web'));
  const watchers = [];
  for (const d of dirs) {
    if (!fs.existsSync(d)) continue;
    watchers.push(fs.watch(d, { recursive: true }, (_, name) => {
      changed = name || '';
      clearTimeout(timer);
      timer = setTimeout(() => { for (const r of feeds) r.write(`data: ${JSON.stringify(changed)}\n\n`); }, 150);
    }));
  }

  return new Promise((ok) => {
    server.listen(port, '127.0.0.1', () => {
      const url = `http://127.0.0.1:${server.address().port}/`;
      if (!quiet) console.log(`workbench: ${url}  (${c.file})`);
      ok({
        url, config: c,
        close: () => { for (const w of watchers) w.close(); for (const r of feeds) r.end(); server.close(); },
      });
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
  startServer({ config: arg('--config'), port: +arg('--port', 5480) });
}
