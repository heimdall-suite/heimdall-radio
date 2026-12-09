# heimdall-radio

Shared EdgeTX Lua for the Heimdall Suite's radio scripts: the parts that
belong to no single product.

- **UI blocks** for colour radios (GX15 first): screen, list, rows,
  stepper, choice list, dialog, buttons. A product's screens are put
  together from them, so Helm's and the module's look and work alike.
- **A workbench**: a fake colour radio in the browser that runs the real
  Lua, for building screens fast, by hand or by an agent (MCP).
- **A fake EdgeTX** in Python for testing scripts' logic in CI.
- **A gallery** tool script that shows every block on the radio.

Not here: any product's screens. Helm's live in
[heimdall-helm](https://github.com/heimdall-suite/heimdall-helm)
(`tools/radio/`), the module's in
[heimdall-module](https://github.com/heimdall-suite/heimdall-module).
Each product depends on this repo, never on the other.

## Using it

Each product ships its **own copy** of the blocks, pinned to a commit of
this repo, inside its own script folder on the SD card. Two products
installed on one radio then never share a file, so updating one can't
break the other.

Colour radios only. Mono radios (X9D) keep small scripts of their own:
their Lua memory doesn't fit a general block set.

Copy `blocks/blocks.lua` into the product's folder (Helm:
`tools/radio/gx15/SCRIPTS/TOOLS/HELM/blocks.lua`) and note this repo's
commit next to it. `blocks.lua` carries a `VERSION`; it goes up when a
block's interface changes, so a product can tell.

## The blocks

`blocks/blocks.lua`. Immediate mode: each `run()` the script draws its
screen from its own state, and the blocks take the input.

```lua
local B = loadScript("/SCRIPTS/TOOLS/HELM/blocks.lua")()
local k = B.new()                    -- the whole screen; B.new{ x, y, w, h } for a part

local function run(event, touch)
  k:frame(event, touch)              -- event 0: draw only (waiting for a reply)
  k:title("Helm", { back = leave, right = "CRSF" })
  k:list(st, n, function(i) return { "min", "1000 us", on = edit_min } end)
  k:footer("1000 to 2000 us")
  k:done()                           -- the event goes to a block
  return 0
end
```

| Block | What |
|---|---|
| `frame`, `done` | start and end a frame; `done` hands the event to a block |
| `title(text, {back, right})` | title bar; `back` runs on "<" and EXIT |
| `footer(text, busy)` | hint line; a toast or `busy` text wins |
| `toast(text)` | a message in the footer for 3 s |
| `list(st, n, row, {rect, focus})` | scrolling rows: roller, taps, drag; `row(i)` gives `{label, value, on, edit, nav, dim}` |
| `row(rect, label, value, state, {nav, dim})` | one row, for lists of your own |
| `stepper{step, cancel, set, steps}` | number editing in the footer: roller (faster when held) and step buttons |
| `choices(st, title, labels, {current, pick, cancel})` | a list of choices over the screen |
| `dialog(st, lines, buttons, {cancel})` | a question with buttons; nothing behind it takes taps |
| `button(rect, label, {primary, on})`, `progress(rect, v, max)`, `text(x, y, s, style, align)` | the small parts |
| `head()`, `body()`, `foot()` | the areas, for a layout of your own |

Input: taps go to what was drawn last at that spot (a popup over a
list); keys to the block drawn with focus, the last one if several;
EXIT that block doesn't take goes to the title's `back`; dragging
scrolls the list under the finger. Colours are the radio theme's
(`COLOR_THEME_*`); rows are 36 px, big enough to tap.

## The workbench

A fake colour EdgeTX radio in the browser: Fengari runs the real Lua, a
canvas draws it. Save a file and the script reloads, then replays your
input, so the screen comes back where you were.

```
cd workbench
npm install
npm start          # http://127.0.0.1:5480/
```

Or without installing anything: <https://heimdall-suite.github.io/heimdall-radio/>,
main's gallery and blocks on GitHub Pages (`node workbench/build.js`
makes that static copy; it doesn't reload on save).

- Mouse is touch (click: tap, drag: slide), wheel or arrows the roller,
  Enter ENTER (hold: long), Esc EXIT. The side panel shows errors,
  `print()` and every text drawn, with its position and colour.
- Screen sizes: GX15/TX15, TX16S, TX16S MK3, portrait. Widgets
  (`/WIDGETS/<name>/main.lua`) run in a zone of any size or full screen.
- Themes: EdgeTX's default and a dark one in `workbench/themes/`; for the
  radio's own, `BENCH_THEMES=E:/THEMES npm start`.
- What's on the SD card is `workbench/bench.json`: folders of this repo
  mounted at SD paths. A product points it at its own scripts with
  `node server.js --config <its bench.json>`; `preludes` are Lua files
  run before the script, e.g. a fake device answering over CRSF.

For agents: `node workbench/mcp.js` is an MCP server (`.mcp.json`
registers it for Claude Code in this repo): `radio_open` a script with
input steps, `radio_input`, `radio_reload` after an edit,
`radio_screen`. Each returns the screen as an image and the text on it.
`node workbench/shot.js --script <path> [steps] --out x.png` does the
same from the command line.

Close, not exact: fonts are Roboto (EdgeTX's colour fonts are made from
it) at sizes near the radio's, so text widths can be a few pixels off.
Fengari is Lua 5.3: `//` and `&` work here but not on the radio, and
memory can't be measured. The Python tests (5.2) and the radio settle
those.

## Trying and testing

- On the radio: `python install.py E:/` (the SD card) installs the
  gallery, SYS > Tools > "UI blocks": every block, to see and try.
- On the PC: `pip install lupa`, then `python tests/test_blocks.py`
  runs the gallery in a fake EdgeTX (`tests/edgetx.py`), by keys and by
  touch, in Lua 5.2 and 5.3. CI runs it too. It proves the logic, not
  fonts or layout: that takes the workbench and the radio.
- `node workbench/test.js` checks the workbench itself (CI too).
