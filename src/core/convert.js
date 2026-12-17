import { SaveError, inflate, isBlank, isRzip, rzip, same, unRzip } from './bytes.js';
import { isZip, zipList } from './codecs.js';
import { SYSTEMS, cardViews, getFormat, getSystem } from './systems.js';

export const splitName = (name) => { const i = name.lastIndexOf('.'); return i > 0 ? [name.slice(0, i), name.slice(i + 1).toLowerCase()] : [name, '']; };

const JUNK = /(^|\/)(\.|__MACOSX)|\.(png|jpe?g|gif|bmp|txt|nfo|html?)$|\/$/i;
/** The save files in a .zip (or a .ggz, which is a zip), without pictures and notes. Null for any other file. */
export const zipFiles = (bytes) => (isZip(bytes) ? zipList(bytes).filter((f) => f.size && !JUNK.test(f.name)) : null);

/** Remove outer compression (RetroArch RZIP, gzip, a zip with one save). */
export async function unwrap(bytes) {
  const zip = zipFiles(bytes);
  if (zip) {
    if (zip.length !== 1) throw new SaveError(zip.length ? `This zip holds ${zip.length} files. Unzip it and open one of them.` : 'This zip holds no save file.');
    const inner = await unwrap(await zip[0].data()); return { ...inner, name: zip[0].name.split('/').pop(), wrapper: 'zip compression' };
  }
  if (isRzip(bytes)) return { bytes: await unRzip(bytes), wrapper: 'RetroArch compression' };
  if (bytes[0] === 0x1f && bytes[1] === 0x8b && bytes[2] === 8) return { bytes: await inflate(bytes, 'gzip'), wrapper: 'gzip compression' };
  return { bytes, wrapper: null };
}

const ONLY = (ext) => SYSTEMS.filter((s) => s.formats.some((f) => f.ext.includes(ext))).length === 1;

/** Rank every readable format. `certain` means the file proves what it is; otherwise the user should confirm. */
export function detect(bytes, filename = '') {
  const ext = splitName(filename)[1];
  const list = []; const only = ONLY(ext);
  const zip = isZip(bytes);
  for (const system of SYSTEMS) {
    for (const format of system.formats) {
      if (format.writeOnly || (zip && !system.folder && system.id !== 'wii' && !format.zip)) continue;
      const base = format.detect(bytes, filename);
      const extHit = format.ext.includes(ext);
      if (base) list.push({ system: system.id, format: format.id, score: base + (extHit ? 15 : 0) });
      // Formats with no signature still win when the extension is unique to them.
      else if (extHit && !['sav', 'srm', 'bin', 'raw', 'mem', 'mc', 'state', 'save', 'dat', 'img', 'zip'].includes(ext)) list.push({ system: system.id, format: format.id, score: only ? 12 : 3 });
    }
  }
  list.sort((a, b) => b.score - a.score);
  const rival = list.find((c) => c.system !== list[0]?.system);
  return { candidates: list, certain: !!list[0] && list[0].score >= 20 && list[0].score - (rival?.score ?? 0) >= 12 };
}

/** `ctx` may hold the file's name and the extra files a format asks for in `inputs`. */
export async function read(bytes, systemId, formatId, ctx = {}) {
  const sys = getSystem(systemId); const f = getFormat(sys, formatId);
  if (f.writeOnly) throw new SaveError(f.writeOnly);
  const { parts, notes = [] } = await f.read(bytes, ctx);
  return { parts, notes };
}

/** Formats on the same system that can hold something this save really contains. */
export function targets(systemId, parts) {
  const sys = getSystem(systemId); if (sys.folder) return sys.formats.filter((f) => !f.readOnly);
  return sys.formats.filter((f) => !f.readOnly
    && (f.needs ? f.needs.every((k) => parts[k]) : f.carries.some((k) => parts[k])));
}

export function optionsFor(systemId, formatId, parts) {
  const f = getFormat(getSystem(systemId), formatId);
  const opts = f.options ? f.options(parts).filter((o) => o.type || o.choices.length) : [];
  if (f.ext.length > 1) opts.push({ id: 'ext', label: 'File extension', value: f.ext[0], choices: f.ext.map((e) => ({ value: e, label: `.${e}` })) });
  if (f.ra) opts.push({ id: 'rzip', label: 'RetroArch compression', value: 'off', choices: [{ value: 'off', label: 'Off (works everywhere)' }, { value: 'on', label: 'On (RetroArch only)' }] });
  return opts;
}

