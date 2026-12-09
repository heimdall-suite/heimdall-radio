// The workbench itself works: the gallery opens, takes taps and keys,
// draws in every theme, and reloads back to the same screen.
//   node test.js   (needs Edge or Chrome; BENCH_BROWSER to pick one)

import assert from 'node:assert/strict';
import { Bench } from './driver.js';

const bench = await Bench.start();
const text = async () => (await bench.dump()).split('\n').map((l) => JSON.parse(l.slice(l.indexOf('"'))));
try {
  const c = await bench.config();
  assert.ok(c.scripts.some((s) => s.path === '/SCRIPTS/TOOLS/uigallery.lua'));
  assert.ok(c.themes[0].name.startsWith('EdgeTX'));

  for (const t of c.themes) {
    const st = await bench.open({ script: '/SCRIPTS/TOOLS/uigallery.lua', theme: t.name });
    assert.deepEqual(st.errors, [], t.name);
    assert.ok((await text()).includes('List and editing'), t.name);
  }

  await bench.open({ script: '/SCRIPTS/TOOLS/uigallery.lua' });
  let st = await bench.steps(['tap:List and editing', 'key:NEXT*2', 'key:ENTER']);
  assert.deepEqual(st.errors, []);
  assert.ok((await text()).includes('now'), 'the choice popup is open');

  st = await bench.reload();
  assert.ok((await text()).includes('now'), 'a reload replays back to the popup');

  st = await bench.steps(['key:EXIT', 'key:EXIT', 'key:EXIT']);
  assert.equal(st.left, true, 'EXIT from the menu leaves');

  const png = await bench.png(2);
  assert.equal(png.readUInt32BE(16), 960); // the PNG's width
  console.log('workbench ok');
} finally {
  await bench.close();
}
