# Which format converts to which

Generated with `npm run docs` from the app’s own format list and `docs/evidence.mjs`. Do not edit by hand.

Saves only move between formats of one console, and only if the target can hold something the save has. When part of a save does not fit, the app says which part. “Kept” means the saved data is the same after the file is opened again. It is a check of the file, not a promise that an emulator will load it.

## 3DO Interactive Multiplayer

| From | Can become | May lose |
|---|---|---|
| Console memory (NVRAM) | Nothing else | Nothing |

## Atari 2600

| From | Can become | May lose |
|---|---|---|
| SaveKey / AtariVox memory | Nothing else | Nothing |

## Atari 7800

| From | Can become | May lose |
|---|---|---|
| High Score Cartridge | Nothing else | Nothing |
| SaveKey / AtariVox memory | Nothing else | Nothing |

## Atari Jaguar / Jaguar CD

| From | Can become | May lose |
|---|---|---|
| Cartridge EEPROM | RetroArch save, RetroArch CD save | Nothing |
| RetroArch save | Cartridge EEPROM, RetroArch CD save | CD EEPROM (Cartridge EEPROM) |
| RetroArch CD save | Cartridge EEPROM, RetroArch save, Memory Track | Cartridge EEPROM (Memory Track); CD EEPROM (Cartridge EEPROM, Memory Track); Memory Track (Cartridge EEPROM, RetroArch save) |
| Memory Track | RetroArch CD save | Nothing |

## Atari Lynx

| From | Can become | May lose |
|---|---|---|
| EEPROM | Nothing else | Nothing |

## Bandai WonderSwan / Color, Benesse Pocket Challenge V2

| From | Can become | May lose |
|---|---|---|
| Raw save | MiSTer | Nothing |
| ares clock file | MiSTer | Nothing |
| MiSTer | Raw save, ares clock file | Cartridge save (ares clock file); Real-time clock (Raw save) |

## Benesse Pocket Challenge W

| From | Can become | May lose |
|---|---|---|
| Raw save | Nothing else | Nothing |

## Casio Loopy

| From | Can become | May lose |
|---|---|---|
| Raw save | Nothing else | Nothing |

## Funtech Super A’Can

| From | Can become | May lose |
|---|---|---|
| Raw save | Nothing else | Nothing |

## LeapFrog Leapster

| From | Can become | May lose |
|---|---|---|
| EEPROM | Nothing else | Nothing |
| Flash | Nothing else | Nothing |

## Microsoft Xbox

| From | Can become | May lose |
|---|---|---|
| UDATA folder | Nothing else | Nothing |

## Microsoft Xbox 360

| From | Can become | May lose |
|---|---|---|
| Xbox 360 save package | Files inside, Xenia folders | Nothing |
| Files inside | Xenia folders | Nothing |
| Xenia folders | Files inside | Nothing |

## MSX computers with PAC / FM-PAC

| From | Can become | May lose |
|---|---|---|
| PAC file with header | Raw PAC memory | Nothing |
| Raw PAC memory | PAC file with header | Nothing |

## NEC PC Engine / TurboGrafx-16, with CD

| From | Can become | May lose |
|---|---|---|
| Backup RAM (2 KB) | MiSTer with Memory Base 128 | Nothing |
| Wii Virtual Console | Backup RAM (2 KB), MiSTer with Memory Base 128 | Nothing |
| MiSTer with Memory Base 128 | Backup RAM (2 KB), Memory Base 128 alone | Backup RAM (Memory Base 128 alone); Memory Base 128 (Backup RAM (2 KB)) |
| Memory Base 128 alone | MiSTer with Memory Base 128 | Nothing |

## NEC PC-FX

| From | Can become | May lose |
|---|---|---|
| Internal memory + cartridge | Internal memory only, FX-BMP cartridge only | Internal memory (FX-BMP cartridge only); FX-BMP cartridge (Internal memory only) |
| Internal memory only | Internal memory + cartridge | Nothing |
| FX-BMP cartridge only | Internal memory + cartridge | Nothing |

