# heimdall-radio

Shared EdgeTX Lua for the Heimdall Suite's radio scripts: the parts that
belong to no single product.

- **UI blocks** for colour radios (GX15 first): screen, list, rows,
  stepper, choice list, dialog, buttons. A product's screens are put
  together from them, so Helm's and the module's look and work alike.
- **A workbench**: a fake colour radio in the browser that runs the real
  Lua, for building screens fast, by hand or by an agent (MCP).
- **A fake EdgeTX** in Python for testing scripts' logic in CI.
- **A gallery**: a tool script with every block, and a widget with the
  same views in a zone.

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

`blocks/blocks.lua`, v2. Immediate mode: each `run()` the script draws
its screen from its own state, and the views take the input. Four parts:

- **Tokens** (`ui.t`): colours by role, from the radio's theme, and
  sizes. Small areas (a widget zone) get smaller rows and the small font.
- **Controllers**: state and input, no drawing. `B.list(n)`,
  `B.number{value, min, max, step, fmt}`, `B.choice(labels, current)`.
- **Layout** (`B.layout`): rectangles. `rows(r, spec, gap)`,
  `cols(r, spec, gap)`, `grid(r, nc, nr, gap)`, `inset`, `center`. A
  spec is pixels or shares: `{ 32, "*", "2*" }`.
- **Views**: draw into a rectangle. The same view works on a full page
  and in a widget zone.

```lua
local B = loadScript("/SCRIPTS/TOOLS/HELM/blocks.lua")()
local ui = B.new()                     -- a widget: B.new(zone)
local rows = B.list(12)

local function run(event, touch)
  ui:frame(event, touch)               -- event 0: draw only (waiting for a reply)
  local body, foot = ui:page("Helm", { back = leave, right = "CRSF" })
  ui:list(rows, body, function(i) return { "min", "1000 us", on = edit_min } end)
  ui:footer(foot, "1000 to 2000 us")
  ui:done()                            -- the event goes to a view
  return 0
end
```

| View | What |
|---|---|
| `frame(event, touch, zone)`, `done()` | start and end a frame; a widget passes its zone |
| `page(title, {back, right, foot})` | title bar; returns the body and footer rectangles; `back` runs on "<" and EXIT |
| `footer(r, text, busy)` | hint line; `busy` wins |
| `toast(text, kind)` | floats top right over everything for 3 s, slides in, shows time left, a tap dismisses; kind `info`, `ok`, `warn` |
| `list(ctl, r, row, {id, mark})` | scrolling rows: roller, taps, drag; `row(i)` gives `{label, value, on, edit, nav, dim}` |
| `row(r, label, value, state, {nav, dim})` | one row; state `sel`, `edit` or `on` |
| `stepper(num, r, {set, cancel, steps})` | number editing: roller (faster when held) and step buttons |
| `choices(ch, {title, pick, cancel})` | choices over the screen; a tap outside cancels |
| `dialog(lines, buttons, {title, cancel})` | a question; EXIT cancels, a tap outside does nothing |
| `button(r, label, {on, checked})` | a button |
| `tile(r, label, value, {unit, color, on})` | a big value, its font the biggest that fits |
| `bar(r, v, lo, hi, {label, value, color})`, `progress(r, v, max)` | a bar; across zero it fills from zero |
| `card(r)`, `box(r, title)`, `text(r, s, {color, font, bold, align})` | the small parts |

**Focus** is EdgeTX's: the roller moves through everything that takes
focus, in drawing order (a list's rows, then on to the next view at its
ends); ENTER acts on it. A popup takes focus while open and gives it
back. EXIT closes a popup, else goes to the page's `back`. Taps go to
what was drawn last at that spot; dragging scrolls the list under the
finger. A new page title starts the focus over.

**Colours** follow EdgeTX's own use of the theme slots: content sits on
`PRIMARY2` surfaces with `SECONDARY2` borders, never straight on the
`SECONDARY3` page; the selection is `FOCUS` (fill on rows, an outline on
buttons), editing `EDIT`, "on" `ACTIVE`, the title bar `SECONDARY1`. A
script then looks like the radio's own menus in any theme.

v1 to v2: `B.new()` gives `ui`; `title` became `page` (returns the
rectangles), lists, choices and numbers take controllers instead of
state tables, `dialog` keeps its own focus (no `st`), `button`'s
`primary` is gone (focus shows instead; `checked` for on).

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
  gallery, SYS > Tools > "UI blocks": every block, to see and try; and
  the UIBlocks widget, to add to a screen in any zone size.
- On the PC: `pip install lupa`, then `python tests/test_blocks.py`
  runs the gallery in a fake EdgeTX (`tests/edgetx.py`), by keys and by
  touch, in Lua 5.2 and 5.3. CI runs it too. It proves the logic, not
  fonts or layout: that takes the workbench and the radio.
- `node workbench/test.js` checks the workbench itself (CI too).