export async function write(systemId, formatId, parts, opts = {}, baseName = 'save') {
  const sys = getSystem(systemId); const f = getFormat(sys, formatId);
  if (!targets(systemId, parts).includes(f)) {
    throw new SaveError(f.readOnly || `${f.name} cannot hold this save. ${sys.name} keeps it in: ${Object.keys(parts).map((k) => sys.parts[k]).join(', ')}.`);
  }
  const { files, notes = [] } = await f.write(parts, opts, baseName);
  const carried = f.single ? [opts.part && parts[opts.part] ? opts.part : f.carries.find((k) => parts[k])] : f.carries;
  const lost = sys.folder ? [] : Object.keys(parts).filter((k) => !carried.includes(k));
  if (lost.length) notes.push(`Not included in this format: ${lost.map((k) => sys.parts[k]).join(', ')}. Convert again to another format to keep ${lost.length > 1 ? 'them' : 'it'}.`);
  const out = [];
  for (const file of files) {
    const bytes = opts.rzip === 'on' && f.ra ? await rzip(file.bytes) : file.bytes;
    const safe = (file.name || baseName).replace(/[\\/:*?"<>|\x00-\x1f]/g, '_');
    const ext = file.ext ?? (opts.ext || f.ext[0]);
    out.push({ bytes, name: ext ? `${safe}.${ext}` : safe });
  }
  return { files: out, notes, kept: sys.folder ? Object.keys(parts) : Object.keys(parts).filter((k) => carried.includes(k)), lost };
}

/** Opens what was just written and compares it with the save. `level`: same, padded, meaning, unread or differs. */
export async function verify(systemId, formatId, parts, result, opts = {}) {
  const sys = getSystem(systemId); const f = getFormat(sys, formatId); const main = result.files[0];
  if (f.writeOnly) return { level: 'unread', text: 'This app cannot open this format again, so the result was not compared.' };
  const ctx = { ...opts, name: splitName(main.name)[0], file: main.name }; (f.inputs || []).forEach((i) => { const x = result.files.slice(1).find((o) => i.match.test(o.name)); if (x) ctx[i.id] = x.bytes; });
  let back; try { back = (await read(sys.folder || f.zip ? main.bytes : (await unwrap(main.bytes)).bytes, systemId, formatId, ctx)).parts; } catch (e) { return { level: 'differs', text: `The result could not be opened again: ${e.message}` }; }
  const views = cardViews(sys, parts); const at = f.options && 'entry' in opts ? Number(opts.entry) : -1;
  if (views.length && (at >= 0 || !result.kept.every((k) => back[k] && same(back[k], parts[k])))) {
    const list = (p) => cardViews(sys, p).flatMap((v) => v.list(p[v.part])); const before = list(parts); const after = list(back); const want = at >= 0 ? before.slice(at, at + 1) : before;
    if (want.every((e) => after.some((x) => same(x.data, e.data)))) return { level: 'same', text: `Opened again and compared: ${want.length === 1 ? 'the save is' : `all ${want.length} saves are`} identical.` };
    if (!after.length || at >= 0) return { level: 'differs', text: 'The save in the result is not the same as the original.' };
    const n = want.filter((e) => !after.some((x) => same(x.data, e.data))).length; return { level: 'differs', text: `${n} of ${want.length} saves are missing from the result or changed.` };
  }
  // A format that does not name its chip can read a save back under another part name. The bytes still have to match.
  const lone = result.kept.length === 1 && Object.keys(back).length === 1 ? Object.values(back)[0] : null;
  let level = 'same';
  for (const k of result.kept) {
    const a = parts[k]; const b = back[k] || lone; const name = sys.parts[k] || k;
    if (!b) { if (isBlank(a)) continue; return { level: 'differs', text: `${name} could not be found in the result.` }; }
    if (same(a, b) || f.equal?.(a, b)) continue;
    const n = Math.min(a.length, b.length); const rest = a.length > n ? a.slice(n) : b.slice(n);
    if (same(a.slice(0, n), b.slice(0, n)) && rest.length && isBlank(rest)) { if (level === 'same') level = 'padded'; } else if (k === 'rtc' || k === 'sfo' || f.restates) level = 'meaning'; else return { level: 'differs', text: `${name} in the result is not the same as the original.` };
  }
  return { level, text: { same: 'Opened again and compared: the saved data is identical.', padded: 'Opened again and compared: the saved data is identical. Only the empty filler at the end differs.', meaning: 'Opened again without errors. This format stores part of the save in another way, so it is not byte for byte the same.' }[level] };
}

/** One call from file bytes to output files. */
export async function convert(input, from, to, opts = {}, baseName) {
  if (from.system !== to.system) throw new SaveError('Saves can only be converted between formats of the same system.');
  const { bytes } = getSystem(from.system).folder || getFormat(getSystem(from.system), from.format).zip ? { bytes: input } : await unwrap(input);
  const src = await read(bytes, from.system, from.format, from.ctx);
  const res = await write(to.system, to.format, src.parts, opts, baseName);
  return { ...res, notes: [...src.notes, ...res.notes] };
}