## Nintendo 3DS / 2DS

| From | Can become | May lose |
|---|---|---|
| Save files (Checkpoint, JKSM) | Azahar and Citra folders | Nothing |
| Azahar and Citra folders | Save files (Checkpoint, JKSM) | Nothing |

## Nintendo 64

| From | Can become | May lose |
|---|---|---|
| RetroArch combined save | EEPROM, SRAM, emulator byte order, SRAM, cartridge byte order, FlashRAM, emulator byte order, FlashRAM, cartridge byte order, Controller Pak, Four Controller Paks in one file, MiSTer Controller Pak, DexDrive, Nintendo Switch Online | EEPROM (SRAM, emulator byte order, SRAM, cartridge byte order, FlashRAM, emulator byte order, FlashRAM, cartridge byte order, Controller Pak, Four Controller Paks in one file, MiSTer Controller Pak, DexDrive); Controller Pak 1 (EEPROM, SRAM, emulator byte order, SRAM, cartridge byte order, FlashRAM, emulator byte order, FlashRAM, cartridge byte order, Nintendo Switch Online); Controller Pak 2 (EEPROM, SRAM, emulator byte order, SRAM, cartridge byte order, FlashRAM, emulator byte order, FlashRAM, cartridge byte order, Nintendo Switch Online); Controller Pak 3 (EEPROM, SRAM, emulator byte order, SRAM, cartridge byte order, FlashRAM, emulator byte order, FlashRAM, cartridge byte order, Nintendo Switch Online); Controller Pak 4 (EEPROM, SRAM, emulator byte order, SRAM, cartridge byte order, FlashRAM, emulator byte order, FlashRAM, cartridge byte order, Nintendo Switch Online); SRAM (EEPROM, FlashRAM, emulator byte order, FlashRAM, cartridge byte order, Controller Pak, Four Controller Paks in one file, MiSTer Controller Pak, DexDrive); FlashRAM (EEPROM, SRAM, emulator byte order, SRAM, cartridge byte order, Controller Pak, Four Controller Paks in one file, MiSTer Controller Pak, DexDrive) |
| EEPROM | RetroArch combined save, Nintendo Switch Online | Nothing |
| SRAM, emulator byte order | RetroArch combined save, SRAM, cartridge byte order, Nintendo Switch Online | Nothing |
| SRAM, cartridge byte order | RetroArch combined save, SRAM, emulator byte order, Nintendo Switch Online | Nothing |
| FlashRAM, emulator byte order | RetroArch combined save, FlashRAM, cartridge byte order, Nintendo Switch Online | Nothing |
| FlashRAM, cartridge byte order | RetroArch combined save, FlashRAM, emulator byte order, Nintendo Switch Online | Nothing |
| Controller Pak | RetroArch combined save, Four Controller Paks in one file, MiSTer Controller Pak, DexDrive | Nothing |
| Four Controller Paks in one file | RetroArch combined save, Controller Pak, MiSTer Controller Pak, DexDrive | Nothing |
| MiSTer Controller Pak | RetroArch combined save, Controller Pak, Four Controller Paks in one file, DexDrive | Nothing |
| DexDrive | RetroArch combined save, Controller Pak, Four Controller Paks in one file, MiSTer Controller Pak | Nothing |
| Nintendo Switch Online | RetroArch combined save, EEPROM, SRAM, emulator byte order, SRAM, cartridge byte order, FlashRAM, emulator byte order, FlashRAM, cartridge byte order | EEPROM (SRAM, emulator byte order, SRAM, cartridge byte order, FlashRAM, emulator byte order, FlashRAM, cartridge byte order); SRAM (EEPROM, FlashRAM, emulator byte order, FlashRAM, cartridge byte order); FlashRAM (EEPROM, SRAM, emulator byte order, SRAM, cartridge byte order) |
| Wii Virtual Console | RetroArch combined save, EEPROM, SRAM, emulator byte order, SRAM, cartridge byte order, FlashRAM, emulator byte order, FlashRAM, cartridge byte order, Nintendo Switch Online | EEPROM (SRAM, emulator byte order, SRAM, cartridge byte order, FlashRAM, emulator byte order, FlashRAM, cartridge byte order); SRAM (EEPROM, FlashRAM, emulator byte order, FlashRAM, cartridge byte order); FlashRAM (EEPROM, SRAM, emulator byte order, SRAM, cartridge byte order) |

