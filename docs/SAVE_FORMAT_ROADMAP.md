# What could come next

| Work | Why, and what is missing |
|---|---|
| Load results in emulators | PCSX2 folder cards, MAX files, Dolphin `.gcs`, mGBA and Gambatte clocks first. Needs only test saves made in homebrew. |
| Compare new formats with real files | MiSTer Game Boy, GBA, WonderSwan, Neo Geo and PC Engine saves, and Nexus `.dcm`. |
| Write CodeBreaker and SharkPort PS2 files | The layouts are known from reading. A checked writer is missing. `.psu` covers the need. |
| RetroArch saves packed with Zstandard | Optional in newer RetroArch builds. Needs a Zstandard unpacker. |
| N64DD disk saves | Mupen64Plus writes whole disks (`.ndr`, `.d6r`) or RAM only (`.ram`). Not compared in detail. |
| Translate HuC-3 clocks | SameBoy, mGBA, FlashGBX and MiSTer each have a layout. The data is already kept. |

## Looked at and left out

| Platform | Reason |
|---|---|
| TIC-80, PICO-8, Arduboy, Uzebox | Each has one emulator family and one layout, so there is nothing to convert to. |
| N-Gage, J2ME phones | Saves are a folder of app files, or a record store that each emulator keeps in its own way. No shared layout was confirmed. |
| Supervision, Gamate, Game.com and similar | No battery saves, or no emulator format was confirmed. |
| Arcade games in general | MAME and FinalBurn Neo keep each board’s memory in its own layout. Only Neo Geo is handled. |
| Home computers | Saves are on disk or tape images, which belong to disk tools. MSX PAC memory is supported. |
| Retro Freak | No public description was found. |
| PS5, Xbox One and newer | Encrypted for one account, with no documented way to open them. |
