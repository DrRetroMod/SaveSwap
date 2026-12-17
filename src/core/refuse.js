// Files that look like saves but are other emulators' save states. The app names them, so nobody imports one by mistake.
// It does not open them. (The states it can take a battery save out of are in states.js.)
import { hasAt, isRzip, u32 } from './bytes.js';
import { isZip, zipList } from './codecs.js';

const WHY = 'is a save state: a copy of the whole emulator at one moment, which only that emulator can load. Load it there, save inside the game, then open the battery save or memory card file the emulator writes.';
export function foreignState(b, name = '') {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase(); let who = '';
  if (isZip(b)) {
    let names = []; try { names = zipList(b).map((f) => f.name); } catch { return ''; }
    if (names.some((n) => /^PCSX2 Savestate Version\.id$/i.test(n))) who = 'PCSX2'; else if (names.some((n) => /^BizState|^BizVersion/i.test(n))) who = 'BizHawk';
  } else if (ext === 'ppst' && b.length > 48 && u32(b, 0, true) < 256) who = 'PPSSPP';
  else if (/^s\d\d$/.test(ext) && /^[A-Z0-9]{4}([A-Z0-9]{2})?$/.test(String.fromCharCode(...b.slice(0, 6)).replace(/\0+$/, ''))) who = 'Dolphin';
  else if (/^sgm$|^sg\d$/.test(ext) && !isRzip(b) && (hasAt(b, 0, '\x1f\x8b') || (b.length > 20 && u32(b, 0, true) < 64))) who = 'VisualBoyAdvance';
  return who ? `This file from ${who} ${WHY}` : '';
}