## Nintendo DS

| From | Can become | May lose |
|---|---|---|
| Raw save | DeSmuME | Nothing |
| DeSmuME | Raw save | Nothing |
| No$GBA | Raw save, DeSmuME | Nothing |
| Action Replay DS | Raw save, DeSmuME | Nothing |

## Nintendo Entertainment System (NES) / Famicom

| From | Can become | May lose |
|---|---|---|
| Raw battery save | MiSTer, Nintendo Switch Online / NES Classic, PocketNES (GBA), Neon64 (N64), EverDrive 64 NES emulator, RetroN 5 | Nothing |
| Cartridge EEPROM | Nothing else | Nothing |
| MiSTer | Raw battery save, Nintendo Switch Online / NES Classic, PocketNES (GBA), Neon64 (N64), EverDrive 64 NES emulator, RetroN 5 | Nothing |
| Nintendo Switch Online / NES Classic | Raw battery save, MiSTer, PocketNES (GBA), Neon64 (N64), EverDrive 64 NES emulator, RetroN 5 | Nothing |
| Wii Virtual Console | Raw battery save, MiSTer, Nintendo Switch Online / NES Classic, PocketNES (GBA), Neon64 (N64), EverDrive 64 NES emulator, RetroN 5 | Nothing |
| PocketNES (GBA) | Raw battery save, MiSTer, Nintendo Switch Online / NES Classic, Neon64 (N64), EverDrive 64 NES emulator, RetroN 5 | Nothing |
| Neon64 (N64) | Raw battery save, MiSTer, Nintendo Switch Online / NES Classic, PocketNES (GBA), EverDrive 64 NES emulator, RetroN 5 | Nothing |
| EverDrive 64 NES emulator | Raw battery save, MiSTer, Nintendo Switch Online / NES Classic, PocketNES (GBA), Neon64 (N64), RetroN 5 | Nothing |
| RetroN 5 | Raw battery save, MiSTer, Nintendo Switch Online / NES Classic, PocketNES (GBA), Neon64 (N64), EverDrive 64 NES emulator | Nothing |

## Nintendo Famicom Disk System

| From | Can become | May lose |
|---|---|---|
| Disk image, no header | Disk image with fwNES header, Disk changes, as an IPS patch, Disk changes, as a UPS patch | Nothing |
| Disk image with fwNES header | Disk image, no header, Disk changes, as an IPS patch, Disk changes, as a UPS patch | Nothing |
| Disk changes, as an IPS patch | Disk image, no header, Disk image with fwNES header, Disk changes, as a UPS patch | Nothing |
| Disk changes, as a UPS patch | Disk image, no header, Disk image with fwNES header, Disk changes, as an IPS patch | Nothing |

## Nintendo Game Boy / Game Boy Color

