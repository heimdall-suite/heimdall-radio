-- The fake EdgeTX a script runs in on the workbench: the Lua half.
-- radio.js draws and handles input; this sets up the globals a radio
-- script sees and forwards drawing to it. Numbers here are the fake's
-- own, not EdgeTX's: scripts use the names, never the values.
--
-- Fengari is Lua 5.3 and EdgeTX is 5.2-ish: code that only works here
-- (//, the & | operators) breaks on the radio. The Python tests run 5.2.

local js = require "js"
local R = js.global.radio

-- JS numbers arrive as floats; scripts expect integers.
local function int(v)
  if v == nil or v == js.null then return nil end
  return math.floor(v)
end

if bit32 == nil then
  bit32 = {
    band = function(a, b, ...) local r = a & b; for _, v in ipairs({...}) do r = r & v end; return r end,
    bor = function(a, b, ...) local r = a | b; for _, v in ipairs({...}) do r = r | v end; return r end,
    bxor = function(a, b) return a ~ b end,
    bnot = function(a) return (~a) & 0xFFFFFFFF end,
    lshift = function(a, n) return (a << n) & 0xFFFFFFFF end,
    rshift = function(a, n) return (a & 0xFFFFFFFF) >> n end,
    btest = function(a, b) return (a & b) ~= 0 end,
    extract = function(a, f, w) return (a >> f) & ((1 << (w or 1)) - 1) end,
  }
end

-- Flags. Low 16 bits: layout and font; top 16: a colour.
LEFT, INVERS, RIGHT, CENTER = 0, 0x01, 0x04, 0x08
PREC1, PREC2, LEADING0, SHADOWED = 0x10, 0x20, 0x40, 0x80
STDSIZE, TINSIZE, SMLSIZE, MIDSIZE, DBLSIZE, XXLSIZE = 0, 0x100, 0x200, 0x300, 0x400, 0x500
BLINK, BOLD, VCENTER = 0x1000, 0x2000, 0x4000
-- Colour: with 0x8000 set the top 16 bits are RGB565, else a theme slot.
local RGB_FLAG = 0x8000
local SLOTS = { "PRIMARY1", "PRIMARY2", "PRIMARY3", "SECONDARY1", "SECONDARY2",
  "SECONDARY3", "FOCUS", "EDIT", "ACTIVE", "WARNING", "DISABLED" }
for i, n in ipairs(SLOTS) do _G["COLOR_THEME_" .. n] = i << 16 end
CUSTOM_COLOR = 12 << 16
SOLID, DOTTED = 0, 1
FORCE, ERASE = 0, 0

local function rgb(r, g, b)
  if g == nil then r, g, b = (r >> 16) & 0xFF, (r >> 8) & 0xFF, r & 0xFF end
  local v = ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3)
  return (v << 16) | RGB_FLAG
end
BLACK, WHITE, LIGHTWHITE = rgb(0, 0, 0), rgb(255, 255, 255), rgb(238, 255, 255)
YELLOW, BLUE, DARKBLUE = rgb(255, 255, 0), rgb(0, 0, 255), rgb(0, 0, 160)
GREY, DARKGREY, LIGHTGREY = rgb(96, 96, 96), rgb(64, 64, 64), rgb(192, 192, 192)
RED, DARKRED, GREEN, DARKGREEN = rgb(229, 32, 30), rgb(160, 0, 6), rgb(25, 150, 50), rgb(0, 100, 0)
BRIGHTGREEN, ORANGE = rgb(0, 180, 60), rgb(229, 100, 30)
LIGHTBROWN, DARKBROWN = rgb(156, 109, 32), rgb(106, 72, 16)

-- Events.
local n = 100
local function ev(name) n = n + 1; _G[name] = n end
for _, k in ipairs({ "ENTER", "ENTER_LONG", "EXIT", "PREV", "NEXT", "PREV_REPT",
  "NEXT_REPT", "PREV_PAGE", "NEXT_PAGE", "MENU", "MENU_LONG", "SYS", "MODEL", "TELEM" }) do
  ev("EVT_VIRTUAL_" .. k)
end
-- On colour radios the roller is both PREV/NEXT and DEC/INC.
EVT_VIRTUAL_INC, EVT_VIRTUAL_DEC = EVT_VIRTUAL_NEXT, EVT_VIRTUAL_PREV
EVT_VIRTUAL_INC_REPT, EVT_VIRTUAL_DEC_REPT = EVT_VIRTUAL_NEXT_REPT, EVT_VIRTUAL_PREV_REPT
EVT_ENTER_BREAK, EVT_EXIT_BREAK = EVT_VIRTUAL_ENTER, EVT_VIRTUAL_EXIT
EVT_TOUCH_FIRST, EVT_TOUCH_BREAK, EVT_TOUCH_SLIDE, EVT_TOUCH_TAP = 201, 202, 203, 204

