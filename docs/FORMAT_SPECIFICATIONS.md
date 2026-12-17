# Format specifications

Layouts added or changed in the format audit, in the form the app uses them. Older formats are described in [FORMATS.md](FORMATS.md) and in the comments of the file that reads them. Numbers are little-endian unless noted. Links go to the exact version that was read.

## Game Boy clocks (MBC3)

| Layout | Bytes | Contents |
|---|---|---|
| mGBA, VBA-M, SameBoy, BGB | 48 (older: 44) | Five live registers, then five latched, each 32-bit. Then Unix seconds, 64-bit (44-byte version: 32-bit). |
| Gambatte `.rtc` | 8 | The Unix time at which the clock would have read zero. No registers, stop flag or overflow flag. |
| Mesen `.rtc` | 13 | Seconds, minutes, hours, day low, day high and flags. Then the time in **milliseconds, big-endian**, 64-bit. |
| ares `.rtc` | 13 | The same five registers. Then the time in seconds, 64-bit. |
| MiSTer | 512 after the save | Time (32-bit), registers packed into 29 bits (seconds 6, minutes 6, hours 5, days 10, overflow 1, stop 1), two zero bytes, then FF. |

Flags in the day-high byte: bit 0 is day bit 8, bit 6 is stop, bit 7 is overflow. Mesen and ares files have the same size. The app reads the time both ways, and only one gives a possible date. MiSTer counts in local time, so the app moves the time by this computer’s time zone. Sources: [gambatte-libretro/libretro.cpp](https://github.com/libretro/gambatte-libretro/blob/c29be25df4e65241cb91830f138e2ef93a4cbdbd/libgambatte/libretro/libretro.cpp), [gambatte-libretro/rtc.cpp](https://github.com/libretro/gambatte-libretro/blob/c29be25df4e65241cb91830f138e2ef93a4cbdbd/libgambatte/src/mem/rtc.cpp), [Mesen2/GbMbc3.h](https://github.com/SourMesen/Mesen2/blob/b9fa69ddc6d0a331fb103fdb5eef6904305703c2/Core/Gameboy/Carts/GbMbc3.h), [ares/mbc3.cpp](https://github.com/ares-emulator/ares/blob/99a40a48677075c4b6b120ef69c656fe48fbed98/ares/gb/cartridge/board/mbc3.cpp), [Gameboy_MiSTer/Gameboy.sv](https://github.com/MiSTer-devel/Gameboy_MiSTer/blob/f6796f3a021db61f804c3151678941ce4d74a3b9/Gameboy.sv), [Gameboy_MiSTer/mbc3.v](https://github.com/MiSTer-devel/Gameboy_MiSTer/blob/f6796f3a021db61f804c3151678941ce4d74a3b9/rtl/mappers/mbc3.v), [Main_MiSTer/user_io.cpp](https://github.com/MiSTer-devel/Main_MiSTer/blob/14e00c6201a09b9713f819c374f8f0ea406caec2/user_io.cpp).

Clocks of the HuC-3 and TAMA5 chips (12, 17, 40 or 136 bytes after the save) are kept byte for byte and never changed. Sources: [SameBoy/gb.c](https://github.com/LIJI32/SameBoy/blob/ea667ad79aa28409f034b1fd6da7304e1844750d/Core/gb.c), [mgba/huc-3.c](https://github.com/mgba-emu/mgba/blob/568c431e0dbd32c1a1ef24230a423d6414178195/src/gb/mbc/huc-3.c), [mgba/tama5.c](https://github.com/mgba-emu/mgba/blob/568c431e0dbd32c1a1ef24230a423d6414178195/src/gb/mbc/tama5.c), [FlashGBX/Mapper.py](https://github.com/lesserkuma/FlashGBX/blob/c82c65a2ca65cfd0e0bfc6dc2f3e99c46eb8ebaa/FlashGBX/Mapper.py).

## GBA and WonderSwan clocks

- **mGBA:** 16 bytes after the save. Year, month, day, weekday, hour, minute, second (BCD), control byte, then Unix seconds (64-bit).
- **Mesen `.rtc`:** 18 bytes. The same eight, two alarm bytes, then Unix seconds, 64-bit, **big-endian**.
- **ares WonderSwan `.rtc`:** 18 bytes. The date in BCD, status, Unix seconds (64-bit), two alarm bytes.
- **MiSTer (both cores):** 512 bytes after the save, the same 16 bytes 32 times: `TR`, then without gaps seconds 7 bits, minutes 7, hours 6, weekday 3, day 6, month 5, year 8 (BCD) and 32 bits of local time, then zeros.

Sources: [Mesen2/GbaRtc.h](https://github.com/SourMesen/Mesen2/blob/b9fa69ddc6d0a331fb103fdb5eef6904305703c2/Core/GBA/Cart/GbaRtc.h), [GBA_MiSTer/GBA.sv](https://github.com/MiSTer-devel/GBA_MiSTer/blob/93790a023395bbd90e5eaf4dfb2cb5910afd55f5/GBA.sv), [GBA_MiSTer/gba_gpioRTCSolarGyro.vhd](https://github.com/MiSTer-devel/GBA_MiSTer/blob/93790a023395bbd90e5eaf4dfb2cb5910afd55f5/rtl/gba_gpioRTCSolarGyro.vhd), [ares/rtc.cpp](https://github.com/ares-emulator/ares/blob/99a40a48677075c4b6b120ef69c656fe48fbed98/ares/ws/cartridge/rtc.cpp), [WonderSwan_MiSTer/WonderSwan.sv](https://github.com/MiSTer-devel/WonderSwan_MiSTer/blob/c964245dcc99e430c38bbdc39de6db840a691f75/WonderSwan.sv), [WonderSwan_MiSTer/rtc.vhd](https://github.com/MiSTer-devel/WonderSwan_MiSTer/blob/c964245dcc99e430c38bbdc39de6db840a691f75/rtl/rtc.vhd).

## Super Famicom clocks (S-RTC and SPC7110)

Snes9x writes 20 bytes: 16 registers, one per byte, then 32-bit Unix seconds. bsnes and ares write 16: the same registers, two per byte with the lower one first, then 64-bit seconds. Sources: [snes9x/srtcemu.cpp](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/srtcemu.cpp), [snes9x/spc7110emu.cpp](https://github.com/snes9xgit/snes9x/blob/e466fef5b122825090097eb78370638d554fd492/spc7110emu.cpp), [bsnes/sharprtc.cpp](https://github.com/bsnes-emu/bsnes/blob/11fa5e7608b6cc887d900541feef38a5947a8c6f/bsnes/sfc/coprocessor/sharprtc/sharprtc.cpp), [bsnes/epsonrtc.cpp](https://github.com/bsnes-emu/bsnes/blob/11fa5e7608b6cc887d900541feef38a5947a8c6f/bsnes/sfc/coprocessor/epsonrtc/epsonrtc.cpp), [ares/sharprtc.cpp](https://github.com/ares-emulator/ares/blob/99a40a48677075c4b6b120ef69c656fe48fbed98/ares/sfc/coprocessor/sharprtc/sharprtc.cpp).

## Famicom Disk System patches

Mesen and Nestopia save the changes to the disk as an IPS or UPS patch against the `.fds` file they loaded, with its 16-byte header if it has one. So both reading and writing need that exact file. UPS has checksums of both versions and the app checks them. IPS has none, so the app only checks that the result is still a disk. Sources: [Mesen2/Fds.cpp](https://github.com/SourMesen/Mesen2/blob/b9fa69ddc6d0a331fb103fdb5eef6904305703c2/Core/NES/Mappers/FDS/Fds.cpp), [nestopia/NstFds.cpp](https://github.com/libretro/nestopia/blob/d071ee07c39b5501bb7de5122beae05e11649fc6/source/core/NstFds.cpp), [nestopia/NstFile.cpp](https://github.com/libretro/nestopia/blob/d071ee07c39b5501bb7de5122beae05e11649fc6/source/core/NstFile.cpp), [nestopia/libretro.cpp](https://github.com/libretro/nestopia/blob/d071ee07c39b5501bb7de5122beae05e11649fc6/libretro/libretro.cpp).

## Neo Geo Pocket

Header: 16-bit 0x53, 16-bit block count, 32-bit file length. Each block: 32-bit address (0x200000 first chip, 0x800000 second), length, data. Mednafen’s length is 16-bit with two unused bytes after it, RACE’s is 32-bit. The app cuts blocks so each emulator can load them. ares keeps the whole flash chip, so the ROM is needed to find the changes. Sources: [beetle-ngp-libretro/flash.c](https://github.com/libretro/beetle-ngp-libretro/blob/a50d5ac288a81f2104ddf43195a4efdd15c72227/mednafen/ngp/flash.c), [RACE/flash.c](https://github.com/libretro/RACE/blob/c660d9ab5aafb47aefff90182ca90d319ad9b077/flash.c), [ares/neo-geo-pocket.cpp](https://github.com/ares-emulator/ares/blob/99a40a48677075c4b6b120ef69c656fe48fbed98/mia/medium/neo-geo-pocket.cpp).

## Neo Geo

- **Byte order:** cabinet memory is in console order in Geolith, with each pair of bytes swapped in MAME, FinalBurn Neo and MiSTer. The text “BACKUP RAM OK” at 0x10 shows which.
- **MiSTer:** 73,728 bytes: 64 KB cabinet memory, then 8 KB memory card, both swapped. Cartridge games use the first 2 KB of the card area, CD games all of it.
- **FinalBurn Neo `.fs`:** `FB1 FS1 `, chunk size, three version numbers, packed size, 32-byte game name, frame number, 12 zero bytes, then zlib data. Writing reuses the header of a file FinalBurn Neo made.
- **FinalBurn Neo `.fc`:** `FB1 FC1 `, size, versions, zeros (32 bytes in all), then the card on every second byte.

Sources: [geolith-libretro/geo_m68k.c](https://github.com/libretro/geolith-libretro/blob/b165a0dfbfcb3b048f6da3f61cbeab2cc57f9a43/src/geo_m68k.c), [mame/neogeo.cpp](https://github.com/mamedev/mame/blob/c94e98df8fa5e863db1cd7eca379200a96936d6a/src/mame/snk/neogeo.cpp), [NeoGeo_MiSTer/neogeo.sv](https://github.com/MiSTer-devel/NeoGeo_MiSTer/blob/ffaab14cd6cc8683bcf88b710cb7d52934f0ec68/neogeo.sv), [NeoGeo_MiSTer/memcard.v](https://github.com/MiSTer-devel/NeoGeo_MiSTer/blob/ffaab14cd6cc8683bcf88b710cb7d52934f0ec68/rtl/mem/memcard.v), [fbneo/libretro.cpp](https://github.com/libretro/fbneo/blob/4985829256c84f298c481139585bbe1800470990/src/burner/libretro/libretro.cpp), [FBNeo/neo_run.cpp](https://github.com/finalburnneo/FBNeo/blob/e9fbc94a7ce26698eebc2a8e0cd403810074cdc9/src/burn/drv/neogeo/neo_run.cpp), [FBNeo/memcard.cpp](https://github.com/finalburnneo/FBNeo/blob/e9fbc94a7ce26698eebc2a8e0cd403810074cdc9/src/burner/qt/memcard.cpp).

## Memory cards

- **PCSX2 folder card:** `_pcsx2_superblock` (8 KB) marks the card. Each save is a folder. `_pcsx2_meta_directory` and `_pcsx2_meta/<file>` hold the original 512-byte directory entries, `_pcsx2_index` the order and times. The times are the console’s clock written as if it were UTC. [pcsx2/MemoryCardFolder.cpp](https://github.com/PCSX2/pcsx2/blob/6025d9289441b8e58d8978ba164a8370d58d5cc1/pcsx2/SIO/Memcard/MemoryCardFolder.cpp)
- **Action Replay MAX:** `Ps2PowerSave`, CRC-32 of the file with this field at zero, folder name, title, packed size + 4, file count, unpacked size, then LZARI data. [mymcplusplus/format_max_drive.py](https://github.com/Adubbz/mymcplusplus/blob/3247c9c0afac2b88b489f8d65f3e106176e0c859/mymcplusplus/save/format_max_drive.py), [mymcplusplus/lzari.py](https://github.com/Adubbz/mymcplusplus/blob/3247c9c0afac2b88b489f8d65f3e106176e0c859/mymcplusplus/save/lzari.py)
- **GameCube GameShark:** 0x150 bytes starting `GCSAVE`, directory entry at 0x110 with its block count always 1. **MaxDrive:** 0xC0 bytes starting `DATELGC_SAVE`, entry at 0x80 with its 16-bit fields swapped. [dolphin/GCMemcardUtils.cpp](https://github.com/dolphin-emu/dolphin/blob/a33da0457293a4eafff6f7f2aabd86c739f4b58c/Source/Core/Core/HW/GCMemcard/GCMemcardUtils.cpp)
- **Nexus `.dcm`:** a VMU image with every four bytes reversed. [apollo-vita/dccard.c](https://github.com/bucanero/apollo-vita/blob/8227a7bebe78701519a46b59dde435f73a74f95b/source/dccard.c)
- **PC Engine on MiSTer:** 2 KB backup RAM, then 128 KB if Memory Base 128 is on. [TurboGrafx16_MiSTer/TurboGrafx16.sv](https://github.com/MiSTer-devel/TurboGrafx16_MiSTer/blob/604c8c720826a8114d42942a3836eafb3d6675c9/TurboGrafx16.sv), [TurboGrafx16_MiSTer/mb128.sv](https://github.com/MiSTer-devel/TurboGrafx16_MiSTer/blob/604c8c720826a8114d42942a3836eafb3d6675c9/rtl/mb128.sv)
- **PicoDrive Sega CD:** 8 KB internal memory, then a 64 KB RAM cartridge. [picodrive/libretro.c](https://github.com/libretro/picodrive/blob/dbdec263599e9aed2a845899ee7e2c32ee74ef0c/platform/libretro/libretro.c)

## PS Vita and PS4 folders

Only decrypted folders. Files are moved, never changed.

| Place | Folder |
|---|---|
| Vita3K | `ux0/user/00/savedata/<game ID>/` |
| PS Vita, Apollo Save Tool | `data/savegames/<game ID>_<folder>/` |
| shadPS4 | `home/1000/savedata/<game ID>/<folder>/` |
| PS4, Apollo Save Tool | `PS4/APOLLO/<user>_<game ID>_<folder>/` |

Sources: [Vita3K/io.cpp](https://github.com/Vita3K/Vita3K/blob/514fc14d8c3ac2dc4dabefa6b4f965d84a3907f1/vita3k/io/src/io.cpp), [Vita3K/savedata.cpp](https://github.com/Vita3K/Vita3K/blob/514fc14d8c3ac2dc4dabefa6b4f965d84a3907f1/vita3k/packages/src/savedata.cpp), [apollo-vita/exec_cmd.c](https://github.com/bucanero/apollo-vita/blob/8227a7bebe78701519a46b59dde435f73a74f95b/source/exec_cmd.c), [shadPS4/save_instance.cpp](https://github.com/shadps4-emu/shadPS4/blob/14d60f41c45d9ba9d1aaf11fb4709341dc2c4452/src/core/libraries/save_data/save_instance.cpp), [apollo-ps4/exec_cmd.c](https://github.com/bucanero/apollo-ps4/blob/11df834db2227005bab1f49a7d3cefdcf662df50/source/exec_cmd.c).
