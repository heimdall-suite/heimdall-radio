-- heimdall-radio: every UI block on one radio, to see and try them.
--
-- Install: `python install.py <SD card>` copies this script and
-- blocks.lua (into UIGALLERY/) to the card, and the UIBlocks widget.
-- Then SYS > Tools > "UI blocks".
local toolName = "TNS|UI blocks|TNE"

local B, L, ui
local leave = false
local screen = "menu"

local menu, items
local values = { 1500, 0, 2 }
local CHOICES = { "hold", "no pulses", "value" }
local num -- B.number while the number is edited
local ch  -- B.choice while the choice popup is open
local dlg = false
local checked = false
local kinds, kindAt = { "info", "ok", "warn" }, 0

local function go(s) return function() screen = s end end

local function menu_screen()
  local body, foot = ui:page("UI blocks v" .. B.VERSION, { back = function() leave = true end })
  ui:list(menu, body, function(i)
    if i == 1 then return { "List and editing", nil, nav = true, on = go("list") } end
    if i == 2 then return { "Buttons and dialog", nil, nav = true, on = go("buttons") } end
    return { "Tiles and bars", nil, nav = true, on = go("tiles") }
  end)
  ui:footer(foot, "EXIT or < leaves")
end

local function list_screen()
  local body, foot = ui:page("List and editing", { back = go("menu"), right = "demo" })
  ui:list(items, body, function(i)
    if i == 1 then
      return { "number", num and num:text() or (values[1] .. " us"), edit = num ~= nil, on = function()
        num = B.number({ value = values[1], min = 800, max = 2200, fmt = function(v) return v .. " us" end })
      end }
    elseif i == 2 then
      return { "switch", values[2] ~= 0 and "on" or "off", on = function() values[2] = 1 - values[2] end }
    elseif i == 3 then
      return { "choice", CHOICES[values[3]], on = function() ch = B.choice(CHOICES, values[3]) end }
    elseif i == 4 then
      return { "read-only", "CLI", dim = true, on = function() ui:toast("Set from the CLI only", "warn") end }
    end
    return { "row " .. i, nil, nav = true, on = function() ui:toast("row " .. i) end }
  end)
  if num then
    ui:stepper(num, foot, {
      cancel = function() num = nil end,
      set = function()
        values[1] = num.value
        num = nil
        ui:toast("Set", "ok")
      end,
    })
  else
    ui:footer(foot, "800 to 2200 us")
  end
  if ch then
    ui:choices(ch, {
      title = "choice",
      pick = function(i)
        values[3] = i
        ch = nil
      end,
      cancel = function() ch = nil end,
    })
  end
end

local function buttons_screen()
  local body, foot = ui:page("Buttons and dialog", { back = go("menu") })
  local t = ui.t
  local p = L.rows(L.inset(body, t.gap), { "*", 48 }, t.gap)
  local q = L.rows(ui:card(p[1]), { 26, 20, "*", 26 })
  ui:text(q[1], "Text sits on a card, never on the page.", { pad = 0 })
  ui:text(q[2], "Small dim text for hints.", { pad = 0, font = SMLSIZE, color = t.dim })
  ui:progress(q[4], getTime() % 400, 400, { label = "progress", value = math.floor(getTime() % 400 / 4) .. "%" })
  local c = L.cols(p[2], { "*", "*", "*" }, t.gap)
  ui:button(c[1], "Dialog", { on = function() dlg = true end })
  ui:button(c[2], "Toast", { on = function()
    kindAt = kindAt % 3 + 1
    ui:toast("A toast: " .. kinds[kindAt], kinds[kindAt])
  end })
  ui:button(c[3], checked and "On" or "Off", { checked = checked, on = function() checked = not checked end })
  ui:footer(foot, "Roller: through the buttons")
  if dlg then
    ui:dialog({ "A question?", "Two lines of text at most." }, {
      { "No", function() dlg = false end },
      { "Yes", function() dlg = false; ui:toast("Yes", "ok") end },
    }, { title = "Dialog", cancel = function() dlg = false end })
  end
end

-- Made-up live values, moving.
local function sample()
  local s = getTime() / 100
  return {
    rpm = 30000 + math.floor(8000 * math.sin(s * 0.7)),
    volt = 7.4 + 0.6 * math.sin(s * 0.13),
    pitch = math.floor(6 * math.sin(s * 0.5) * 10) / 10,
    link = 80 + math.floor(18 * math.sin(s * 0.3)),
  }
end

local function tiles_screen()
  local body, foot = ui:page("Tiles and bars", { back = go("menu") })
  local t = ui.t
  local v = sample()
  local p = L.rows(L.inset(body, t.gap), { "*", 24, 24 }, t.gap)
  local g = L.grid(p[1], 2, 2, t.gap)
  local tap = function() ui:toast("a tile can be tapped") end
  ui:tile(g[1], "Engine", v.rpm, { unit = "rpm", on = tap })
  ui:tile(g[2], "Battery", string.format("%.1f", v.volt), { unit = "V", on = tap,
    color = v.volt < 7.0 and t.warn or nil })
  ui:tile(g[3], "Pitch", string.format("%.1f", v.pitch), { unit = "deg", on = tap })
  ui:tile(g[4], "Link", v.link, { unit = "%", on = tap })
  ui:bar(p[2], v.rpm, 20000, 40000, { label = "rpm", value = v.rpm })
  ui:bar(p[3], v.pitch, -7, 7, { label = "pitch", value = v.pitch, color = t.edit })
  ui:footer(foot, "Widget: /WIDGETS/UIBlocks")
end

local function init()
  B = loadScript("/SCRIPTS/TOOLS/UIGALLERY/blocks.lua")()
  L = B.layout
  ui = B.new()
  menu, items = B.list(3), B.list(12)
end

local function run(event, touch)
  ui:frame(event, touch)
  if screen == "menu" then menu_screen()
  elseif screen == "list" then list_screen()
  elseif screen == "buttons" then buttons_screen()
  else tiles_screen() end
  ui:done()
  return leave and 1 or 0
end

return { init = init, run = run }
