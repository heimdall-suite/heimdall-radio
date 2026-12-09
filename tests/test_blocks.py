"""The UI blocks, through the gallery script, in a fake EdgeTX.

    pip install lupa
    python tests/test_blocks.py
"""
import pathlib
import shutil
import sys
import tempfile

from edgetx import Radio

ROOT = pathlib.Path(__file__).resolve().parents[1]

failures = 0


def check(what, ok):
    global failures
    print(("  ok   " if ok else " FAIL  ") + what)
    if not ok:
        failures += 1


def sd_card(out):
    """An SD card with the gallery installed, as install.py does it."""
    sd = pathlib.Path(out)
    shutil.copytree(ROOT / "gallery/SCRIPTS", sd / "SCRIPTS")
    shutil.copytree(ROOT / "gallery/WIDGETS", sd / "WIDGETS")
    (sd / "SCRIPTS/TOOLS/UIGALLERY").mkdir(parents=True, exist_ok=True)
    shutil.copy(ROOT / "blocks/blocks.lua", sd / "SCRIPTS/TOOLS/UIGALLERY/blocks.lua")
    shutil.copy(ROOT / "blocks/blocks.lua", sd / "WIDGETS/UIBlocks/blocks.lua")
    return sd


def scenario(lua_mod, sd):
    r = Radio(lua_mod, sd)
    r.load_tool("/SCRIPTS/TOOLS/uigallery.lua")
    check("title and menu", "UI blocks v2" in r.lines() and "List and editing" in r.lines())
    check("first row selected", r.selected() == "List and editing")

    # Keys: the roller moves, ENTER opens, EXIT backs out.
    r.key("NEXT")
    check("roller moves the selection", r.selected() == "Buttons and dialog")
    r.key("PREV")
    r.key("ENTER")
    check("ENTER opens", "List and editing" in r.lines() and "number" in r.lines())

    # List: scrolls with the roller and by dragging.
    r.key("NEXT", 11)
    check("roller scrolls to the end", r.selected() == "row 12" and "number" not in r.lines())
    r.key("NEXT")
    check("past the end, nothing else to focus: stays", r.selected() == "row 12")
    r.drag(36 * 20)
    check("dragging down scrolls back", "number" in r.lines())
    r.drag(-36 * 20)
    check("dragging up scrolls on", "row 12" in r.lines())
    r.drag(36 * 20)

    # Stepper: roller and buttons, Set and Cancel.
    r.tap("number")
    check("a tap starts editing", "Set" in r.lines() and "Cancel" in r.lines())
    r.key("NEXT", 3)
    check("the roller steps", r.value_of("number") == "1503 us")
    r.tap("+100")
    r.tap("-10")
    check("step buttons", r.value_of("number") == "1593 us")
    r.tap("Set")
    check("Set keeps it", r.value_of("number") == "1593 us" and "Set" in r.lines() and "+100" not in r.lines())
    r.tap("number")
    r.tap("+10")
    r.key("EXIT")
    check("EXIT cancels the edit", r.value_of("number") == "1593 us" and "number" in r.lines())
    r.tap("number")
    for _ in range(40):
        r.step(r.g["EVT_VIRTUAL_NEXT_REPT"])
    v = int(r.value_of("number").split()[0])
    check("a held roller speeds up (%d)" % v, v > 1593 + 100)
    r.tap("Cancel")
    check("Cancel", r.value_of("number") == "1593 us")

    # A toggle row and a read-only one.
    r.tap("switch")
    check("a tap toggles", r.value_of("switch") == "on")
    r.tap("read-only")
    check("toast", "Set from the CLI only" in r.lines())
    for _ in range(80):
        r.step()
    check("the toast goes after 3 s", "Set from the CLI only" not in r.lines())

    # Choices: keys and taps; a tap outside and EXIT cancel.
    r.tap("choice")
    check("the choices open, the current one marked", "now" in r.lines())
    r.key("NEXT", 2)
    r.key("ENTER")
    check("ENTER picks", r.value_of("choice") == "value")
    r.tap("choice")
    r.tap("no pulses")
    check("a tap picks", r.value_of("choice") == "no pulses")
    r.tap("choice")
    r.tap_at(10, 300)
    check("a tap outside cancels", r.value_of("choice") == "no pulses" and "now" not in r.lines())
    r.tap("choice")
    r.key("EXIT")
    check("EXIT closes the choices, not the screen", "number" in r.lines() and "now" not in r.lines())
    r.key("NEXT")
    check("focus is back on the list", r.selected() is not None)

    # Back by "<", then buttons and the dialog.
    r.tap("<")
    check("< backs out", "Buttons and dialog" in r.lines())
    r.tap("Buttons and dialog")
    r.tap("Toast")
    check("a button", "A toast: info" in r.lines())
    r.tap("Toast")
    r.tap("Toast")
    check("toasts stack, newest on top", r.lines().index("A toast: warn") < r.lines().index("A toast: info"))
    r.tap("A toast: warn")
    check("a tap dismisses a toast", "A toast: warn" not in r.lines() and "A toast: ok" in r.lines())
    r.tap("Off")
    check("a checked button", "On" in r.lines())
    r.tap("Dialog")
    check("a dialog opens", "A question?" in r.lines())
    r.tap("On")
    check("nothing behind a dialog takes taps", "A question?" in r.lines() and "On" in r.lines())
    r.tap_at(5, 300)
    check("a tap outside doesn't close it", "A question?" in r.lines())
    r.key("EXIT")
    check("EXIT closes the dialog, not the screen", "A question?" not in r.lines() and "Dialog" in r.lines())
    r.tap("Dialog")
    r.key("NEXT")
    r.key("ENTER")
    check("the roller moves to Yes, ENTER presses it", "A question?" not in r.lines() and "Yes" in r.lines())

    # Tiles.
    r.tap("<")
    r.tap("Tiles and bars")
    check("tiles", all(s in r.lines() for s in ("Engine", "Battery", "Pitch", "Link")))
    r.tap("Engine")
    check("a tile takes a tap", "a tile can be tapped" in r.lines())
    r.key("EXIT")
    r.key("EXIT")
    check("EXIT from the menu leaves", r.left)

    # The widget: the same tiles in any zone; full screen takes input.
    w = Radio(lua_mod, sd)
    w.load_widget("/WIDGETS/UIBlocks/main.lua", 225, 98)
    check("widget 2x2", all(s in w.lines() for s in ("Engine", "Battery", "Pitch", "Link")))
    w = Radio(lua_mod, sd)
    w.load_widget("/WIDGETS/UIBlocks/main.lua", 70, 36)
    check("widget in the top bar: one tile", "Engine" in w.lines() and "Battery" not in w.lines())
    w = Radio(lua_mod, sd)
    w.load_widget("/WIDGETS/UIBlocks/main.lua", 480, 320, full=True)
    w.tap("Battery")
    check("full screen widget takes taps", "UIBlocks widget" in w.lines() and "Battery" in w.lines()
          and w.lines().count("Battery") == 2)


def main():
    try:
        from lupa import lua52, lua53
    except ImportError:
        print("needs lupa: pip install lupa")
        return 1
    for mod in (lua52, lua53):
        print("==", mod.__name__.split(".")[-1])
        with tempfile.TemporaryDirectory() as out:
            scenario(mod, sd_card(out))
    print("FAILED: %d" % failures if failures else "All block tests passed.")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
