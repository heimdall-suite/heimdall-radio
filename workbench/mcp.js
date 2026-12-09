// The workbench as an MCP server, so an agent can drive a script and
// look at the screen: open, send input, reload after editing, screenshot.
//
//   node workbench/mcp.js [--config bench.json] [--show]
//
// --show opens a visible browser window instead of a headless one, to
// watch what the agent does. The browser starts on the first call.

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { Bench } from './driver.js';

const argv = process.argv.slice(2);
const arg = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const show = argv.includes('--show');

let bench = null;
const get = async () => (bench ||= await Bench.start({ config: arg('--config'), show }));

const STEPS = 'Input, in order. key:ENTER, key:NEXT*3, key:PREV, key:EXIT, key:ENTER_LONG, key:MENU, ' +
  'key:SYS, key:TELEM, key:NEXT_PAGE; tap:x,y or tap:<text on screen> (taps the topmost text that ' +
  'reads exactly so); drag:dx,dy or drag:dx,dy@x,y (a finger slide); wait:ms; full:1 / full:0 ' +
  '(a widget full screen). Each step runs the script for the event and once more after it.';

async function screen(st, zoom = 1, text = true) {
  const b = await get();
  const out = [{ type: 'image', data: (await b.png(zoom)).toString('base64'), mimeType: 'image/png' }];
  const lines = [];
  if (st.script) lines.push(`script ${st.script}${st.left ? ' (ended: it returned non-zero)' : ''}${st.fullscreen ? '' : ' (widget in its zone)'}`);
  for (const e of st.errors) lines.push('ERROR ' + e);
  for (const l of st.logs.slice(-20)) lines.push('log ' + l);
  if (text) lines.push('text on screen (x,y wxh colour "text"):\n' + await b.dump());
  out.push({ type: 'text', text: lines.join('\n') });
  return { content: out };
}

const server = new McpServer({ name: 'radio-workbench', version: '1.0.0' });

server.registerTool('radio_list', {
  description: 'The scripts on the bench SD card (tools and widgets), the themes, and the URL of the ' +
    'bench page, which a person can open in a browser to use the same bench by hand.',
  inputSchema: {},
}, async () => {
  const b = await get();
  const c = await b.config();
  return { content: [{ type: 'text', text: JSON.stringify({ page: b.url, scripts: c.scripts, themes: c.themes.map((t) => t.name) }, null, 1) }] };
});

server.registerTool('radio_open', {
  description: 'Start a script on a fake colour EdgeTX radio, run any input steps, and return the ' +
    'screen as an image plus the text drawn on it. The script is loaded fresh from disk. ' +
    'Fonts are Roboto at sizes close to the radio\'s, so text widths can be a few pixels off.',
  inputSchema: {
    script: z.string().describe('SD path, e.g. /SCRIPTS/TOOLS/uigallery.lua or /WIDGETS/Name/main.lua'),
    size: z.string().optional().describe('Screen WxH: 480x320 (GX15, default), 480x272 (TX16S), 800x480, 320x480'),
    zone: z.string().optional().describe('A widget\'s zone WxH, e.g. 225x98; widgets only'),
    full: z.boolean().optional().describe('A widget full screen (gets input) or in its zone'),
    theme: z.string().optional().describe('Theme name from radio_list; default EdgeTX\'s'),
    steps: z.array(z.string()).optional().describe(STEPS),
    zoom: z.number().int().min(1).max(3).optional().describe('Image scale, default 1'),
  },
}, async (a) => {
  const b = await get();
  await b.open({ script: a.script, size: a.size, zone: a.zone, full: a.full, theme: a.theme });
  return screen(await b.steps(a.steps || []), a.zoom);
});

server.registerTool('radio_input', {
  description: 'Send input to the running script and return the screen after it.',
  inputSchema: {
    steps: z.array(z.string()).describe(STEPS),
    zoom: z.number().int().min(1).max(3).optional(),
  },
}, async (a) => screen(await (await get()).steps(a.steps), a.zoom));

server.registerTool('radio_reload', {
  description: 'Reload the script from disk after editing it. With replay (default) the input since ' +
    'radio_open runs again, so the screen comes back to where it was, now with the new code.',
  inputSchema: {
    replay: z.boolean().optional(),
    zoom: z.number().int().min(1).max(3).optional(),
  },
}, async (a) => screen(await (await get()).reload(a.replay !== false), a.zoom));

server.registerTool('radio_screen', {
  description: 'The screen as it is now, without input.',
  inputSchema: {
    zoom: z.number().int().min(1).max(3).optional(),
    text: z.boolean().optional().describe('Include the text drawn on screen (default true)'),
  },
}, async (a) => screen(await (await get()).state(), a.zoom, a.text !== false));

await server.connect(new StdioServerTransport());

const quit = async () => { if (bench) await bench.close(); process.exit(0); };
process.on('SIGINT', quit);
process.on('SIGTERM', quit);
process.stdin.on('close', quit);
