"""A fake colour EdgeTX radio for testing Lua scripts on the PC (lupa).

    radio = Radio(lupa.lua53, sd_root)
    radio.load_tool("/SCRIPTS/TOOLS/uigallery.lua")
    radio.tap("List and editing")
    radio.key("ENTER")

The screen is recorded as text: each drawText is (y, x, text, flags).
lcd.sizeText is rough (8 px a character), enough for layout to run.
Colours are one bit each, so a test can tell them apart; text on a
selection (COLOR_THEME_PRIMARY2) is bit 1. The roller is EVT_VIRTUAL_NEXT
and _PREV, which on a colour radio are also INC and DEC. Proves a
script's logic, not EdgeTX's fonts or layout: that takes the radio.
"""

FAKE = r"""
local py = ...
if bit32 == nil then -- 5.3 without compat; a string, so 5.2 never parses it
  bit32 = load([[return {
    band = function(a, b) return a & b end,
    bor = function(a, b) return a | b end,
    lshift = function(a, n) return (a << n) & 0xFFFFFFFF end,
    rshift = function(a, n) return (a & 0xFFFFFFFF) >> n end,
  }]])()
end
LCD_W, LCD_H = 480, 320
COLOR_THEME_PRIMARY2, BLINK, RIGHT, SMLSIZE, BOLD, CENTER = 1, 2, 4, 8, 16, 32
COLOR_THEME_PRIMARY1, COLOR_THEME_SECONDARY1, COLOR_THEME_SECONDARY2 = 256, 512, 1024
COLOR_THEME_SECONDARY3, COLOR_THEME_FOCUS, COLOR_THEME_EDIT = 2048, 4096, 8192
COLOR_THEME_DISABLED, SOLID = 16384, 0
COLOR_THEME_ACTIVE, COLOR_THEME_WARNING, COLOR_THEME_PRIMARY3 = 32768, 65536, 131072
MIDSIZE, DBLSIZE = 64, 128
EVT_VIRTUAL_ENTER, EVT_VIRTUAL_EXIT = 101, 102
EVT_VIRTUAL_PREV, EVT_VIRTUAL_NEXT = 103, 104
EVT_VIRTUAL_PREV_REPT, EVT_VIRTUAL_NEXT_REPT = 105, 106
EVT_VIRTUAL_INC, EVT_VIRTUAL_DEC = EVT_VIRTUAL_NEXT, EVT_VIRTUAL_PREV
EVT_VIRTUAL_INC_REPT, EVT_VIRTUAL_DEC_REPT = EVT_VIRTUAL_NEXT_REPT, EVT_VIRTUAL_PREV_REPT
EVT_TOUCH_FIRST, EVT_TOUCH_BREAK, EVT_TOUCH_SLIDE, EVT_TOUCH_TAP = 201, 202, 203, 204
local now = 0
function getTime() return now end
function tick(n) now = now + n end
local frame = {}
function frame_take() local f = frame; frame = {}; return f end
lcd = {
  clear = function() frame = {} end,
  drawText = function(x, y, t, f) frame[#frame + 1] = { x, y, tostring(t), f or 0 } end,
  drawFilledRectangle = function() end,
  drawRectangle = function() end,
  drawLine = function() end,
  -- rough: 8 px a character, a line 20 px (15 small, 27 mid, 38 double)
  sizeText = function(t, f)
    f = f or 0
    local h = 20
    if f % 16 >= 8 then h = 15 elseif f % 128 >= 64 then h = 27 elseif f % 256 >= 128 then h = 38 end
    return #tostring(t) * 8, h
  end,
}
local real = io
local root = py.sd_root()
io = {
  open = function(p, m) return real.open(root .. p, m) end,
  read = function(f, n) return f:read(n) end,
  write = function(f, ...) return f:write(...) end,
  close = function(f) return f:close() end,
}
function loadScript(p) return assert(loadfile(root .. p)) end
"""

SELECTED = 1  # COLOR_THEME_PRIMARY2: text on a selection or the title
RIGHT = 4
HEAD_H = 32


class Radio:
    def __init__(self, lua_mod, sd_root, hooks=None):
        self.lua = lua_mod.LuaRuntime(unpack_returned_tuples=True)
        py = dict(hooks or {})
        py["sd_root"] = lambda: str(sd_root)
        self.lua.execute(FAKE, self.lua.table_from(py))
        self.g = self.lua.globals()
        self.frame = []
        self.left = False
        self.run_fn = None

    def load_tool(self, path):
        tool = self.lua.eval('loadScript("%s")' % path)()
        self.run_fn = tool["run"]
        if tool["init"]:
            tool["init"]()
        self.step()

    def load_widget(self, path, w, h, full=False):
        """A widget in a w x h zone; full: full screen, so it gets input."""
        mod = self.lua.eval('loadScript("%s")' % path)()
        zone = self.lua.table_from({"x": 0, "y": 0, "w": w, "h": h})
        widget = mod["create"](zone, self.lua.table_from({}))
        refresh = mod["refresh"]
        self.run_fn = lambda e, t: (refresh(widget, e if full else None, t if full else None), 0)[1]
        self.step()

    def step(self, event=0, touch=None):
        self.g["tick"](5)
        r = self.run_fn(event, self.lua.table_from(touch) if touch else None)
        self.frame = sorted((t[2], t[1], t[3], t[4]) for t in self.g["frame_take"]().values())
        if r == 1:
            self.left = True

    def key(self, name, n=1):
        for _ in range(n):
            self.step(self.g["EVT_VIRTUAL_" + name])
            self.step()

    def tap(self, label):
        at = [t for t in self.frame if t[2] == label]
        if not at:
            raise AssertionError("nothing to tap: %r on %s" % (label, self.text()))
        y, x = at[-1][0], at[-1][1]  # the last drawn: a popup's over the list
        t = {"x": x + 2, "y": y + 4, "startX": x + 2, "startY": y + 4}
        self.step(self.g["EVT_TOUCH_FIRST"], t)
        self.step(self.g["EVT_TOUCH_TAP"], t)
        self.step()

    def tap_at(self, x, y):
        t = {"x": x, "y": y, "startX": x, "startY": y}
        self.step(self.g["EVT_TOUCH_FIRST"], t)
        self.step(self.g["EVT_TOUCH_TAP"], t)
        self.step()

    def drag(self, dy, x=200, y=150):
        """A finger dragged dy pixels down (negative: up), in 12-pixel slides."""
        self.step(self.g["EVT_TOUCH_FIRST"], {"x": x, "y": y, "startX": x, "startY": y})
        for _ in range(abs(dy) // 12):
            self.step(self.g["EVT_TOUCH_SLIDE"], {"x": x, "y": y, "startX": x, "startY": y,
                                                  "slideX": 0, "slideY": 12 if dy > 0 else -12})
        self.step(self.g["EVT_TOUCH_BREAK"], {"x": x, "y": y, "startX": x, "startY": y})
        self.step()

    def lines(self):
        return [t[2] for t in self.frame]

    def text(self):
        return " | ".join(self.lines())

    def selected(self):
        """The first text on a selection, below the title bar."""
        for (y, x, s, f) in self.frame:
            if y > HEAD_H and f & SELECTED:
                return s
        return None

    def value_of(self, label):
        """The right-aligned text on the row with this label."""
        row = [t for t in self.frame if t[2] == label]
        if not row:
            return None
        y = row[-1][0]
        vals = [t[2] for t in self.frame if t[0] == y and t[3] & RIGHT and t[2] != ">"]
        return vals[0] if vals else None

    def live_kb(self):
        return self.lua.eval("(function() collectgarbage() return (collectgarbage('count')) end)()")