| From | Can become | May lose |
|---|---|---|
| Raw battery save (no clock) | Battery save + 48-byte clock, Battery save + 44-byte clock, MiSTer save with clock, Battery save + other clock data, Nintendo Switch Online, Goomba (GBA), GB64 (N64), RetroN 5 | Nothing |
| Battery save + 48-byte clock | Raw battery save (no clock), Battery save + 44-byte clock, RetroArch clock file, Gambatte clock file, Mesen clock file, ares clock file, MiSTer save with clock, Battery save + other clock data, Nintendo Switch Online, Goomba (GBA), GB64 (N64), RetroN 5 | Battery save (RetroArch clock file, Gambatte clock file, Mesen clock file, ares clock file); Real-time clock (Raw battery save (no clock), Battery save + other clock data, Nintendo Switch Online, Goomba (GBA), GB64 (N64), RetroN 5) |
| Battery save + 44-byte clock | Raw battery save (no clock), Battery save + 48-byte clock, RetroArch clock file, Gambatte clock file, Mesen clock file, ares clock file, MiSTer save with clock, Battery save + other clock data, Nintendo Switch Online, Goomba (GBA), GB64 (N64), RetroN 5 | Battery save (RetroArch clock file, Gambatte clock file, Mesen clock file, ares clock file); Real-time clock (Raw battery save (no clock), Battery save + other clock data, Nintendo Switch Online, Goomba (GBA), GB64 (N64), RetroN 5) |
| RetroArch clock file | Battery save + 48-byte clock, Battery save + 44-byte clock, Gambatte clock file, Mesen clock file, ares clock file, MiSTer save with clock | Nothing |
| Gambatte clock file | Battery save + 48-byte clock, Battery save + 44-byte clock, RetroArch clock file, Mesen clock file, ares clock file, MiSTer save with clock | Nothing |
| Mesen clock file | Battery save + 48-byte clock, Battery save + 44-byte clock, RetroArch clock file, Gambatte clock file, ares clock file, MiSTer save with clock | Nothing |
| ares clock file | Battery save + 48-byte clock, Battery save + 44-byte clock, RetroArch clock file, Gambatte clock file, Mesen clock file, MiSTer save with clock | Nothing |
| MiSTer save with clock | Raw battery save (no clock), Battery save + 48-byte clock, Battery save + 44-byte clock, RetroArch clock file, Gambatte clock file, Mesen clock file, ares clock file, Battery save + other clock data, Nintendo Switch Online, Goomba (GBA), GB64 (N64), RetroN 5 | Battery save (RetroArch clock file, Gambatte clock file, Mesen clock file, ares clock file); Real-time clock (Raw battery save (no clock), Battery save + other clock data, Nintendo Switch Online, Goomba (GBA), GB64 (N64), RetroN 5) |
| Battery save + other clock data | Raw battery save (no clock), Battery save + 48-byte clock, Battery save + 44-byte clock, MiSTer save with clock, Nintendo Switch Online, Goomba (GBA), GB64 (N64), RetroN 5 | Other clock data (all) |
| Nintendo Switch Online | Raw battery save (no clock), Battery save + 48-byte clock, Battery save + 44-byte clock, MiSTer save with clock, Battery save + other clock data, Goomba (GBA), GB64 (N64), RetroN 5 | Nothing |
| Goomba (GBA) | Raw battery save (no clock), Battery save + 48-byte clock, Battery save + 44-byte clock, MiSTer save with clock, Battery save + other clock data, Nintendo Switch Online, GB64 (N64), RetroN 5 | Nothing |
| GB64 (N64) | Raw battery save (no clock), Battery save + 48-byte clock, Battery save + 44-byte clock, MiSTer save with clock, Battery save + other clock data, Nintendo Switch Online, Goomba (GBA), RetroN 5 | Nothing |
| Save state | Raw battery save (no clock), Battery save + 48-byte clock, Battery save + 44-byte clock, MiSTer save with clock, Battery save + other clock data, Nintendo Switch Online, Goomba (GBA), GB64 (N64), RetroN 5 | Nothing |
| RetroN 5 | Raw battery save (no clock), Battery save + 48-byte clock, Battery save + 44-byte clock, MiSTer save with clock, Battery save + other clock data, Nintendo Switch Online, Goomba (GBA), GB64 (N64) | Nothing |

## Nintendo Game Boy Advance

