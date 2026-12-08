-- heimdall-radio: every UI block on one radio, to see and try them.
--
-- Install: `python install.py <SD card>` copies this script and
-- blocks.lua (into UIGALLERY/) to the card. Then SYS > Tools > "UI blocks".
local toolName = "TNS|UI blocks|TNE"

local B, k

local menu = { sel = 1 }
local screen = "menu"

-- Demo state.
local items = { sel = 1 }
local values = { 1500, 0, 2 }
local CHOICES = { "hold", "no pulses", "value" }
local edit -- { i, v } while a number is edited
local pick -- { idx, top } while the choice list is open
local dlg  -- { sel } while the dialog is open
local prog = 0

local function back_to_menu() screen = "menu" end

local function list_screen()
  k:title("List and editing", { back = back_to_menu, right = "demo" })
  k:list(items, 12, function(i)
    if i == 1 then
      return { "number", (edit and edit.v or values[1]) .. " us", edit = edit ~= nil,
        on = function() edit = { v = values[1] } end }
    elseif i == 2 then
      return { "switch", values[2] ~= 0 and "on" or "off", on = function() values[2] = 1 - values[2] end }
    elseif i == 3 then
      return { "choice", CHOICES[values[3]], on = function() pick = { idx = values[3] } end }
    elseif i == 4 then
      return { "read-only", "CLI", dim = true, on = function() k:toast("Set from the CLI only") end }
    end
    return { "row " .. i, nil, nav = true, on = function() k:toast("row " .. i) end }
  end, { focus = edit == nil and pick == nil })
  if edit then
    k:stepper({
      step = function(s) edit.v = math.max(800, math.min(2200, edit.v + s)) end,
      cancel = function() edit = nil end,
      set = function()
        values[1] = edit.v
        edit = nil
        k:toast("Set")
      end,
    })
  else
    k:footer("800 to 2200 us")
  end
  if pick then
    k:choices(pick, "choice", CHOICES, {
      current = values[3],
      pick = function(i)
        values[3] = i
        pick = nil
      end,
      cancel = function() pick = nil end,
    })
  end
end

local function other_screen()
  k:title("Buttons, progress, dialog", { back = back_to_menu })
  local b = k:body()
  k:text(b.x + 12, b.y + 8, "Body text, and dim text below.")
  k:text(b.x + 12, b.y + 36, "Small dim text for hints.", "small")
  prog = (prog + 1) % 200
  k:progress({ x = b.x + 12, y = b.y + 70, w = b.w - 24, h = 24 }, prog, 200)
  k:button({ x = b.x + 12, y = b.y + 110, w = 200, h = 48 }, "Dialog", {
    primary = true, on = function() dlg = { sel = 1 } end })
  k:button({ x = b.x + 224, y = b.y + 110, w = 200, h = 48 }, "Toast", {
    on = function() k:toast("A toast, for 3 s") end })
  k:footer("Tap the buttons")
  if dlg then
    k:dialog(dlg, { "A question?", "Two lines of text at most." }, {
      { "Yes", function() dlg = nil; k:toast("Yes") end },
      { "No", function() dlg = nil end },
    }, { cancel = function() dlg = nil end })
  end
end

local leave = false

local function init()
  B = loadScript("/SCRIPTS/TOOLS/UIGALLERY/blocks.lua")()
  k = B.new()
end

local function run(event, touch)
  k:frame(event, touch)
  if screen == "menu" then
    k:title("UI blocks v" .. B.VERSION, { back = function() leave = true end })
    k:list(menu, 2, function(i)
      if i == 1 then return { "List and editing", nil, nav = true, on = function() screen = "list" end } end
      return { "Buttons, progress, dialog", nil, nav = true, on = function() screen = "other" end }
    end)
    k:footer("EXIT or < leaves")
  elseif screen == "list" then
    list_screen()
  else
    other_screen()
  end
  k:done()
  return leave and 1 or 0
end

return { init = init, run = run }
