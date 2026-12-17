# Third-party software and notices

SaveSwap itself is licensed under the GNU General Public License, version 3 or later. See [LICENSE](LICENSE).

## In the Windows and Linux downloads

| Software | Licence | Where its text is |
|---|---|---|
| [Electron 45.8.1](https://github.com/electron/electron/tree/v45.8.1) | MIT | `LICENSE.electron.txt` in the app folder |
| Chromium, Node.js and the libraries they use | BSD, MIT and others | `LICENSES.chromium.html` in the app folder |
| FFmpeg, as a separate library file (`ffmpeg.dll` or `libffmpeg.so`) | LGPL-2.1 or later | `LICENSES.chromium.html` in the app folder |

These are the unchanged files from Electron's official release, except that the Windows program file has SaveSwap's icon, name and version. The source code of the Electron build, FFmpeg included, is available through the [Electron project](https://github.com/electron/electron/tree/v45.8.1).

## In the Mac, Android and browser versions

Nothing. They use the web view or browser that is already on the device.

## Methods

- LZARI unpacker: ported from mymc by Ross Ridge, which is in the public domain. The method is by Haruhiko Okumura.
- AES, SHA-1, SHA-256, CRC-32, IPS and UPS follow their public descriptions.

## Projects that were read for facts

The README lists them with their licences. Their code is not part of SaveSwap, apart from the LZARI unpacker named above. Some, such as Snes9x, FinalBurn Neo and PicoDrive, do not allow commercial use of their code. That does not apply to SaveSwap, because it contains none of it.

## Names

Console, emulator and product names belong to their owners and are used only to say what a file works with.