| From | Can become | May lose |
|---|---|---|
| Raw cartridge save | mGBA save + clock, MiSTer, GameShark / SharkPort, Nintendo Switch Online, RetroN 5 | Nothing |
| Mesen clock file | mGBA save + clock, MiSTer | Nothing |
| mGBA save + clock | Raw cartridge save, Mesen clock file, MiSTer, GameShark / SharkPort, Nintendo Switch Online, RetroN 5 | Cartridge save (Mesen clock file); Real-time clock (Raw cartridge save, GameShark / SharkPort, Nintendo Switch Online, RetroN 5) |
| Old VBA-Next / gpSP combined save | Raw cartridge save, mGBA save + clock, MiSTer, GameShark / SharkPort, Nintendo Switch Online, RetroN 5 | Nothing |
| MiSTer | Raw cartridge save, Mesen clock file, mGBA save + clock, GameShark / SharkPort, Nintendo Switch Online, RetroN 5 | Cartridge save (Mesen clock file); Real-time clock (Raw cartridge save, GameShark / SharkPort, Nintendo Switch Online, RetroN 5) |
| GameShark / SharkPort | Raw cartridge save, mGBA save + clock, MiSTer, Nintendo Switch Online, RetroN 5 | Nothing |
| GameShark SP | Raw cartridge save, mGBA save + clock, MiSTer, GameShark / SharkPort, Nintendo Switch Online, RetroN 5 | Nothing |
| Save state | Raw cartridge save, mGBA save + clock, MiSTer, GameShark / SharkPort, Nintendo Switch Online, RetroN 5 | Nothing |
| Nintendo Switch Online | Raw cartridge save, mGBA save + clock, MiSTer, GameShark / SharkPort, RetroN 5 | Nothing |
| RetroN 5 | Raw cartridge save, mGBA save + clock, MiSTer, GameShark / SharkPort, Nintendo Switch Online | Nothing |

## Nintendo GameCube

| From | Can become | May lose |
|---|---|---|
| Memory card image | GCI single save, GameShark, MaxDrive / Action Replay | Nothing |
| GCI single save | Memory card image, GameShark, MaxDrive / Action Replay | Nothing |
| GameShark | Memory card image, GCI single save, MaxDrive / Action Replay | Nothing |
| MaxDrive / Action Replay | Memory card image, GCI single save, GameShark | Nothing |

## Nintendo Pokémon mini

| From | Can become | May lose |
|---|---|---|
| EEPROM | Nothing else | Nothing |

## Nintendo Super NES (SNES) / Super Famicom

| From | Can become | May lose |
|---|---|---|
| Raw battery save | Nintendo Switch Online, SNES Classic Edition, RetroN 5 | Nothing |
| Snes9x clock file | bsnes and ares clock file | Nothing |
| bsnes and ares clock file | Snes9x clock file | Nothing |
| Nintendo Switch Online | Raw battery save, SNES Classic Edition, RetroN 5 | Nothing |
| SNES Classic Edition | Raw battery save, Nintendo Switch Online, RetroN 5 | Nothing |
| Wii Virtual Console | Raw battery save, Nintendo Switch Online, SNES Classic Edition, RetroN 5 | Nothing |
| Save state | Raw battery save, Nintendo Switch Online, SNES Classic Edition, RetroN 5 | Nothing |
| RetroN 5 | Raw battery save, Nintendo Switch Online, SNES Classic Edition | Nothing |

## Nintendo Switch

| From | Can become | May lose |
|---|---|---|
| Save files (JKSV, Checkpoint) | Ryujinx save folder, Eden, Citron and yuzu folders | Nothing |
| Ryujinx save folder | Save files (JKSV, Checkpoint), Eden, Citron and yuzu folders | Nothing |
| Eden, Citron and yuzu folders | Save files (JKSV, Checkpoint), Ryujinx save folder | Nothing |

## Nintendo Virtual Boy

| From | Can become | May lose |
|---|---|---|
| Raw battery save | Nothing else | Nothing |

## Nintendo Wii

| From | Can become | May lose |
|---|---|---|
| Wii SD card save | Files inside, as a .zip | Nothing |

## Nintendo Wii U

| From | Can become | May lose |
|---|---|---|
| Save files (common and account folders) | SaveMii backup, Cemu folders | Nothing |
| SaveMii backup | Save files (common and account folders), Cemu folders | Nothing |
| Cemu folders | Save files (common and account folders), SaveMii backup | Nothing |

