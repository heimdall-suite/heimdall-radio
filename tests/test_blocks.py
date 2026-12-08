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
    (sd / "SCRIPTS/TOOLS/UIGALLERY").mkdir(parents=True, exist_ok=True)
    shutil.copy(ROOT / "blocks/blocks.lua", sd / "SCRIPTS/TOOLS/UIGALLERY/blocks.lua")
    return sd


def scenario(lua_mod, sd):
    r = Radio(lua_mod, sd)
    r.load_tool("/SCRIPTS/TOOLS/uigallery.lua")
    check("title and menu", "UI blocks v1" in r.lines() and "List and editing" in r.lines())
    check("first row selected", r.selected() == "List and editing")

    # Keys: the roller moves, ENTER opens, EXIT backs out.
    r.key("NEXT")
    check("roller moves the selection", r.selected() == "Buttons, progress, dialog")
    r.key("PREV")
    r.key("ENTER")
    check("ENTER opens", "List and editing" in r.lines() and "number" in r.lines())

    # List: scrolls with the roller and by dragging.
    r.key("NEXT", 11)
    check("roller scrolls to the end", r.selected() == "row 12" and "number" not in r.lines())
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

    # Choice list: keys and taps, cancel outside.
    r.tap("choice")
    check("the choice list opens on the current one", r.selected() == "hold" or "now" in r.lines())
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
    check("EXIT closes the list, not the screen", "number" in r.lines() and "now" not in r.lines())

    # Back by "<", then the other screen.
    r.tap("<")
    check("< backs out", "Buttons, progress, dialog" in r.lines())
    r.tap("Buttons, progress, dialog")
    r.tap("Toast")
    check("a button", "A toast, for 3 s" in r.lines())
    r.tap("Dialog")
    check("a dialog opens", "A question?" in r.lines())
    r.tap("Toast")
    check("nothing behind a dialog takes taps", "A question?" in r.lines())
    r.key("EXIT")
    check("EXIT closes the dialog, not the screen", "A question?" not in r.lines() and "Dialog" in r.lines())
    r.tap("Dialog")
    r.key("NEXT")
    r.key("PREV")
    r.key("ENTER")
    check("ENTER picks a button", "Yes" in r.lines() and "A question?" not in r.lines())
    r.key("EXIT")
    r.key("EXIT")
    check("EXIT from the menu leaves", r.left)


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
