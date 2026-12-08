# heimdall-radio

Shared EdgeTX Lua for the Heimdall Suite's radio scripts: the parts that
belong to no single product.

- **UI blocks** for colour radios (GX15 first): screen, list, rows,
  stepper, choice list, dialog, buttons. A product's screens are put
  together from them, so Helm's and the module's look and work alike.
- **A fake EdgeTX** for testing scripts on the PC.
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