## Sega CD / Mega-CD

| From | Can become | May lose |
|---|---|---|
| Internal memory | MiSTer, PicoDrive with RAM cartridge, Mega SD | Nothing |
| RAM cartridge | MiSTer, PicoDrive with RAM cartridge, Mega SD | Nothing |
| MiSTer | Internal memory, RAM cartridge, PicoDrive with RAM cartridge, Mega SD | Internal memory (RAM cartridge); RAM cartridge (Internal memory) |
| PicoDrive with RAM cartridge | Internal memory, RAM cartridge, MiSTer, Mega SD | Internal memory (RAM cartridge); RAM cartridge (Internal memory) |
| Mega SD | Internal memory, RAM cartridge, MiSTer, PicoDrive with RAM cartridge | Internal memory (RAM cartridge); RAM cartridge (Internal memory) |

## Sega Dreamcast

| From | Can become | May lose |
|---|---|---|
| VMU image | Nexus DCM card image, Nexus DCI single save, VMS + VMI pair | Nothing |
| Nexus DCM card image | VMU image, Nexus DCI single save, VMS + VMI pair | Nothing |
| Nexus DCI single save | VMU image, Nexus DCM card image, VMS + VMI pair | Nothing |
| VMS + VMI pair | VMU image, Nexus DCM card image, Nexus DCI single save | Nothing |

## Sega Genesis / Mega Drive / 32X

| From | Can become | May lose |
|---|---|---|
| Raw save, 16-bit layout | MiSTer, Mega SD, Raw save, 8-bit layout, Nintendo Switch Online | Nothing |
| MiSTer | Raw save, 16-bit layout, Mega SD, Raw save, 8-bit layout, Nintendo Switch Online | Nothing |
| Mega SD | Raw save, 16-bit layout, MiSTer, Raw save, 8-bit layout, Nintendo Switch Online | Nothing |
| Raw save, 8-bit layout | Raw save, 16-bit layout, MiSTer, Mega SD, Nintendo Switch Online | Nothing |
| Nintendo Switch Online | Raw save, 16-bit layout, MiSTer, Mega SD, Raw save, 8-bit layout | Nothing |
| Wii Virtual Console | Raw save, 16-bit layout, MiSTer, Mega SD, Raw save, 8-bit layout, Nintendo Switch Online | Nothing |

## Sega Master System / Game Gear

| From | Can become | May lose |
|---|---|---|
| Raw battery save | MiSTer, SMS Advance (GBA), Mega SD, RetroN 5 | Nothing |
| MiSTer | Raw battery save, SMS Advance (GBA), Mega SD, RetroN 5 | Nothing |
| Wii Virtual Console | Raw battery save, MiSTer, SMS Advance (GBA), Mega SD, RetroN 5 | Nothing |
| SMS Advance (GBA) | Raw battery save, MiSTer, Mega SD, RetroN 5 | Nothing |
| Mega SD | Raw battery save, MiSTer, SMS Advance (GBA), RetroN 5 | Nothing |
| RetroN 5 | Raw battery save, MiSTer, SMS Advance (GBA), Mega SD | Nothing |

## Sega Saturn

