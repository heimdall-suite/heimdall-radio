-- heimdall-radio: the UI blocks in a widget. The same tiles and bars
-- as the gallery's, laid out for whatever zone it gets; full screen it's
-- a page that takes input.
--
-- Install: `python install.py <SD card>` copies it, with its own
-- blocks.lua next to it.
local B = loadScript("/WIDGETS/UIBlocks/blocks.lua")()
local L = B.layout

local function sample()
  local s = getTime() / 100
  return {
    rpm = 30000 + math.floor(8000 * math.sin(s * 0.7)),
    volt = 7.4 + 0.6 * math.sin(s * 0.13),
    pitch = math.floor(6 * math.sin(s * 0.5) * 10) / 10,
    link = 80 + math.floor(18 * math.sin(s * 0.3)),
  }
end

-- The tiles for r: 4 in a row when wide, 2 x 2 when roomy, else what fits.
local function dashboard(w, r)
  local ui, t = w.ui, w.ui.t
  local v = sample()
  local tiles = {
    { "Engine", v.rpm, "rpm" },
    { "Battery", string.format("%.1f", v.volt), "V" },
    { "Pitch", string.format("%.1f", v.pitch), "deg" },
    { "Link", v.link, "%" },
  }
  local cells
  if r.w >= 3 * r.h then cells = L.grid(r, 4, 1, t.gap)
  elseif r.w >= 160 and r.h >= 80 then cells = L.grid(r, 2, 2, t.gap)
  elseif r.w >= 2 * r.h then cells = L.grid(r, 2, 1, t.gap)
  else cells = { r } end
  for i, c in ipairs(cells) do
    local d = tiles[i]
    ui:tile(c, d[1], d[2], { unit = d[3], on = w.full and function() ui:toast(d[1]) end or nil })
  end
end

local function create(zone, options)
  local w = { zone = zone, options = options, ui = B.new(zone) }
  return w
end

local function update(w, options) w.options = options end

-- event is nil unless the widget is full screen.
local function refresh(w, event, touch)
  local ui = w.ui
  w.full = event ~= nil
  ui.clear = w.full
  ui:frame(event or 0, touch, w.zone)
  if w.full then
    local body, foot = ui:page("UIBlocks widget", { back = function() lcd.exitFullScreen() end })
    local p = L.rows(L.inset(body, ui.t.gap), { "*", 24 }, ui.t.gap)
    dashboard(w, p[1])
    local v = sample()
    ui:bar(p[2], v.rpm, 20000, 40000, { label = "rpm", value = v.rpm })
    ui:footer(foot, "Full screen: tiles take taps")
  else
    dashboard(w, ui.zone)
  end
  ui:done()
end

return { name = "UIBlocks", options = {}, create = create, update = update, refresh = refresh }
