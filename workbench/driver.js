// Drives the workbench page in a headless browser: the shared part of
// shot.js (the command line) and mcp.js (the MCP server).
//
// Uses the Edge or Chrome already installed (playwright-core downloads
// no browser); BENCH_BROWSER=<path to an executable> picks another.
//
// Steps, as strings (shot.js and mcp.js take the same):
//   key:ENTER  key:NEXT*3  key:ENTER_LONG   a key, n times
//   tap:120,80                              a tap at x,y on the screen
//   tap:List and editing                    a tap on the text that reads so
//   drag:0,-120  drag:0,-120@240,200        a slide by dx,dy (from x,y)
//   wait:500                                let time pass, in ms
//   full:1  full:0                          a widget full screen or not

import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { startServer } from './server.js';

const BROWSERS = [
  process.env.BENCH_BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

export class Bench {
  static async start({ config, port = 0, show = false } = {}) {
    const b = new Bench();
    b.server = await startServer({ config, port, quiet: true });
    const exe = BROWSERS.find((p) => fs.existsSync(p));
    if (!exe) throw new Error('no Edge or Chrome found; set BENCH_BROWSER');
    b.browser = await chromium.launch({ executablePath: exe, headless: !show });
    b.page = await b.browser.newPage({ viewport: { width: 1400, height: 900 } });
    await b.page.goto(b.server.url + '#driver=1');
    await b.page.waitForFunction(() => window.benchReady === true);
    return b;
  }

  get url() { return this.server.url; }

  config() { return this.page.evaluate(() => window.benchConfig); }

  // o: {script, size: '480x320', zone: '225x98', full, theme}
  async open(o = {}) {
    await this.page.evaluate((o) => { window.benchOpen(o); }, o);
    return this.state();
  }

  async reload(replay = true) {
    await this.page.evaluate((r) => window.bench.reload(r), replay);
    return this.state();
  }

  async steps(list) {
    for (const s of list) await this.page.evaluate(runStep, s);
    return this.state();
  }

  state() { return this.page.evaluate(() => Object.assign(window.bench.state(), { script: window.bench.opts && window.bench.opts.script })); }
  dump() { return this.page.evaluate(() => window.bench.dump()); }

  // The screen as PNG, at the radio's pixels times zoom.
  async png(zoom = 1) {
    const url = await this.page.evaluate((z) => {
      const c = window.bench.radio.canvas;
      if (z === 1) return c.toDataURL('image/png');
      const o = document.createElement('canvas');
      o.width = c.width * z; o.height = c.height * z;
      const x = o.getContext('2d');
      x.imageSmoothingEnabled = false;
      x.drawImage(c, 0, 0, o.width, o.height);
      return o.toDataURL('image/png');
    }, zoom);
    return Buffer.from(url.split(',')[1], 'base64');
  }

  async close() {
    await this.browser.close();
    this.server.close();
  }
}

// Runs in the page.
function runStep(s) {
  const b = window.bench;
  const m = s.match(/^(\w+):(.*)$/);
  if (!m) throw new Error('a step is kind:arg, not ' + JSON.stringify(s));
  const [, kind, arg] = m;
  const nums = (t) => t.split(',').map((v) => parseInt(v, 10));
  if (kind === 'key') {
    const [k, n] = arg.split('*');
    return b.key(k.trim().toUpperCase(), n ? parseInt(n, 10) : 1);
  }
  if (kind === 'tap') {
    if (/^\s*-?\d+\s*,\s*-?\d+\s*$/.test(arg)) { const [x, y] = nums(arg); return b.tap(x, y); }
    return b.tapText(arg);
  }
  if (kind === 'drag') {
    const [d, from] = arg.split('@');
    const [dx, dy] = nums(d);
    const [x, y] = from ? nums(from) : [Math.round(b.radio.w / 2), Math.round(b.radio.h / 2)];
    return b.drag(x, y, dx, dy);
  }
  if (kind === 'wait') return b.wait(parseInt(arg, 10));
  if (kind === 'full') return b.fullscreen(arg.trim() === '1');
  throw new Error('unknown step ' + JSON.stringify(s));
}