| From | Can become | May lose |
|---|---|---|
| Internal memory, raw | Internal memory, 16-bit layout, YabaSanshiro, MiSTer, BUP single save, Saroo cartridge memory | Nothing |
| Internal memory, 16-bit layout | Internal memory, raw, YabaSanshiro, MiSTer, BUP single save, Saroo cartridge memory | Nothing |
| YabaSanshiro | Internal memory, raw, Internal memory, 16-bit layout, MiSTer, BUP single save, Saroo cartridge memory | Nothing |
| Backup cartridge, raw | Backup cartridge, gzip, Backup cartridge, 16-bit layout, MiSTer, BUP single save, Saroo cartridge memory | Nothing |
| Backup cartridge, gzip | Backup cartridge, raw, Backup cartridge, 16-bit layout, MiSTer, BUP single save, Saroo cartridge memory | Nothing |
| Backup cartridge, 16-bit layout | Backup cartridge, raw, Backup cartridge, gzip, MiSTer, BUP single save, Saroo cartridge memory | Nothing |
| MiSTer | Internal memory, raw, Internal memory, 16-bit layout, YabaSanshiro, Backup cartridge, raw, Backup cartridge, gzip, Backup cartridge, 16-bit layout, BUP single save, Saroo cartridge memory | Internal memory (Backup cartridge, raw, Backup cartridge, gzip, Backup cartridge, 16-bit layout); Backup cartridge (Internal memory, raw, Internal memory, 16-bit layout, YabaSanshiro) |
| BUP single save | Internal memory, raw, Internal memory, 16-bit layout, YabaSanshiro, Backup cartridge, raw, Backup cartridge, gzip, Backup cartridge, 16-bit layout, MiSTer, Saroo cartridge memory | Internal memory (Backup cartridge, raw, Backup cartridge, gzip, Backup cartridge, 16-bit layout); Backup cartridge (Internal memory, raw, Internal memory, 16-bit layout, YabaSanshiro) |
| Saroo cartridge memory | Internal memory, raw, Internal memory, 16-bit layout, YabaSanshiro, Backup cartridge, raw, Backup cartridge, gzip, Backup cartridge, 16-bit layout, MiSTer, BUP single save | Internal memory (Backup cartridge, raw, Backup cartridge, gzip, Backup cartridge, 16-bit layout); Backup cartridge (Internal memory, raw, Internal memory, 16-bit layout, YabaSanshiro) |
| Saroo per-game memory | Internal memory, raw, Internal memory, 16-bit layout, YabaSanshiro, Backup cartridge, raw, Backup cartridge, gzip, Backup cartridge, 16-bit layout, MiSTer, BUP single save, Saroo cartridge memory | Internal memory (Backup cartridge, raw, Backup cartridge, gzip, Backup cartridge, 16-bit layout); Backup cartridge (Internal memory, raw, Internal memory, 16-bit layout, YabaSanshiro) |

## SNK Neo Geo (AES, CD, MVS)

| From | Can become | May lose |
|---|---|---|
| MVS cabinet memory | MVS cabinet memory, swapped bytes, MiSTer, FinalBurn Neo cabinet memory | Nothing |
| MVS cabinet memory, swapped bytes | MVS cabinet memory, MiSTer, FinalBurn Neo cabinet memory | Nothing |
| MiSTer | MVS cabinet memory, MVS cabinet memory, swapped bytes, Memory card, Neo Geo CD memory, FinalBurn Neo cabinet memory | MVS cabinet memory (Memory card, Neo Geo CD memory); Memory card (MVS cabinet memory, MVS cabinet memory, swapped bytes, Neo Geo CD memory, FinalBurn Neo cabinet memory); Neo Geo CD memory (MVS cabinet memory, MVS cabinet memory, swapped bytes, Memory card, FinalBurn Neo cabinet memory) |
| Cartridge RAM | Nothing else | Nothing |
| Memory card | MiSTer | Nothing |
| Neo Geo CD memory | MiSTer | Nothing |
| FinalBurn Neo cabinet memory | MVS cabinet memory, MVS cabinet memory, swapped bytes, MiSTer | Nothing |
| FinalBurn Neo memory card | MiSTer, Memory card | Nothing |

## SNK Neo Geo Pocket / Color

| From | Can become | May lose |
|---|---|---|
| Changed flash blocks | Changed flash blocks for RACE, Whole flash chip | Nothing |
| Changed flash blocks for RACE | Changed flash blocks, Whole flash chip | Nothing |
| Whole flash chip | Changed flash blocks, Changed flash blocks for RACE | Nothing |

## Sony PlayStation

