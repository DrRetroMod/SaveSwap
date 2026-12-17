# Known limits

## Tested less than it could be

- No converted file was loaded in an emulator or on a console in this project. Every result is opened again by the app and compared, which finds writing mistakes but not a wrong idea of the format.
- 112 of 174 formats were only tested with made-up saves. [SAVE_FORMAT_COVERAGE.md](SAVE_FORMAT_COVERAGE.md) shows which.

## Detection

- Many raw saves have no mark at all. For these the app asks for the console. It never guesses from the extension alone.
- A Genesis 8-bit save does not say which chip the game has. Files under 512 bytes are treated as EEPROM.
- MiSTer’s HuC-3 clock looks like its normal clock block. The app reads it as a normal one.

## Clocks

- Gambatte’s clock file has no stop flag, overflow flag or latched copy. The app tells you when a save loses one.
- MiSTer uses local time. The app uses this computer’s time zone, so convert on a computer in the same zone as the MiSTer.
- HuC-3 and TAMA5 clocks are kept but not translated between emulators.

## Only read

- **Microsoft Xbox 360, Xbox 360 save package:** An Xbox 360 only accepts saves signed with a console’s private key, so this app can only read these.
- **NEC PC Engine / TurboGrafx-16, with CD, Wii Virtual Console:** A Wii only accepts saves signed by a Wii, so this app can only read these.
- **Nintendo 64, Wii Virtual Console:** A Wii only accepts saves signed by a Wii, so this app can only read these.
- **Nintendo DS, No$GBA:** No$GBA also loads raw saves, so convert to Raw save instead.
- **Nintendo DS, Action Replay DS:** The header ties each file to one game, so this app can only read it.
- **Nintendo Entertainment System (NES) / Famicom, Wii Virtual Console:** A Wii only accepts saves signed by a Wii, so this app can only read these.
- **Nintendo Game Boy Advance, Old VBA-Next / gpSP combined save:** Current cores load the raw save, so there is no reason to write this one.
- **Nintendo Game Boy Advance, GameShark SP:** Parts of this header are undocumented, so this app can only read it.
- **Nintendo Super NES (SNES) / Super Famicom, Wii Virtual Console:** A Wii only accepts saves signed by a Wii, so this app can only read these.
- **Nintendo Wii, Wii SD card save:** A Wii only accepts saves signed by a Wii, so this app can only read these.
- **Sega Genesis / Mega Drive / 32X, Wii Virtual Console:** A Wii only accepts saves signed by a Wii, so this app can only read these.
- **Sega Master System / Game Gear, Wii Virtual Console:** A Wii only accepts saves signed by a Wii, so this app can only read these.
- **Sega Saturn, Saroo per-game memory:** Saroo ties each game’s slot to its disc, so this app only reads this file. Saroo can copy saves in from SS_MEMS.BIN.
- **SNK Neo Geo (AES, CD, MVS), FinalBurn Neo memory card:** FinalBurn Neo also opens the plain memory card file. Use that one.
- **Sony PlayStation 2, CodeBreaker:** Use the EMS .psu save instead. Save managers on the PS2 and PCSX2 read it.
- **Sony PlayStation 2, SharkPort / X-Port:** Use the EMS .psu save instead. Save managers on the PS2 and PCSX2 read it.

## Protected saves

- PS Vita, PS4 and Switch saves must be decrypted on the console first. PS5, Xbox One and newer are not supported.
- These can use console keys, which do not come with the app: NEC PC Engine / TurboGrafx-16, with CD “Wii Virtual Console”, Nintendo 64 “Wii Virtual Console”, Nintendo Entertainment System (NES) / Famicom “Wii Virtual Console”, Nintendo Super NES (SNES) / Super Famicom “Wii Virtual Console”, Nintendo Wii “Wii SD card save”, Sega Genesis / Mega Drive / 32X “Wii Virtual Console”, Sega Master System / Game Gear “Wii Virtual Console”, Sony PlayStation “PSP / Vita virtual card”, Sony PlayStation “PS3 single save”, Sony PlayStation “PocketStation for PS Vita”, Sony PlayStation 2 “PS3 single save”, Sony PlayStation 2 “CodeBreaker”, Sony PlayStation 3 “PS3 save (protected)”, Sony PlayStation Portable (PSP) “Encrypted save (as on the console)”. [FORMATS.md](FORMATS.md#formats-that-can-use-console-keys) says what works without them.
- Without console keys, `.vmp` and `.psv` files are written without a signature. A console refuses them until they are signed, for example with Apollo Save Tool.
- PS3 and many PSP saves also need the game’s own key.

## Other

- Action Replay MAX files do not keep dates and attributes.
- A FinalBurn Neo `.fs` can only be written over the header of a file the emulator made for that game.
- A zip or save that unpacks to more than 512 MB is refused.
- Deleted PlayStation and PlayStation 2 saves are named but not restored.
- Save states: see “What an extension tells you” in [FORMATS.md](FORMATS.md). States from PCSX2, BizHawk, Dolphin, PPSSPP and VisualBoyAdvance are named and refused.