-- Widget option types.
COLOR, BOOL, VALUE, SOURCE, STRING, TIMER, SWITCH = 1, 2, 3, 4, 5, 6, 7
TEXT_SIZE, ALIGNMENT, SLIDER, CHOICE, FILE = 8, 9, 10, 11, 12

LCD_W, LCD_H = int(R.w), int(R.h)

local function num(v, f)
  f = f or 0
  local s
  if f & PREC2 ~= 0 then s = string.format("%.2f", v / 100)
  elseif f & PREC1 ~= 0 then s = string.format("%.1f", v / 10)
  else s = tostring(math.floor(v)) end
  return s
end

lcd = {
  clear = function(c) R:clear(c or COLOR_THEME_SECONDARY3) end,
  drawText = function(x, y, t, f) R:text(x, y, tostring(t), f or 0) end,
  drawNumber = function(x, y, v, f) R:text(x, y, num(v, f), f or 0) end,
  drawTimer = function(x, y, v, f)
    local neg = v < 0; v = math.abs(math.floor(v))
    local s = string.format("%02d:%02d", v // 60, v % 60)
    if v >= 3600 then s = string.format("%d:%02d:%02d", v // 3600, (v // 60) % 60, v % 60) end
    R:text(x, y, (neg and "-" or "") .. s, f or 0)
  end,
  drawSource = function(x, y, s, f) R:text(x, y, "src" .. tostring(s), f or 0) end,
  drawSwitch = function(x, y, s, f) R:text(x, y, "sw" .. tostring(s), f or 0) end,
  drawFilledRectangle = function(x, y, w, h, f, t) R:fill(x, y, w, h, f or 0, t or 0) end,
  drawRectangle = function(x, y, w, h, f, t) R:rect(x, y, w, h, f or 0, t or 1) end,
  drawLine = function(x1, y1, x2, y2, p, f) R:line(x1, y1, x2, y2, p or SOLID, f or 0) end,
  drawPoint = function(x, y, f) R:fill(x, y, 1, 1, f or 0, 0) end,
  drawCircle = function(x, y, r, f) R:circle(x, y, r, f or 0, false) end,
  drawFilledCircle = function(x, y, r, f) R:circle(x, y, r, f or 0, true) end,
  drawTriangle = function(x1, y1, x2, y2, x3, y3, f) R:tri(x1, y1, x2, y2, x3, y3, f or 0, false) end,
  drawFilledTriangle = function(x1, y1, x2, y2, x3, y3, f) R:tri(x1, y1, x2, y2, x3, y3, f or 0, true) end,
  drawArc = function(x, y, r, a1, a2, f) R:arc(x, y, r, 0, a1, a2, f or 0) end,
  drawPie = function(x, y, r, a1, a2, f) R:arc(x, y, r, -1, a1, a2, f or 0) end,
  drawAnnulus = function(x, y, r1, r2, a1, a2, f) R:arc(x, y, r2, r1, a1, a2, f or 0) end,
  drawGauge = function(x, y, w, h, fill, max, f)
    R:rect(x, y, w, h, f or 0, 1)
    if max > 0 then R:fill(x + 1, y + 1, math.floor((w - 2) * math.min(fill, max) / max), h - 2, f or 0, 0) end
  end,
  drawBitmap = function(b, x, y) R:bitmap(x, y, b and b.path or "?", b and b.w or 32, b and b.h or 32) end,
  sizeText = function(t, f) t = tostring(t); return int(R:textW(t, f or 0)), int(R:textH(f or 0)) end,
  RGB = function(r, g, b) return rgb(r, g, b) end,
  setColor = function(i, c) R:setColor(i, c) end,
  getColor = function(i) return int(R:getColor(i)) end,
  exitFullScreen = function() R:exitFullScreen() end,
  resetBacklightTimeout = function() end,
  refresh = function() end,
}

Bitmap = {
  open = function(p) return { path = p, w = 32, h = 32 } end,
  getSize = function(b) return b.w, b.h end,
  resize = function(b, w, h) return { path = b.path, w = w, h = h } end,
}

-- Time: getTime() is in 10 ms ticks, driven by radio.js.
local now = 0
function getTime() return now end
function getRtcTime() return now // 100 end
function getDateTime() return { year = 2026, mon = 1, day = 1, hour = 12, min = 0, sec = 0 } end

function getVersion() return "2.11.0", "bench", 2, 11, 0, "EdgeTX" end
function getGeneralSettings() return { battMin = 6.6, battMax = 8.4, imperial = 0, language = "EN" } end
function getRSSI() return 0, 45, 42 end
function getValue() return 0 end
function getFieldInfo() return nil end
function getSourceValue() return 0 end
function getUsage() return 0 end
function getAvailableMemory() return 100000 end
function playTone() end
function playFile(p) R:log("playFile " .. tostring(p)) end
function playNumber() end
function playHaptic() end
function popupInput() return nil end
function crossfireTelemetryPush() return true end
function crossfireTelemetryPop() return nil end
function sportTelemetryPush() return true end
function sportTelemetryPop() return nil end
model = {
  getInfo = function() return { name = "Bench", bitmap = "" } end,
  getModule = function() return { Type = 5, subType = 0 } end,
  getOutput = function() return nil end,
}
system = { getMemory = function() return 0 end }
-- Fengari has the JS garbage collector: collectgarbage() does nothing
-- and memory can only be measured on the radio (or the Python tests).
function collectgarbage() return 0 end
function print(...)
  local t = {}
  for i = 1, select("#", ...) do t[#t + 1] = tostring((select(i, ...))) end
  R:log(table.concat(t, "\t"))
end

-- The SD card: reads come from the bench server, writes stay in the page.
local function sdread(p)
  local s = R:sdRead(p)
  if s == nil or s == js.null then return nil end
  return s
end

local File = {}
File.__index = File
function File:read(n)
  if self.pos > #self.data then return "" end
  n = n == "*a" and #self.data or (n or #self.data)
  local s = self.data:sub(self.pos, self.pos + n - 1)
  self.pos = self.pos + #s
  return s
end
function File:write(...)
  for _, s in ipairs({ ... }) do self.data = self.data .. tostring(s) end
  self.pos = #self.data + 1
  return self
end
function File:seek(off) self.pos = (off or 0) + 1; return 0 end
function File:close() if self.mode ~= "r" then R:sdWrite(self.path, self.data) end end

io = {
  open = function(p, m)
    m = m or "r"
    if m:sub(1, 1) == "r" then
      local s = sdread(p)
      if not s then return nil end
      return setmetatable({ path = p, data = s, pos = 1, mode = "r" }, File)
    end
    local data = (m:sub(1, 1) == "a" and sdread(p)) or ""
    return setmetatable({ path = p, data = data, pos = #data + 1, mode = m }, File)
  end,
  read = function(f, n) return f:read(n) end,
  write = function(f, ...) return f:write(...) end,
  seek = function(f, off) return f:seek(off) end,
  close = function(f) return f:close() end,
}

function dir(p)
  local names = {}
  for s in tostring(R:sdList(p) or ""):gmatch("[^\n]+") do names[#names + 1] = s end
  local i = 0
  return function() i = i + 1; return names[i] end
end

function fstat(p)
  local s = sdread(p)
  if not s then return nil end
  return { size = #s, attrib = 0, time = { year = 2026, mon = 1, day = 1, hour = 0, min = 0, sec = 0 } }
end

function loadScript(p, mode, env)
  local s = sdread(p)
  if not s then return nil, p .. ": not found" end
  return load(s, "@" .. p, "bt", env or _ENV)
end

-- The bench's side: load a script, step it.
local script, widget, kind, zone

local function fail(e) R:error(tostring(e)) end

function bench_load(path, k, zw, zh)
  kind = k
  local chunk, err = loadScript(path)
  if not chunk then return fail(err) end
  local ok, s = xpcall(chunk, debug.traceback)
  if not ok then return fail(s) end
  script = s
  if kind == "widget" then
    local opts = {}
    for _, o in ipairs(script.options or {}) do opts[o[1]] = o[3] end
    zone = { x = 0, y = 0, w = int(zw), h = int(zh) }
    ok, s = xpcall(script.create, debug.traceback, zone, opts)
    if not ok then return fail(s) end
    widget = s
  elseif script.init then
    ok, s = xpcall(script.init, debug.traceback)
    if not ok then return fail(s) end
  end
end

-- fs: 1 when the widget is full screen (it gets events), else nil.
function bench_step(t, e, fs, x, y, sx, sy, dx, dy, taps)
  if not script then return 1 end
  now = int(t)
  e = int(e) or 0
  local touch
  if x ~= nil and x ~= js.null then
    touch = { x = int(x), y = int(y), startX = int(sx), startY = int(sy),
      slideX = int(dx), slideY = int(dy), tapCount = int(taps) }
  end
  local ok, r
  if kind == "widget" then
    zone.w, zone.h = int(R.zw), int(R.zh)
    if fs == 1 then
      ok, r = xpcall(script.refresh, debug.traceback, widget, e, touch)
    else
      ok, r = xpcall(script.refresh, debug.traceback, widget)
    end
    r = 0
  else
    ok, r = xpcall(script.run, debug.traceback, e, touch)
  end
  if not ok then fail(r); script = nil; return 1 end
  return int(r) or 0
end