| From | Can become | May lose |
|---|---|---|
| Memory card image | DexDrive, PSP / Vita virtual card, Connectix VGS, PS3 single save, MCS single save, Action Replay / Smart Link single save, Raw single save (no extension), PocketStation for PS Vita | Nothing |
| DexDrive | Memory card image, PSP / Vita virtual card, Connectix VGS, PS3 single save, MCS single save, Action Replay / Smart Link single save, Raw single save (no extension), PocketStation for PS Vita | Nothing |
| PSP / Vita virtual card | Memory card image, DexDrive, Connectix VGS, PS3 single save, MCS single save, Action Replay / Smart Link single save, Raw single save (no extension), PocketStation for PS Vita | Nothing |
| Connectix VGS | Memory card image, DexDrive, PSP / Vita virtual card, PS3 single save, MCS single save, Action Replay / Smart Link single save, Raw single save (no extension), PocketStation for PS Vita | Nothing |
| PS3 single save | Memory card image, DexDrive, PSP / Vita virtual card, Connectix VGS, MCS single save, Action Replay / Smart Link single save, Raw single save (no extension), PocketStation for PS Vita | Nothing |
| MCS single save | Memory card image, DexDrive, PSP / Vita virtual card, Connectix VGS, PS3 single save, Action Replay / Smart Link single save, Raw single save (no extension), PocketStation for PS Vita | Nothing |
| Action Replay / Smart Link single save | Memory card image, DexDrive, PSP / Vita virtual card, Connectix VGS, PS3 single save, MCS single save, Raw single save (no extension), PocketStation for PS Vita | Nothing |
| Raw single save (no extension) | Memory card image, DexDrive, PSP / Vita virtual card, Connectix VGS, PS3 single save, MCS single save, Action Replay / Smart Link single save, PocketStation for PS Vita | Nothing |
| PocketStation for PS Vita | Memory card image, DexDrive, PSP / Vita virtual card, Connectix VGS, PS3 single save, MCS single save, Action Replay / Smart Link single save, Raw single save (no extension) | Nothing |

## Sony PlayStation 2

| From | Can become | May lose |
|---|---|---|
| Card image with ECC | Card image without ECC, PCSX2 folder memory card, EMS single save, PS3 single save, Action Replay Max | Nothing |
| Card image without ECC | Card image with ECC, PCSX2 folder memory card, EMS single save, PS3 single save, Action Replay Max | Nothing |
| PCSX2 folder memory card | Card image with ECC, Card image without ECC, EMS single save, PS3 single save, Action Replay Max | Nothing |
| EMS single save | Card image with ECC, Card image without ECC, PCSX2 folder memory card, PS3 single save, Action Replay Max | Nothing |
| PS3 single save | Card image with ECC, Card image without ECC, PCSX2 folder memory card, EMS single save, Action Replay Max | Nothing |
| Action Replay Max | Card image with ECC, Card image without ECC, PCSX2 folder memory card, EMS single save, PS3 single save | Nothing |
| CodeBreaker | Card image with ECC, Card image without ECC, PCSX2 folder memory card, EMS single save, PS3 single save, Action Replay Max | Nothing |
| SharkPort / X-Port | Card image with ECC, Card image without ECC, PCSX2 folder memory card, EMS single save, PS3 single save, Action Replay Max | Nothing |

## Sony PlayStation 3

| From | Can become | May lose |
|---|---|---|
| PS3 save (protected) | RPCS3 save (not protected) | Nothing |
| RPCS3 save (not protected) | PS3 save (protected) | Nothing |

## Sony PlayStation 4

| From | Can become | May lose |
|---|---|---|
| shadPS4 folders | Decrypted save for a PS4 | Nothing |
| Decrypted save for a PS4 | shadPS4 folders | Nothing |

## Sony PlayStation Portable (PSP)

| From | Can become | May lose |
|---|---|---|
| Encrypted save (as on the console) | Decrypted save data | Nothing |
| Decrypted save data | Encrypted save (as on the console) | Nothing |

## Sony PlayStation Vita

| From | Can become | May lose |
|---|---|---|
| Vita3K folders | Decrypted save for a PS Vita | Nothing |
| Decrypted save for a PS Vita | Vita3K folders | Nothing |
