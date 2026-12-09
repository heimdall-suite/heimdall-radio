// A screenshot of a script on the workbench, after some input.
//
//   node shot.js --script /SCRIPTS/TOOLS/uigallery.lua \
//     [--config bench.json] [--size 480x320] [--zone 225x98] [--full]
//     [--theme EdgeTX] [--zoom 2] [--out shot.png] [--text] \
//     [step ...]
//
// Steps are driver.js's: key:ENTER, tap:120,80, tap:Some label,
// drag:0,-120, wait:500, full:1. --text prints the text on screen.

import fs from 'node:fs';
import { Bench } from './driver.js';

const args = process.argv.slice(2);
const opt = {}, steps = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--full' || a === '--text') opt[a.slice(2)] = true;
  else if (a.startsWith('--')) opt[a.slice(2)] = args[++i];
  else steps.push(a);
}

const bench = await Bench.start({ config: opt.config });
try {
  if (!opt.script) {
    const c = await bench.config();
    console.log('scripts:\n' + c.scripts.map((s) => `  ${s.path} (${s.kind})`).join('\n'));
    console.log('themes:\n' + c.themes.map((t) => '  ' + t.name).join('\n'));
  } else {
    await bench.open({ script: opt.script, size: opt.size, zone: opt.zone, full: opt.full, theme: opt.theme });
    const st = await bench.steps(steps);
    const out = opt.out || 'shot.png';
    fs.writeFileSync(out, await bench.png(+(opt.zoom || 1)));
    console.log(`${out}  ${st.left ? '(script ended)' : ''}`);
    for (const e of st.errors) console.log('ERROR ' + e);
    for (const l of st.logs) console.log('log ' + l);
    if (opt.text) console.log(await bench.dump());
  }
} finally {
  await bench.close();
}
