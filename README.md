<p align="center"><img src="docs/logo.svg" width="128" alt="SaveSwap logo"></p>

# SaveSwap

Converts and edits game saves for 40 consoles and handhelds: emulator saves, cartridge dumps, memory cards, flash carts and official re-releases. It reads what is inside a file, then offers only the formats that the same console uses. It runs offline and never changes the file you open.

## Use it

Build it first (see [Build](#build)). The results go in `dist`.

- **Mac app:** `dist/SaveSwap.app`. Open it, then drop a save on the window.
- **Any computer:** open `dist/SaveSwap.html` in a current browser. It is one file and needs no internet.

| Tab | What it does |
|---|---|
| Convert | Detects the console and format, then writes the format you pick. If several consoles share the same kind of file, it asks. |
| Saves | Lists the saves on a PS1, PS2 or GameCube card, a VMU, a Controller Pak, or Saturn and Sega CD memory. Export, delete, or add saves from other files. |
| Edit | Hex editor with undo, find and go to offset. Tools: find every match (text, hex, numbers), compare two saves, write numbers, patches, checksums, fill, XOR, resize, byte swapping, and checksum repair for PS1 and GameCube cards. |
| Formats | Every format by console. The same list is in [docs/FORMATS.md](docs/FORMATS.md), with byte order, limits and sources. |

Some formats need a second file, such as the game's ROM or a PSP key. Open the files together or add them when the app asks. A zip with saves in it opens directly. 3DS, Wii U, Switch, PS3 and Xbox saves are folders: drop the whole folder, or use Open folder.

Keep a backup of any save before you replace it. Emulators find a save by name, so name the new file like your ROM.

## Limits

- Not every format has been tested with real saves. [docs/FORMATS.md](docs/FORMATS.md) says which ones have.
- PS3 and some PSP saves need the game's own key, which is not included.
- Original Xbox disk images and Xbox 360 packages can be read but not written.

## Build

Needs Node 22 or later. There is nothing to install.

```
npm test         # run the tests
npm run build    # dist/SaveSwap.html
npm run mac      # the Mac app (needs the Xcode command line tools)
npm run docs     # regenerate docs/FORMATS.md
```

## Add a format

Add one entry to its console in `src/core/systems.js` (or `systems-more.js` for the smaller consoles): a name, extensions, the parts it holds, and `detect`, `read` and `write`. The app, the tests and the format list all read from there.
