"""Installs the gallery on a radio's SD card: python install.py E:/"""
import pathlib
import shutil
import sys

ROOT = pathlib.Path(__file__).resolve().parent


def main():
    if len(sys.argv) != 2:
        print(__doc__)
        return 1
    sd = pathlib.Path(sys.argv[1])
    if not (sd / "RADIO").is_dir():
        print("%s doesn't look like an EdgeTX SD card (no RADIO folder)" % sd)
        return 1
    tools = sd / "SCRIPTS/TOOLS"
    (tools / "UIGALLERY").mkdir(parents=True, exist_ok=True)
    shutil.copy(ROOT / "gallery/SCRIPTS/TOOLS/uigallery.lua", tools / "uigallery.lua")
    shutil.copy(ROOT / "blocks/blocks.lua", tools / "UIGALLERY/blocks.lua")
    widget = sd / "WIDGETS/UIBlocks"
    widget.mkdir(parents=True, exist_ok=True)
    shutil.copy(ROOT / "gallery/WIDGETS/UIBlocks/main.lua", widget / "main.lua")
    shutil.copy(ROOT / "blocks/blocks.lua", widget / "blocks.lua")
    for old in [tools / "uigallery.luac", tools / "UIGALLERY/blocks.luac", widget / "main.luac", widget / "blocks.luac"]:
        old.unlink(missing_ok=True)  # EdgeTX would run a stale compiled copy
    print("installed: SYS > Tools > UI blocks, and the UIBlocks widget")
    return 0


if __name__ == "__main__":
    sys.exit(main())
