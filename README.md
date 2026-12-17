<h1><picture><source media="(prefers-color-scheme: dark)" srcset="docs/title-dark.svg"><img src="docs/title-light.svg" width="620" alt="SaveSwap"></picture></h1>

Converts and edits game saves for 42 consoles and handhelds: emulator saves, cartridge dumps, memory cards, flash carts and official re-releases. It reads what is inside a file, then offers only the formats that the same console uses. It runs offline and never changes the file you open.

## Use it

Download it from [Releases](https://github.com/DrRetroMod/SaveSwap/releases/latest).

- **Mac app** (macOS 13 or later): unzip it, open it, then drop a save on the window. It is not notarized by Apple, so the first time macOS blocks it: go to System Settings, Privacy & Security, and choose Open Anyway.
- **Windows** (10 or later, 64-bit): unzip it anywhere and run `SaveSwap.exe`. It is not signed, so Windows may show a warning first: choose More info, then Run anyway.
- **Linux** (64-bit Intel or AMD): install the `.deb`, or unpack the `.tar.gz` and run `SaveSwap`. Its `README.txt` covers the sandbox message some systems show.
- **Android** (8.0 or later): open the `.apk` and allow installing from that source. The app has no internet access.
- **Any computer:** download the `.html` file and open it in a current browser. It is one file and needs no internet.

| Tab | What it does |
|---|---|
| Convert | Detects the console and format, then writes the format you pick. If several consoles share the same kind of file, it asks. Every result is opened again and compared, and you can save a report with checksums. Open several saves to convert them together. |
| Saves | Lists the saves on a PS1, PS2 or GameCube card, a VMU, a Controller Pak, or Saturn and Sega CD memory. Export, delete, or add saves from other files. |
| Edit | Hex editor with undo, find and go to offset. Tools: find every match (text, hex, numbers), compare two saves, write numbers, patches, checksums, fill, XOR, resize, byte swapping, and checksum repair for PS1 and GameCube cards. |
| Formats | Every format by console. The same list is in [docs/FORMATS.md](docs/FORMATS.md), with byte order, limits and sources, and links to the detailed tables. |

Some formats need a second file, such as the game's ROM or a PSP key. Open the files together or add them when the app asks. A zip with saves in it opens directly. 3DS, Wii U, Switch, PS3, PS4, PS Vita and Xbox saves are folders: drop the whole folder, or use Open folder.

Keep a backup of any save before you replace it. Emulators find a save by name, so name the new file like your ROM.

## Limits

- Not every format has been tested with real saves. [docs/FORMATS.md](docs/FORMATS.md) says which ones have.
- PS Vita, PS4 and Switch saves must be decrypted on the console first.
- PS3 and some PSP saves need the game's own key, which is not included.
- Original Xbox disk images and Xbox 360 packages can be read but not written.

## Build

Needs Node 22 or later. There is nothing to install.

```
npm test         # run the tests
npm run build    # dist/SaveSwap.html
npm run mac      # the Mac app (needs the Xcode command line tools)
npm run android  # the Android app (needs a JDK and the Android SDK)
npm run desktop  # the Windows and Linux apps (downloads Electron once, about 280 MB)
npm run docs     # regenerate the pages in docs/
```

## Add a format

Add one entry to its console in `src/core/systems.js` (or `systems-more.js` for the smaller consoles): a name, extensions, the parts it holds, and `detect`, `read` and `write`. The app, the tests and the format list all read from there. Add a made-up sample in `test/formats.test.mjs` if the console has none, and note your source in `docs/evidence.mjs`.
