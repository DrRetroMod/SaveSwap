import { SaveError, collapse, concat, expand, filled, fmtSize, isBlank, same, swapBytes, u16, u32 } from '../core/bytes.js';
import { repairPs1 } from '../core/cards-sony.js';
import { repairGc } from '../core/cards-nintendo.js';
import { SYSTEMS, SYSTEMS_AZ, UNSIGNED, cardViews, getFormat, getSystem } from '../core/systems.js';
import { CONSOLES, formatsOf } from '../core/consoles.js';
import { detect, optionsFor, read, splitName, targets, unwrap, verify, write, zipFiles } from '../core/convert.js';
import { commonSystems, convertMany, inspect } from '../core/batch.js';
import { buildReport, reportText } from '../core/report.js';
import { foreignState } from '../core/refuse.js';
import { KINDS, diff, findAll, patchApply, patchText, sums, toBytes, xor } from '../core/edit.js';
import { isRaState } from '../core/states.js';
import { zipStore } from '../core/codecs.js';
import { isDisk, xboxSaves } from '../core/xbox.js';
import { KEY_GROUPS, findKeys, has, keyState, lacksText, savedKeys, setKeys } from '../core/keys.js';

let second = null; // the window on a second screen, only in the Android app
const $ = (id) => document.getElementById(id) || second?.document.getElementById(id) || null;
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));
  return el;
}

const VERSION = '__VERSION__'; // filled in by build.mjs
const S = {
  view: 'convert', file: null, bytes: null, wrapper: null, found: null, system: '', source: '', parts: null, original: null,
  notes: [], error: '', target: '', opts: {}, outName: '', dirty: false,
  part: '', cur: 0, anchor: 0, side: 'hex', nibble: 0, undo: [], redo: [], find: '',
  zip: null, extras: [], ctx: {}, kept: {}, hits: null, raw: null, last: null, batch: null,
};

let toastTimer;
function toast(msg) { $('toast').textContent = msg; $('toast').classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('on'), 4200); }
const fail = (e) => { if (!(e instanceof SaveError)) console.error(e); return e instanceof SaveError ? e.message : 'This file could not be read. It may be damaged or a different format than the one chosen.'; };
const leaveOk = () => !S.dirty || window.confirm('You have edits that are not saved. Discard them?');

// ---------- loading ----------
const atoz = (ids) => SYSTEMS_AZ.map((s) => s.id).filter((id) => ids.includes(id));
const INPUTS = SYSTEMS.flatMap((sys) => sys.formats.flatMap((f) => (f.inputs || []).map((i) => ({ ...i, system: sys.id, format: f.id }))));
const helper = (name) => INPUTS.find((i) => i.match.test(name));
/** Opens one save. Other files opened with it are used if the save's format asks for them (VMI, PARAM.SFO, game key). */
async function openFiles(files, alone = false) {
  if (!leaveOk()) return;
  const saves = files.filter((f) => !helper(f.name) && !f.folder && !/\.(png|jpe?g|gif|bmp|txt|nfo|at3|pmf)$/i.test(f.name)); if (saves.length > 1 && !alone) { await openBatch(saves, files.filter((f) => !saves.includes(f))); return; }
  const main = (alone ? null : files.find((f) => f === saves[0])) || files.find((f) => !helper(f.name)) || files[0]; const { name } = main; let raw = main.bytes;
  Object.assign(S, { file: { name, size: raw.length }, bytes: null, wrapper: null, parts: null, original: null, notes: [], error: '', found: { candidates: [], certain: false }, system: '', source: '', target: '', opts: {}, dirty: false, outName: splitName(name)[0], view: 'convert', zip: null, folder: !!main.folder, hits: null, kept: {}, raw, last: null, batch: null, extras: files.filter((f) => f !== main && helper(f.name)) });
  try {
    if (!raw.length) throw new SaveError('This file is empty.');
    const state = foreignState(raw, name); if (state) throw new SaveError(state);
    const zip = S.folder ? null : zipFiles(raw); if (!S.folder && zip && detect(raw, name).candidates.length) S.folder = true;
    if (zip?.length > 1 || (zip && S.folder)) S.zip = { list: zip, at: S.folder ? -1 : 0, whole: raw };
    if (S.folder && !S.zip) S.outName = name;
    if (S.zip && !S.folder) { raw = await zip[0].data(); S.outName = splitName(zip[0].name.split('/').pop())[0]; }
    await recognize(raw, S.zip && !S.folder ? zip[0].name : name);
  } catch (e) { S.bytes = S.bytes || raw; S.error = fail(e); }
  render();
}
/** Several saves at once: all go to the same format. */
async function openBatch(files, extras) {
  const list = []; for (const f of files) { try { list.push(await inspect(f)); } catch (e) { list.push({ ...f, error: fail(e), found: { candidates: [], certain: false } }); } }
  const good = list.filter((f) => !f.error); const ids = commonSystems(good); const sure = good[0]?.found.candidates[0]?.system; const system = good.length && good.every((f) => f.found.certain && f.found.candidates[0].system === sure) ? sure : ids.length === 1 ? ids[0] : '';
  Object.assign(S, { file: null, bytes: null, parts: null, found: null, system: '', source: '', dirty: false, zip: null, folder: false, view: 'convert', batch: { files: list, extras, ids, system, target: '', busy: false, result: null } });
  render();
}
async function recognize(raw, name) {
  const u = S.folder ? { bytes: raw, wrapper: null } : await unwrap(raw);
  S.bytes = u.bytes; S.wrapper = u.wrapper || (S.zip && !S.folder ? 'zip compression' : null); S.found = detect(u.bytes, u.name || name);
  if (u.name) S.outName = splitName(u.name)[0];
  const best = S.found.candidates[0]; const hint = S.extras.length && !S.found.certain ? helper(S.extras[0].name) : null;
  if (hint) { S.system = hint.system; S.source = hint.format; } else if (best && S.found.certain) { S.system = best.system; S.source = best.format; } else { S.system = ''; S.source = ''; }
  await load();
}
async function pickZip(i) {
  if (!leaveOk()) return render();
  S.zip.at = i; S.folder = i < 0; const f = S.zip.list[i];
  try { if (S.folder) { S.outName = splitName(S.file.name)[0]; await recognize(S.zip.whole, S.file.name); return render(); } S.outName = splitName(f.name.split('/').pop())[0]; await recognize(await f.data(), f.name); } catch (e) { S.parts = null; S.error = fail(e); }
  return render();
}
const inputsOf = () => (S.system && S.source && getFormat(getSystem(S.system), S.source).inputs) || [];
async function load() {
  Object.assign(S, { last: null, parts: null, original: null, notes: [], error: '', target: '', opts: {}, undo: [], redo: [], cur: 0, anchor: 0, dirty: false, hits: null });
  if (!S.system || !S.source) return;
  S.ctx = { name: S.outName, file: S.zip && !S.folder ? S.zip.list[S.zip.at].name.split('/').pop() : S.file.name };
  inputsOf().forEach((i) => { const f = S.extras.find((x) => x.id === i.id) || S.extras.find((x) => !x.id && i.match.test(x.name)); if (f) { S.ctx[i.id] = f.bytes; S.kept[i.id] = f.bytes; } });
  try {
    const r = await read(S.bytes, S.system, S.source, S.ctx);
    S.parts = r.parts; S.notes = r.notes; S.part = Object.keys(r.parts)[0];
    S.original = Object.fromEntries(Object.entries(r.parts).map(([k, v]) => [k, v.slice()]));
    if (Object.values(r.parts).every(isBlank)) S.notes.unshift('This save holds no data yet: every byte is the same filler value.');
  } catch (e) { S.error = fail(e); }
}
async function setExtra(id, name, bytes) {
  if (!leaveOk()) return render();
  S.extras = [...S.extras.filter((x) => x.id !== id), ...(bytes ? [{ id, name, bytes }] : [])]; await load(); return render();
}
async function pickSystem(id) {
  if (!leaveOk()) return render();
  S.system = id;
  S.source = S.found.candidates.find((c) => c.system === id)?.format || (S.folder && id ? (getSystem(id).formats.find((f) => f.id === 'files') || getSystem(id).formats.find((f) => f.id === 'rpcs3') || getSystem(id).formats[0]).id : '');
  await load(); return render();
}
async function readFile(file) { return new Uint8Array(await file.arrayBuffer()); }
const MAX = 512 * 1048576;
/** Reads one file. A whole Xbox disk is far too big to load, so only its saves are taken out of it. */
async function takeFile(f, name = f.name) {
  const part = async (at, n) => new Uint8Array(await f.slice(at, at + n).arrayBuffer());
  if (f.size > 1048576 && isDisk(await part(0, 2048), f.size)) { toast('Reading the saves on this Xbox disk…'); return { name: splitName(f.name)[0], bytes: zipStore(await xboxSaves(part)), folder: true }; }
  if (f.size > MAX) throw new SaveError(`${f.name} is too large to be a save file.`);
  return { name, bytes: await readFile(f) };
}
const readFiles = (list) => Promise.all([...list].map((f) => takeFile(f)));
/** Files from a dropped folder, with their paths. */
async function walkEntry(entry, path, out) {
  if (entry.isFile) { const f = await new Promise((ok, no) => entry.file(ok, no)); out.size += f.size; if (out.size > MAX) throw new SaveError('This folder holds more than 512 MB, which is too much for a save. Open just one game’s save folder.'); out.files.push({ name: path + entry.name, bytes: await readFile(f) }); return out; }
  const reader = entry.createReader(); for (;;) { const some = await new Promise((ok, no) => reader.readEntries(ok, no)); if (!some.length) return out; for (const e of some) await walkEntry(e, `${path}${entry.name}/`, out); }
}
/** Opens a folder as one save, or as loose files if it is for a console that keeps single files (such as a PSP save with PARAM.SFO). */
async function openFolder(name, files) {
  const real = files.filter((f) => !/(^|\/)(\.DS_Store|\._[^/]*|Thumbs\.db)$/.test(f.name)); if (!real.length) { toast('This folder is empty.'); return; }
  const zip = zipStore(real.map((f) => ({ name: f.name, data: f.bytes }))); const known = detect(zip, 'folder.zip').candidates.length;
  const flat = real.map((f) => ({ name: f.name.split('/').pop(), bytes: f.bytes })).filter((f) => !/\.(png|jpe?g|txt|pmf|at3)$/i.test(f.name));
  if (!known && ((flat.length > 1 && flat.some((f) => helper(f.name))) || (flat.length === 1 && detect(flat[0].bytes, flat[0].name).certain))) await openFiles(flat, true); else await openFiles([{ name, bytes: zip, folder: true }]);
}
const guarded = async (work) => { try { await work(); } catch (e) { toast(fail(e)); } };

// ---------- saving ----------
/** Resolves to false if the person cancelled the Mac save panel. */
async function saveFile(name, bytes) {
  const native = window.webkit?.messageHandlers?.save;
  if (native) {
    let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return native.postMessage({ name, data: btoa(s) });
  }
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return true;
}
const touch = matchMedia('(hover: none)').matches; // phones and tablets cannot drop files
const copyText = async (t) => (window.webkit?.messageHandlers?.copy ? window.webkit.messageHandlers.copy.postMessage(t) : navigator.clipboard.writeText(t));
async function saveAll(files, notes) {
  const done = [];
  for (const f of files) if (await saveFile(f.name, f.bytes)) done.push(f);
  if (done.length) toast([`Saved ${done.map((f) => `${f.name} (${fmtSize(f.bytes.length)})`).join(' and ')}.`, ...notes].join(' '));
  return done.length === files.length;
}
async function doConvert() {
  try {
    const result = await write(S.system, S.target, S.parts, S.opts, S.outName.trim() || 'save'); result.check = await verify(S.system, S.target, S.parts, result, S.opts);
    if (result.check.level === 'differs' && !window.confirm(`The check after converting found a problem.\n\n${result.check.text}\n\nSave the file anyway?`)) return;
    const single = getFormat(getSystem(S.system), S.target).single || 'entry' in S.opts;
    const about = { version: VERSION, source: { name: S.file.name, bytes: S.raw, wrapper: S.wrapper }, system: S.system, from: S.source, to: S.target, readNotes: S.notes.slice(), opts: { ...S.opts }, edited: S.dirty, result };
    if (await saveAll(result.files, [])) { if (!single) S.dirty = false; S.last = about; render('go'); }
  } catch (e) { toast(fail(e)); }
}

const textFile = (name, text) => saveFile(name, new TextEncoder().encode(text));
/** What the last conversion did, with the choice to keep a report of it. */
function lastResult() {
  if (!S.last || S.last.to !== S.target) return null; const { result } = S.last; const name = splitName(result.files[0].name)[0];
  const save = async (json) => { try { const r = await buildReport(S.last); await textFile(`${name} report.${json ? 'json' : 'txt'}`, json ? JSON.stringify(r, null, 2) : reportText(r)); } catch (e) { toast(fail(e)); } };
  return h('div', { className: 'done', id: 'done' }, h('b', {}, `Converted: ${result.files.map((f) => f.name).join(', ')}`), h('p', { className: 'small' }, result.check.text), result.notes.map((n) => h('p', { className: 'small' }, n)),
    h('div', { className: 'bar' }, h('button', { onclick: () => save(false) }, 'Save report…'), h('button', { onclick: () => save(true) }, 'Save report as JSON…')));
}
/** Several files, one target format. */
function batchView() {
  const b = S.batch; const sys = b.system && getSystem(b.system); const list = sys ? sys.formats.filter((f) => !f.readOnly) : []; if (sys && !list.some((f) => f.id === b.target)) b.target = list[0].id;
  const run = async () => {
    b.busy = true; b.result = null; render();
    try { b.result = await convertMany(b.files.filter((f) => !f.error), b.system, b.target, { extras: b.extras, version: VERSION }); b.result.failed.push(...b.files.filter((f) => f.error).map((f) => ({ name: f.name, reason: f.error }))); } catch (e) { toast(fail(e)); }
    b.busy = false; render();
    if (b.result?.files.length) { const all = zipStore([...b.result.files.map((f) => ({ name: f.name, data: f.bytes })), { name: 'SaveSwap report.txt', data: new TextEncoder().encode([...b.result.reports.map(reportText), ...(b.result.failed.length ? ['Not converted', ...b.result.failed.map((f) => `  ${f.name}: ${f.reason}`)] : [])].join('\n\n')) }]); await saveAll([{ name: `${sys.name.replace(/[\\/:*?"<>|]/g, '-')} saves.zip`, bytes: all }], []); }
  };
  const state = (f) => { const bad = b.result?.failed.find((x) => x.name === f.name); if (bad) return note(bad.reason, 'err'); if (f.error) return note(f.error, 'err'); if (b.result) return h('span', { className: 'small' }, `Converted: ${b.result.files.filter((x) => x.from === f.name).map((x) => x.name).join(', ')}`); const hit = sys && f.found.candidates.find((c) => c.system === b.system); return h('span', { className: 'small' }, hit ? getFormat(sys, hit.format).name : sys ? `Does not look like a ${sys.name} save` : `${f.found.candidates.length ? 'Could be: ' : 'Not recognized'}${[...new Set(f.found.candidates.map((c) => getSystem(c.system).name))].slice(0, 4).join(', ')}`); };
  return h('div', { className: 'wide' }, h('h2', {}, `${b.files.length} saves`), h('p', { className: 'dim' }, 'Convert them all to one format. You get one zip with the new files and a report. To put saves on one memory card instead, open the card and use Add saves under Saves.'),
    h('div', { className: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['File', 'What it is', ''].map((t) => h('th', {}, t)))), h('tbody', {}, b.files.map((f) => h('tr', {}, h('td', {}, f.name), h('td', {}, state(f)), h('td', { className: 'act' }, h('button', { 'aria-label': `Open only ${f.name}`, onclick: () => { const own = b.extras.filter((x) => splitName(x.name)[0].toLowerCase() === splitName(f.name)[0].toLowerCase()); openFiles([{ name: f.name, bytes: f.bytes }, ...own]); } }, 'Open alone'))))))),
    h('div', { className: 'opts' }, select('bsystem', 'Console', b.system, [{ value: '', label: 'Choose the console…' }, ...[...atoz(b.ids), ...SYSTEMS_AZ.filter((s) => !s.folder && !b.ids.includes(s.id)).map((s) => s.id)].map((id) => ({ value: id, label: getSystem(id).name }))], (v) => { Object.assign(b, { system: v, target: '', result: null }); render(); }),
      sys && select('btarget', 'Convert to', b.target, list.map((f) => ({ value: f.id, label: `${f.name} (${f.ext[0] ? `.${f.ext[0]}` : 'no extension'})` })), (v) => { Object.assign(b, { target: v, result: null }); render(); })),
    sys && h('p', { className: 'small dim' }, `Used by: ${getFormat(sys, b.target).usedBy}`),
    b.result && note(`${b.result.files.length} file${b.result.files.length === 1 ? '' : 's'} made${b.result.failed.length ? `, ${b.result.failed.length} not converted. The reasons are in the table` : ', all opened again and checked'}.`),
    h('div', { className: 'go' }, h('button', { className: 'primary', id: 'go', disabled: !sys || b.busy, onclick: run }, b.busy ? 'Converting…' : 'Convert all and save')));
}

// ---------- shared pieces ----------
const select = (id, label, value, choices, on) => h('label', { className: 'f' }, h('span', {}, label), h('select', { id, onchange: (e) => on(e.target.value) }, choices.map((c) => h('option', { value: c.value, selected: String(c.value) === String(value) }, c.label))));
/** A button that asks for one file, with the chosen name beside it. `typed` adds a text box for people who have the value as text. */
function fileField(id, label, hint, chosen, on, typed) {
  const input = h('input', { type: 'file', hidden: true, onchange: async (e) => { const f = e.target.files[0]; if (f) on(f.name, await readFile(f)); } });
  return h('div', { className: 'f' }, h('b', { className: 'small' }, label), h('div', { className: 'filerow' }, h('button', { id, type: 'button', onclick: () => input.click() }, chosen ? 'Change…' : 'Choose file…'),
    typed ? h('input', { type: 'text', 'aria-label': `${label}, as text`, placeholder: 'or type 32 hex digits', value: typeof chosen?.bytes === 'string' ? chosen.bytes : '', onchange: (e) => on('', e.target.value.trim()) }) : null,
    h('span', { className: 'small' }, chosen?.name || (typed ? '' : 'None chosen'))), input, hint && h('p', { className: 'small dim' }, hint));
}
/** A small form in a window. Resolves to the values, or null if cancelled. */
function ask(title, fields, ok, about) {
  return new Promise((done) => {
    const get = {}; const err = h('p', { className: 'note err', hidden: true });
    const row = (f) => {
      if (f.type === 'file') { const box = h('div'); let v = null; const draw = () => box.replaceChildren(fileField(`d-${f.id}`, f.label, f.hint, v, (name, bytes) => { v = { name, bytes }; draw(); })); draw(); get[f.id] = () => v; return box; }
      const el = f.choices ? h('select', { id: `d-${f.id}` }, f.choices.map(([v, l]) => h('option', { value: v, selected: v === f.value }, l))) : f.rows ? h('textarea', { id: `d-${f.id}`, rows: f.rows, value: f.value || '', spellcheck: false }) : h('input', { type: 'text', id: `d-${f.id}`, value: f.value || '', placeholder: f.placeholder || '' });
      get[f.id] = () => el.value; return h('label', { className: 'f' }, h('span', {}, f.label), el);
    };
    const end = (v) => { box.close(); box.remove(); done(v); };
    const box = h('dialog', { 'aria-label': title, oncancel: (e) => { e.preventDefault(); end(null); } }, h('form', { onsubmit: (e) => { e.preventDefault(); const v = Object.fromEntries(fields.map((f) => [f.id, get[f.id]()])); const need = fields.find((f) => f.type === 'file' && !v[f.id]); if (need) { err.hidden = false; err.textContent = `Choose a file for “${need.label}” first.`; return; } end(v); } },
      h('h2', {}, title), about && h('p', { className: 'small' }, about), fields.map(row), err, h('div', { className: 'bar end' }, h('button', { type: 'button', onclick: () => end(null) }, 'Cancel'), h('button', { type: 'submit', className: 'primary' }, ok))));
    document.body.append(box); box.showModal(); box.querySelector('input:not([hidden]),textarea,select')?.focus();
  });
}
const note = (msg, cls = '') => h('p', { className: `note ${cls}` }, msg);
const needFile = (what) => h('div', { className: 'drop' }, h('h2', {}, 'No save open'), h('p', { style: 'margin:8px auto 16px' }, what), h('button', { className: 'primary', onclick: () => $('file').click() }, 'Open save…'));

function dataMap(b) {
  const cells = 128; const map = h('div', { className: 'map', role: 'img' }); let used = 0;
  for (let i = 0; i < cells; i += 1) {
    const from = Math.floor((i * b.length) / cells); const to = Math.max(from + 1, Math.floor(((i + 1) * b.length) / cells));
    let n = 0; const step = Math.max(1, (to - from) >> 11); let seen = 0;
    for (let k = from; k < to; k += step) { seen += 1; if (b[k] !== 0 && b[k] !== 0xff) n += 1; }
    const d = n / seen; if (n) used += 1;
    map.append(h('i', { style: n ? `background:rgba(226,98,0,${0.35 + 0.65 * d})` : '' }));
  }
  map.setAttribute('aria-label', `Map of the file from start to end: data in ${used} of ${cells} sections`);
  map.title = 'Where the data is, from the start of the file to the end';
  return map;
}

/** Readable text in both N64 byte orders, so a person can judge which one is right. */
function orderPreview() {
  if (S.system !== 'n64' || !/^(sram|flash)-/.test(S.source)) return null;
  const words = (b) => {
    const seen = new Set(); let run = '';
    for (const v of b) { if (v > 31 && v < 127) run += String.fromCharCode(v); else { if (/[A-Za-z]{4}/.test(run)) seen.add(run.trim().slice(0, 24)); run = ''; } if (seen.size > 5) break; }
    return [...seen].join(', ') || 'no readable text';
  };
  return h('div', { className: 'order' }, h('p', { className: 'small dim', style: 'margin:0 0 6px' }, 'Text found in this file. The right byte order shows real words, such as the game’s name.'),
    [['cart', 'Read as cartridge order', S.bytes], ['emu', 'Read as emulator order', swapBytes(S.bytes.slice(0, S.bytes.length & ~3), 4)]].map(([o, l, b]) => h('p', { className: 'small' }, h('b', {}, `${l}${S.source.endsWith(o) ? ' (chosen)' : ''}: `), h('span', { className: 'ext' }, words(b)))));
}

const label = (sys, k) => sys.parts[k] ?? k;
function contents(sys) {
  const all = Object.keys(S.parts).map((k) => `${label(sys, k)} (${fmtSize(S.parts[k].length)})`);
  return all.length > 6 ? `${all.length} files, ${fmtSize(Object.values(S.parts).reduce((n, b) => n + b.length, 0))} in all` : all.join(', ');
}
// ---------- theme ----------
// The apps also use it for the window around the page.
const setTheme = (t) => { const mode = ['light', 'dark'].includes(t) ? t : ''; for (const d of [document, second?.document]) { if (d && mode) d.documentElement.dataset.theme = mode; else if (d) delete d.documentElement.dataset.theme; } $('theme').value = mode; window.webkit?.messageHandlers?.theme?.postMessage(mode || 'system'); };
const savedTheme = () => { try { return localStorage.getItem('theme') || ''; } catch { return ''; } };

// ---------- console keys ----------
// Kept on this device only, next to the app's own settings.
const keyStore = { load() { try { return JSON.parse(localStorage.getItem('keys') || '{}'); } catch { return {}; } }, save() { try { localStorage.setItem('keys', JSON.stringify(savedKeys())); return true; } catch { return false; } } };
setKeys(keyStore.load());
let showKeys = false; // open once, right after a change
async function addKeys(list) {
  const had = KEY_GROUPS.filter((g) => keyState(g.id) === 'all').length; let n = 0; for (const f of list) n += findKeys(await readFile(f)).length;
  if (!n) { toast('No console keys that SaveSwap can use were found in this file.'); return; }
  const kept = keyStore.save(); const now = KEY_GROUPS.filter((g) => keyState(g.id) === 'all').length;
  toast(`${n} ${n === 1 ? 'key' : 'keys'} added. ${now > had ? 'More formats work now.' : ''}${kept ? '' : ' They could not be stored, so add them again next time.'}`);
  if (S.file && S.error && S.system) await load(); showKeys = true; render();
}
const keysButton = () => h('button', { onclick: (e) => { const input = $('keyfile'); e.currentTarget.ownerDocument.body.append(input); input.click(); } }, 'Add key file…'); // a file picker only opens from the window that was tapped
function keysBox() {
  const open = showKeys; showKeys = false; const ready = KEY_GROUPS.filter((g) => keyState(g.id) === 'all').length;
  return h('details', { className: 'updates con', id: 'keys', open }, h('summary', {}, h('h3', {}, 'Console keys'), h('span', { className: 'small dim' }, ready ? `${ready} of ${KEY_GROUPS.length} added` : 'optional')), h('div', { className: 'in' },
    h('p', { className: 'small' }, 'You can use SaveSwap without these. A few formats are locked or signed with keys that belong to Sony, Nintendo or CodeBreaker, which SaveSwap does not include. For each one, this says what to do without them.'),
    h('ul', { className: 'small' }, KEY_GROUPS.map((g) => { const state = keyState(g.id); return h('li', {}, `${g.name}: `, h('b', {}, state === 'all' ? 'keys added' : state === 'open' && g.open.length ? 'can be opened, not written' : state === 'some' ? 'some keys missing' : 'no keys'), state !== 'all' && h('div', { className: 'dim' }, g.without)); })),
    h('p', { className: 'small' }, 'If you have keys, add any text or binary file that holds them. SaveSwap finds the ones it knows and keeps them on this device only.'),
    h('div', { className: 'bar' }, keysButton(), Object.keys(savedKeys()).length > 0 && h('button', { onclick: () => { if (!window.confirm('Remove the console keys from this device?')) return; setKeys({}); keyStore.save(); showKeys = true; render(); } }, 'Remove keys'))));
}

// ---------- updates ----------
// The apps look for updates themselves; the page only asks and shows. In a browser there is nothing to install, so it links to the downloads.
const updater = window.webkit?.messageHandlers?.update; const RELEASES = 'https://github.com/DrRetroMod/SaveSwap/releases/latest';
const U = { check: true, auto: true, found: null, busy: '', text: '' };
const askApp = async (name) => { try { return JSON.parse(await updater.postMessage(name)); } catch (e) { console.error(e); return { error: 'The update check did not work.' }; } };
async function checkUpdates(quiet) {
  if (U.busy) return; if (!quiet) { U.busy = 'Checking…'; U.text = ''; render(); }
  const r = await askApp(quiet ? 'launch' : 'check'); U.busy = ''; if (r.version) U.found = r.newer ? r : null;
  if (!quiet) U.text = r.error || (r.newer ? '' : 'You have the newest version.');
  if (quiet && r.newer && U.auto && !r.failed && !S.file && !S.batch) { await installUpdate(); return; }
  if (quiet && r.newer && (S.file || S.batch)) toast(`SaveSwap ${r.version} is available. You can install it under Formats.`); if (!quiet || r.newer) render();
}
async function installUpdate() {
  if (U.busy || !leaveOk()) return; const was = S.dirty; S.dirty = false; U.busy = 'Downloading and installing…'; U.text = ''; render();
  const r = await askApp('install'); U.busy = ''; U.text = r.error || r.done || ''; if (r.error) S.dirty = was; render();
}
function updatesBox() {
  if (!updater) return h('p', { className: 'small dim updates' }, `SaveSwap ${VERSION}. `, h('a', { href: RELEASES, target: '_blank', rel: 'noreferrer' }, 'Look for a newer version'));
  const box = (key, text) => h('label', { className: 'small' }, h('input', { type: 'checkbox', checked: U[key], onchange: (e) => { U[key] = e.target.checked; askApp(`${key}:${U[key] ? 'on' : 'off'}`); render(); } }), ` ${text}`);
  return h('section', { className: 'updates', id: 'updates' },
    U.found && h('p', {}, h('b', {}, `SaveSwap ${U.found.version} is available.`), ` You have ${VERSION}.`),
    h('div', { className: 'bar' }, U.found && h('button', { id: 'update-install', className: 'primary', disabled: !!U.busy, onclick: installUpdate }, 'Install and restart'),
      !U.found && h('span', { className: 'small dim' }, `SaveSwap ${VERSION}`), !U.found && h('button', { id: 'update-check', disabled: !!U.busy, onclick: () => checkUpdates(false) }, 'Check for updates'), h('span', { className: 'small', role: 'status' }, U.busy || U.text)),
    box('check', 'Check once a day when the app opens. This asks GitHub for the version number and sends nothing about your saves.'), U.check && box('auto', 'Install updates by itself and restart, if no save is open'));
}

// ---------- second screen ----------
// On a device with two screens, the Android app can show “Convert to” on the other one. Both are drawn by this page.
const screens = window.webkit?.messageHandlers?.second;
const wantSecond = (v) => { try { if (v === undefined) return localStorage.getItem('second') === 'on'; localStorage.setItem('second', v ? 'on' : 'off'); } catch { /* not stored */ } return v; };
function openSecond() {
  if (second || !screens?.has()) return; const w = window.open('about:blank'); if (!w) { wantSecond(false); return; }
  const d = w.document; d.documentElement.lang = 'en'; d.title = 'SaveSwap'; d.head.append(h('meta', { name: 'viewport', content: 'width=device-width, initial-scale=1' }), document.querySelector('style').cloneNode(true)); d.body.replaceChildren(h('main', { id: 'other' }));
  second = w; setTheme($('theme').value);
}
function closeSecond() { for (const i of second?.document.querySelectorAll('body>input') || []) document.querySelector('header').append(i); second = null; }
window.secondLost = () => { closeSecond(); render(); };
window.secondClosed = () => { closeSecond(); if (screens.has()) wantSecond(false); render(); }; // closed by hand, not unplugged
window.screensChanged = () => { if (wantSecond()) openSecond(); render(); };
const onSecond = () => !!(second && S.file && S.parts && !S.batch);
function secondView() {
  if (onSecond()) return targetPanel(getSystem(S.system));
  return h('div', { className: 'drop' }, h('h2', {}, S.batch ? 'Several saves are open' : S.file ? 'Almost there' : 'No save open'), h('p', { style: 'margin:8px auto' }, S.batch ? 'Choose their format on the other screen.' : S.file ? 'Choose the console and format on the other screen.' : 'Open a save on the other screen. The formats it can become show up here.'));
}
function screenBox(always) {
  if (!window.Android || (!always && !screens?.has())) return null;
  if (!screens) return h('p', { className: 'small dim updates' }, 'To use a second screen, install the newest SaveSwap app file from GitHub once. Updates from inside the app cannot add this.');
  return h('section', { className: 'updates' }, h('b', {}, 'Second screen'), screens.has()
    ? h('label', { className: 'small' }, h('input', { type: 'checkbox', id: 'second', checked: !!second, onchange: (e) => { wantSecond(e.target.checked); if (e.target.checked) openSecond(); else { closeSecond(); screens.close(); } render(); } }), ' Show “Convert to” on the other screen')
    : h('p', { className: 'small dim' }, 'No second screen found.'));
}

// ---------- Convert ----------
function convertView() {
  if (S.batch) return batchView();
  if (!S.file) {
    return h('div', { className: 'drop' },
      h('div', { className: 'cart', onclick: () => $('file').click() }, h('div', { className: 'label' }, h('b', {}, touch ? 'Open a save' : 'Drop a save here'), h('span', { className: 'small' }, '.sav .srm .sra .eep .fla .mpk .mcr .ps2 .psu .vmp .gci .vms .dsv .bkr and more'))),
      h('p', { className: 'note alpha' }, h('b', {}, 'Alpha version. '), 'Results can be wrong. Always back up your saves before you convert them, with this and every later version.'),
      h('h2', {}, 'Move a save between consoles, flash carts and emulators'),
      h('p', { style: 'margin:8px auto 18px' }, 'The app reads what is really inside the file and only offers formats that system uses. Your file stays on this device, and the original is never changed.'),
      h('div', { className: 'bar center' }, h('button', { className: 'primary', onclick: () => $('file').click() }, 'Open save…'), h('button', { onclick: () => $('folder').click() }, 'Open folder…')),
      h('p', { className: 'small dim', style: 'margin:14px auto 0' }, `3DS, Switch, Wii U, PS3, PS4, Vita and Xbox saves are folders. ${touch ? 'Open' : 'Drop'} the whole folder, or a zip of it. ${touch ? 'Open' : 'Drop'} several saves of one console to convert them together.`),
      screenBox(), updatesBox());
  }
  const sys = S.system && getSystem(S.system);
  const likely = [...new Set(S.found.candidates.map((c) => c.system))];
  const sysChoices = [{ value: '', label: 'Choose the console…' }, ...[...atoz(likely), ...SYSTEMS_AZ.filter((s) => !S.folder || s.folder || s.formats.some((f) => f.zip)).map((s) => s.id).filter((id) => !likely.includes(id))].map((id) => ({ value: id, label: getSystem(id).name + (likely.includes(id) && !S.found.certain ? ' (possible)' : '') }))];
  const left = h('section', {},
    h('div', { className: 'cart' }, h('div', { className: 'label' }, sys && h('span', { className: 'sys' }, sys.name), h('b', {}, S.file.name),
      h('span', { className: 'small' }, fmtSize(S.file.size), S.wrapper ? `, ${S.wrapper} removed` : '', S.parts ? `. Contains: ${contents(sys)}` : ''), dataMap(S.bytes))),
    h('div', { className: 'setup' },
      !S.error && !S.found.certain && !S.system && note(likely.length ? 'Several consoles use files like this one, so the file alone cannot tell which it is. Choose the console.' : S.folder ? 'Many consoles keep a save as a folder like this one. Choose the console it is for.' : 'This file was not recognized. If you know what it is, choose the console and format.'),
      S.zip && select('zip', `File in this zip (${S.zip.list.length})`, S.zip.at, [{ value: -1, label: 'The whole zip, as one save folder' }, ...S.zip.list.map((f, i) => ({ value: i, label: f.name }))], (v) => pickZip(Number(v))),
      S.zip && !S.folder && S.zip.list.length > 1 && h('button', { id: 'zipall', onclick: async () => { if (!leaveOk()) return; try { const all = []; for (const f of S.zip.list) all.push({ name: f.name.split('/').pop(), bytes: await f.data() }); S.dirty = false; await openFiles(all); } catch (e) { toast(fail(e)); } } }, `Convert all ${S.zip.list.length} files…`),
      S.bytes && isRaState(S.bytes) && !S.found.candidates.length && note('This is a RetroArch save state, not a save. The app can take the battery save out of states from Gambatte, Snes9x, mGBA and VBA-Next only.'),
      S.error && note(S.error, 'err'), /console keys/.test(S.error) && keysButton(),
      select('system', 'Console', S.system, sysChoices, pickSystem),
      sys && select('source', S.folder ? 'This folder is' : 'This file is', S.source, [...(S.source ? [] : [{ value: '', label: 'Choose the format…' }]), ...sys.formats.filter((f) => !f.writeOnly).map((f) => ({ value: f.id, label: f.name }))], async (v) => { if (leaveOk()) { S.source = v; await load(); } render(); }),
      inputsOf().map((i) => { const x = S.extras.find((e) => e.id === i.id) || S.extras.find((e) => !e.id && i.match.test(e.name)); return fileField(`in-${i.id}`, i.need ? i.label : `${i.label} (optional)`, i.hint, x, (name, bytes) => setExtra(i.id, name, bytes), i.text); }),
      S.notes.map((n) => note(n)), orderPreview(),
      S.dirty && note('Your edits are included in anything you convert now.')));
  return h('div', { className: 'cols' }, left, onSecond() ? h('section', {}, h('h2', {}, 'Convert to'), h('p', { className: 'dim' }, 'Choose the format on the other screen.')) : S.parts ? targetPanel(sys) : h('section', {}, h('h2', {}, 'Convert to'), h('p', { className: 'dim' }, 'Choices appear once the console and format are set.')));
}
function targetPanel(sys) {
  const list = targets(S.system, S.parts);
  if (!list.some((f) => f.id === S.target)) { S.target = (list.find((f) => f.id !== S.source) || list[0])?.id || ''; S.opts = {}; }
  let opts = []; let optError = '';
  try { opts = S.target ? optionsFor(S.system, S.target, S.parts) : []; } catch (e) { optError = fail(e); }
  opts.forEach((o) => { if (!(o.id in S.opts)) S.opts[o.id] = o.type === 'file' ? S.kept[o.id] ?? null : o.value; });
  const aim = sys.formats.find((f) => f.id === S.target); let lacking; try { lacking = aim?.keyIds?.(S.parts, S.opts).find((id) => !has(id)); } catch { lacking = ''; }
  const field = (o) => {
    if (o.type === 'file') return fileField(`opt-${o.id}`, o.label, o.hint, S.opts[o.id] ? { name: S.kept[`${o.id}Name`] || 'Added', bytes: S.opts[o.id] } : null, (name, bytes) => { S.opts[o.id] = bytes; S.kept[o.id] = bytes; S.kept[`${o.id}Name`] = name || (bytes ? 'Typed in' : ''); render(); }, o.text);
    if (o.type === 'text') return h('label', { className: 'f' }, h('span', {}, o.label), h('input', { type: 'text', id: `opt-${o.id}`, value: S.opts[o.id], oninput: (e) => { S.opts[o.id] = e.target.value; } }));
    return select(`opt-${o.id}`, o.label, S.opts[o.id], o.choices, (v) => { S.opts[o.id] = v; });
  };
  return h('section', {}, h('h2', {}, 'Convert to'), h('p', { className: 'dim small' }, `Formats used on ${sys.name} that can hold this save.`),
    h('div', { className: 'list', role: 'radiogroup', 'aria-label': 'Target format' }, list.map((f) => h('button', { className: 'pick', role: 'radio', id: `t-${f.id}`, 'aria-checked': String(f.id === S.target), onclick: () => { S.target = f.id; S.opts = {}; render(`t-${f.id}`); } },
      h('b', {}, f.name), h('span', { className: 'ext' }, f.ext.slice(0, 3).map((e) => `.${e}`).join(' ') || 'no extension'), h('small', {}, f.id === S.source ? `Same format as this file. ${f.usedBy}` : f.usedBy)))),
    optError && note(optError, 'err'), lacking && note(lacksText(lacking)), aim?.signs && !aim.signs() && note(UNSIGNED), (lacking || (aim?.signs && !aim.signs())) && keysButton(),
    h('div', { className: 'opts' }, opts.map(field)),
    h('div', { className: 'go' }, h('label', { className: 'f' }, h('span', {}, 'File name (match your game’s file name)'), h('input', { type: 'text', id: 'outname', value: S.outName, oninput: (e) => { S.outName = e.target.value; } })),
      h('button', { className: 'primary', id: 'go', disabled: !S.target || !!optError || !!lacking, onclick: doConvert }, 'Convert and save')), lastResult());
}

// ---------- editing helpers ----------
function change(part, bytes) { S.undo.push({ part, bytes: S.parts[part] }); let held = S.undo.reduce((n, u) => n + u.bytes.length, 0); while (S.undo.length > 1 && (S.undo.length > 200 || held > 268435456)) held -= S.undo.shift().bytes.length; S.redo = []; S.parts = { ...S.parts, [part]: bytes }; S.dirty = true; S.hits = null; }
const isEdited = () => !Object.keys(S.parts).every((k) => same(S.parts[k], S.original[k]));
function step(from, to) {
  const s = from.pop(); if (!s) return;
  to.push({ part: s.part, bytes: S.parts[s.part] }); S.parts = { ...S.parts, [s.part]: s.bytes }; S.part = s.part;
  S.cur = Math.min(S.cur, s.bytes.length - 1); S.anchor = S.cur; S.dirty = isEdited(); render();
}

// ---------- Saves on a memory card ----------
/** Saves deleted on the console whose name is still on the card. */
function gone(sys, part) {
  let names = []; try { names = sys.deleted?.(S.parts[part]) || []; } catch { names = []; }
  return names.length ? h('p', { className: 'small dim' }, `Deleted on the console, with the name still on the card: ${names.join(', ')}. This app does not restore them.`) : null;
}
function savesView() {
  if (!S.parts) return needFile('Open a memory card to list, export, delete or add saves.');
  const sys = getSystem(S.system); const views = cardViews(sys, S.parts);
  if (!views.length) return h('div', { className: 'wide' }, h('h2', {}, 'This is not a memory card'), h('p', {}, `${sys.name} saves opened here hold one game. There is no list of saves to manage.`));
  const single = sys.formats.filter((f) => !f.readOnly && f.options && targets(S.system, S.parts).includes(f) && optionsFor(S.system, f.id, S.parts).some((o) => o.id === 'entry'));
  return h('div', { className: 'wide' }, views.map((v, vi) => {
    let list; try { list = v.list(S.parts[v.part]); } catch (e) { return h('div', {}, h('h2', {}, sys.parts[v.part]), note(fail(e), 'err')); }
    const before = views.slice(0, vi).reduce((n, w) => n + w.list(S.parts[w.part]).length, 0);
    const rebuild = (next, msg) => { try { change(v.part, v.build(next, S.parts[v.part])); render(); toast(msg); } catch (e) { toast(fail(e)); } };
    return h('section', { style: 'margin-bottom:30px' },
      h('div', { className: 'bar' }, h('h2', {}, `${sys.parts[v.part]}: ${list.length} save${list.length === 1 ? '' : 's'}`), h('span', { className: 'gap' }),
        h('button', { onclick: () => { S.addTo = v; $('addfile').click(); } }, 'Add saves from file…'), vi === 0 && h('button', { disabled: !S.undo.length, onclick: () => step(S.undo, S.redo) }, 'Undo')),
      list.length ? h('div', { className: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Save', 'ID', 'Size', ''].map((t) => h('th', {}, t)))),
        h('tbody', {}, list.map((e, i) => h('tr', {}, h('td', {}, e.title || '(no title)'), h('td', { className: 'small' }, e.name), h('td', { className: 'small', style: 'white-space:nowrap' }, e.size),
          h('td', { className: 'act' }, single.length ? h('select', { 'aria-label': `Export ${e.title || e.name}`, onchange: async (ev) => { const id = ev.target.value; ev.target.value = ''; try { const r = await write(S.system, id, S.parts, { entry: before + i }); await saveAll(r.files, r.notes); } catch (err) { toast(fail(err)); } } }, h('option', { value: '' }, 'Export as…'), single.map((f) => h('option', { value: f.id }, `${f.name}${f.ext.length ? ` (.${f.ext[0]})` : ''}`))) : null,
            h('button', { 'aria-label': `Delete ${e.title || e.name}`, onclick: () => rebuild(list.filter((_, k) => k !== i), `Removed ${e.title || e.name}. Undo brings it back.`) }, 'Delete'))))))) : h('p', { className: 'dim' }, 'No saves.'), gone(sys, v.part));
  }), S.dirty && note('Changes are only in memory. Go to Convert to write the new card to a file.'));
}
async function addSaves(files) {
  const v = S.addTo; if (!v) return;
  try {
    const added = []; const stem = (n) => splitName(n)[0].toLowerCase(); const main = files.filter((f) => !helper(f.name));
    if (!main.length) throw new SaveError('Choose the save itself too, not only its .VMI file.');
    for (const f of main) {
      const u = await unwrap(f.bytes); const name = u.name || f.name;
      const hit = detect(u.bytes, name).candidates.find((c) => c.system === S.system);
      if (!hit) throw new SaveError(`${f.name} is not a save for ${getSystem(S.system).name}.`);
      const ctx = { name: splitName(name)[0] }; files.filter((x) => x !== f && stem(x.name) === stem(f.name)).forEach((x) => { const i = helper(x.name); if (i) ctx[i.id] = x.bytes; });
      const { parts } = await read(u.bytes, hit.system, hit.format, ctx);
      cardViews(getSystem(S.system), parts).forEach((w) => added.push(...w.list(parts[w.part])));
    }
    const now = v.list(S.parts[v.part]);
    const key = (e) => e.name + (S.system === 'n64' ? e.title : '');
    const fresh = added.filter((e, i) => !now.some((n) => key(n) === key(e)) && added.findIndex((x) => key(x) === key(e)) === i);
    if (fresh.length) change(v.part, v.build([...now, ...fresh], S.parts[v.part]));
    const skipped = added.length - fresh.length;
    render(); toast(`Added ${fresh.length} save${fresh.length === 1 ? '' : 's'}.${skipped ? ` Skipped ${skipped} already on this card; delete the old one first to replace it.` : ''}`);
  } catch (e) { toast(fail(e)); }
}

// ---------- Hex editor ----------
const ROW = 22;
const data = () => S.parts[S.part];
const selection = () => [Math.min(S.cur, S.anchor), Math.max(S.cur, S.anchor)];
function paint() {
  const box = $('hex'); if (!box) return;
  const b = data(); const orig = S.original[S.part]; const [a, z] = selection();
  const first = Math.max(0, Math.floor(box.scrollTop / ROW) - 4); const last = Math.min(Math.ceil(b.length / 16), first + Math.ceil(box.clientHeight / ROW) + 8);
  const rows = [h('div', { style: `height:${Math.ceil(b.length / 16) * ROW}px;width:1px` })];
  for (let r = first; r < last; r += 1) {
    const cells = [h('span', { className: 'o' }, (r * 16).toString(16).toUpperCase().padStart(6, '0'))]; const chars = [];
    for (let i = r * 16; i < r * 16 + 16; i += 1) {
      const has = i < b.length; const v = b[i];
      const cls = has ? `${v === 0 || v === 0xff ? ' zero' : ''}${orig[i] !== v ? ' chg' : ''}${i >= a && i <= z && a !== z ? ' sel' : ''}` : '';
      cells.push(h('span', { className: `h${cls}${i === S.cur && S.side === 'hex' ? ' cur' : ''}`, 'data-i': has ? i : undefined, 'data-s': 'hex' }, has ? v.toString(16).toUpperCase().padStart(2, '0') : ''));
      chars.push(h('span', { className: `c${cls}${i === S.cur && S.side === 'txt' ? ' cur' : ''}`, 'data-i': has ? i : undefined, 'data-s': 'txt' }, has ? (v > 31 && v < 127 ? String.fromCharCode(v) : '·') : ''));
    }
    rows.push(h('div', { className: 'row', style: `top:${r * ROW}px` }, cells, h('span', { className: 'sp' }, '  '), chars));
  }
  box.replaceChildren(...rows);
  const c = S.cur; const q = (n) => c + n <= b.length;
  $('insp').replaceChildren(...[['Offset', `0x${c.toString(16).toUpperCase()} (${c})`], ['Selected', fmtSize(z - a + 1)], ['8-bit', b[c]], ['16-bit little / big', q(2) ? `${u16(b, c, true)} / ${u16(b, c)}` : '–'], ['32-bit little / big', q(4) ? `${u32(b, c, true)} / ${u32(b, c)}` : '–']].map(([k, v]) => h('span', {}, `${k} `, h('b', {}, String(v)))));
  $('undo').disabled = !S.undo.length; $('redo').disabled = !S.redo.length;
}
function moveTo(i, extend) {
  S.cur = Math.max(0, Math.min(data().length - 1, i)); if (!extend) S.anchor = S.cur; S.nibble = 0;
  const box = $('hex'); const y = Math.floor(S.cur / 16) * ROW;
  if (y < box.scrollTop) box.scrollTop = y; else if (y + ROW > box.scrollTop + box.clientHeight) box.scrollTop = y + ROW - box.clientHeight;
  paint();
}
function setByte(v) { const n = data().slice(); n[S.cur] = v; change(S.part, n); }
function hexKey(e) {
  const jump = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -16, ArrowDown: 16, PageUp: -256, PageDown: 256 }[e.key];
  if (jump) { e.preventDefault(); moveTo(S.cur + jump, e.shiftKey); return; }
  if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); moveTo(e.key === 'Home' ? 0 : data().length - 1, e.shiftKey); return; }
  if (e.metaKey || e.ctrlKey) {
    const k = e.key.toLowerCase();
    if (k === 'z') { e.preventDefault(); if (e.shiftKey) step(S.redo, S.undo); else step(S.undo, S.redo); }
    if (k === 'c') { e.preventDefault(); const [a, z] = selection(); const s = data().slice(a, z + 1); copyText(S.side === 'txt' ? Array.from(s, (v) => (v > 31 && v < 127 ? String.fromCharCode(v) : '.')).join('') : Array.from(s, (v) => v.toString(16).toUpperCase().padStart(2, '0')).join(' ')).then(() => toast('Copied.'), () => toast('The clipboard is not available here.')); }
    return;
  }
  if (S.side === 'txt' && e.key.length === 1 && e.key >= ' ' && e.key <= '~') { e.preventDefault(); setByte(e.key.charCodeAt(0)); moveTo(S.cur + 1); } else if (S.side === 'hex' && /^[0-9a-f]$/i.test(e.key)) {
    e.preventDefault(); const d = parseInt(e.key, 16);
    if (S.nibble) { const n = data().slice(); n[S.cur] = (n[S.cur] & 0xf0) | d; S.parts = { ...S.parts, [S.part]: n }; moveTo(S.cur + 1); } else { setByte((d << 4) | (data()[S.cur] & 15)); S.anchor = S.cur; S.nibble = 1; paint(); }
  }
}
function findNext() {
  const t = S.find.trim(); if (!t) return;
  const asHex = /^([0-9a-f]{2}\s+)+[0-9a-f]{2}$/i.test(t); let want;
  try { want = toBytes(t, asHex ? 'hex' : 'text'); } catch (e) { toast(fail(e)); return; }
  const b = data(); const from = S.cur + 1; const i = findAll(b.subarray(from), want, !asHex, 1)[0]; const j = i === undefined ? findAll(b, want, !asHex, 1)[0] : i + from;
  if (j === undefined) toast(`“${t}” was not found.`); else select2(j, want.length);
}
function select2(at, len) { moveTo(at); S.anchor = Math.min(data().length - 1, at + len - 1); paint(); }
const off = (n) => n.toString(16).toUpperCase().padStart(6, '0');
const bytesText = (b) => Array.from(b.slice(0, 8), (v) => v.toString(16).toUpperCase().padStart(2, '0')).join(' ') + (b.length > 8 ? ' …' : '');
const TOOLS = [
  ['Look', [['findall', 'Find every match…'], ['compare', 'Compare with another file…'], ['sums', 'Checksums']]],
  ['Change bytes', [['number', 'Write a number or text here…'], ['fill', 'Fill the selection…'], ['xor', 'XOR the selection…'], ['patch', 'Patch: list or apply changes…'], ['erase', 'Erase everything…']]],
  ['Change layout', [['resize', 'Change the size…'], ['edge', 'Add or remove bytes at an end…'], ['swap2', 'Reverse every 2 bytes'], ['swap4', 'Reverse every 4 bytes (N64)'], ['swap8', 'Reverse every 8 bytes (GBA EEPROM)'], ['expand', 'Add a spare byte before each byte'], ['collapse', 'Keep only every second byte']]],
];
async function runTool(v) {
  const b = data(); const [a, z] = selection(); const put = (n) => { change(S.part, n); S.cur = Math.min(S.cur, n.length - 1); S.anchor = S.cur; };
  const sel = a === z ? `1 byte at ${off(a)}` : `${fmtSize(z - a + 1)} from ${off(a)} to ${off(z)}`; const filler = [['0', '00'], ['255', 'FF']];
  if (v === 'findall') {
    const r = await ask('Find every match', [{ id: 'value', label: 'Value', value: S.find, placeholder: 'Such as 9999, LINK or 5A 45' }, { id: 'kind', label: 'Look for it as', choices: KINDS }], 'Find'); if (!r) return;
    const want = toBytes(r.value, r.kind); const at = findAll(b, want, r.kind === 'text');
    S.hits = { title: `${at.length === 500 ? 'First 500' : at.length} match${at.length === 1 ? '' : 'es'} for “${r.value.trim()}”`, rows: at.map((i) => [i, want.length, bytesText(b.slice(i, i + 8))]) };
  } else if (v === 'compare') {
    const r = await ask('Compare with another file', [{ id: 'other', label: 'The other save', type: 'file', hint: 'Best with the same kind of file, such as a save from just before and just after you spent money.' }], 'Compare'); if (!r) return;
    const u = await unwrap(r.other.bytes); let o = null; let how = '';
    try { o = (await read(u.bytes, S.system, S.source, { ...S.ctx, name: splitName(r.other.name)[0] })).parts[S.part]; } catch { o = null; }
    if (!o) { const hit = detect(u.bytes, r.other.name).candidates.find((c) => c.system === S.system); try { o = hit && (await read(u.bytes, hit.system, hit.format, { name: r.other.name })).parts[S.part]; } catch { o = null; } }
    if (!o) { o = u.bytes; how = ' It was compared as raw bytes.'; }
    const d = diff(b, o); const extra = b.length === o.length ? '' : ` The sizes differ: ${fmtSize(b.length)} here, ${fmtSize(o.length)} there.`;
    S.hits = { title: `${d.total.toLocaleString('en-US')} byte${d.total === 1 ? '' : 's'} differ from ${r.other.name}.${extra}${how}`, rows: d.runs.slice(0, 500).map(([x, y]) => [x, y - x + 1, `${bytesText(b.slice(x, y + 1))}  →  ${bytesText(o.slice(x, y + 1))}`]) };
  } else if (v === 'sums') S.hits = a === z ? { title: 'Checksums of everything (select a range to check only that)', facts: sums(b) } : { title: `Checksums of ${sel}`, facts: sums(b.slice(a, z + 1)) };
  else if (v === 'number') {
    const r = await ask(`Write at ${off(a)}`, [{ id: 'value', label: 'Value' }, { id: 'kind', label: 'Write it as', choices: KINDS, value: 'u16le' }], 'Write'); if (!r) return;
    const w = toBytes(r.value, r.kind); if (a + w.length > b.length) throw new SaveError('This value would go past the end of the save.'); const n = b.slice(); n.set(w, a); put(n);
  } else if (v === 'fill' || v === 'xor') {
    const r = await ask(v === 'fill' ? 'Fill the selection' : 'XOR the selection', [{ id: 'value', label: v === 'fill' ? 'Hex bytes to repeat' : 'Hex key to repeat', value: '00' }], v === 'fill' ? 'Fill' : 'XOR', `Selected: ${sel}.`); if (!r) return;
    const k = toBytes(r.value, 'hex'); put(v === 'xor' ? xor(b, a, z, k) : b.map((x, i) => (i >= a && i <= z ? k[(i - a) % k.length] : x)));
  } else if (v === 'patch') {
    const orig = S.original[S.part]; const can = orig.length === b.length; const made = can ? patchText(orig, b) : '';
    const r = await ask('Patch', [{ id: 'text', label: 'One change per line: offset, then bytes, all in hex', rows: 10, value: made.length > 200000 ? '' : made }], 'Apply', made ? 'These are your changes so far. Copy them to use on another copy of this save, or paste other ones.' : 'Paste changes such as 0001A0: FF 07. Text after // is ignored.'); if (!r) return; put(patchApply(b, r.text));
  } else if (v === 'erase') { const r = await ask('Erase everything', [{ id: 'v', label: 'Fill with', choices: filler, value: '255' }], 'Erase', 'Every byte of this part is replaced. Undo brings it back.'); if (!r) return; put(filled(b.length, Number(r.v))); } else if (v === 'resize') {
    const r = await ask('Change the size', [{ id: 'n', label: 'New size in bytes', value: String(b.length) }, { id: 'v', label: 'Fill new space with', choices: filler }], 'Change'); if (!r) return;
    const n = Number(r.n.replace(/[,\s]/g, '')); if (!Number.isInteger(n) || n < 1 || n > 67108864) throw new SaveError('Type a size from 1 to 67,108,864 bytes.');
    const out = filled(n, Number(r.v)); out.set(b.slice(0, n)); put(out); toast(n < b.length ? `Cut ${fmtSize(b.length - n)} from the end.` : `Added ${fmtSize(n - b.length)} at the end.`);
  } else if (v === 'edge') {
    const r = await ask('Add or remove bytes', [{ id: 'do', label: 'What to do', choices: [['cutA', 'Remove from the start'], ['cutZ', 'Remove from the end'], ['addA', 'Add to the start'], ['addZ', 'Add to the end']] }, { id: 'n', label: 'How many bytes' }, { id: 'v', label: 'Fill new bytes with', choices: filler }], 'Apply', 'Useful for a header this app does not know.'); if (!r) return;
    const n = Number(r.n); if (!Number.isInteger(n) || n < 1 || n > 1048576) throw new SaveError('Type how many bytes, from 1 to 1,048,576.'); if (r.do.startsWith('cut') && n >= b.length) throw new SaveError('That would remove the whole save.');
    put({ cutA: () => b.slice(n), cutZ: () => b.slice(0, -n), addA: () => concat(filled(n, Number(r.v)), b), addZ: () => concat(b, filled(n, Number(r.v))) }[r.do]());
  } else if (v.startsWith('swap')) put(swapBytes(b, Number(v[4]))); else if (v === 'expand') put(expand(b, 0)); else if (v === 'collapse') put(collapse(b));
  else if (v === 'repair') put({ ps1: repairPs1, gc: repairGc }[S.system](b)); else if (v === 'revert') { put(S.original[S.part].slice()); S.dirty = isEdited(); }
}
function hitsPanel() {
  if (!S.hits) return null;
  return h('section', { className: 'hits', 'aria-label': 'Results' }, h('div', { className: 'bar' }, h('b', { role: 'status' }, S.hits.title), h('span', { className: 'gap' }), h('button', { onclick: () => { S.hits = null; render(); } }, 'Close')),
    S.hits.facts ? h('dl', {}, S.hits.facts.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])) : h('div', { className: 'rows' }, S.hits.rows.map(([at, len, t]) => h('button', { onclick: () => { select2(at, len); $('hex').focus({ preventScroll: true }); } }, h('b', {}, off(at)), h('span', {}, `${len} byte${len === 1 ? '' : 's'}`), h('span', {}, t)))));
}
function editView() {
  if (!S.parts) return needFile('Open a save to view and change its bytes.');
  const sys = getSystem(S.system);
  if (!S.parts[S.part]) [S.part] = Object.keys(S.parts);
  const tool = async (v) => { try { await runTool(v); render(); } catch (e) { render(); toast(fail(e)); } };
  const groups = [...TOOLS, ['Fix', [...(['ps1', 'gc'].includes(S.system) ? [['repair', 'Repair memory card checksums']] : []), ['revert', 'Undo all changes to this part']]]];
  const el = h('div', { className: 'edit' },
    h('div', { className: 'bar' },
      h('select', { id: 'part', 'aria-label': 'Part to edit', onchange: (e) => { S.part = e.target.value; S.cur = 0; S.anchor = 0; render(); } }, Object.keys(S.parts).map((k) => h('option', { value: k, selected: k === S.part }, `${label(sys, k)} (${fmtSize(S.parts[k].length)})`))),
      h('button', { id: 'undo', onclick: () => step(S.undo, S.redo) }, 'Undo'), h('button', { id: 'redo', onclick: () => step(S.redo, S.undo) }, 'Redo'),
      h('select', { id: 'tools', 'aria-label': 'Tools', onchange: (e) => { const v = e.target.value; e.target.value = ''; if (v) tool(v); } }, h('option', { value: '' }, 'Tools…'), groups.map(([label, list]) => h('optgroup', { label }, list.map(([v, l]) => h('option', { value: v }, l))))), h('span', { className: 'gap' }),
      h('input', { type: 'text', id: 'find', placeholder: 'Find text or 5A 45', 'aria-label': 'Find text or hex bytes', value: S.find, oninput: (e) => { S.find = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') findNext(); } }), h('button', { onclick: findNext }, 'Find'),
      h('input', { type: 'text', id: 'goto', placeholder: 'Go to offset (hex)', 'aria-label': 'Go to offset in hex', onkeydown: (e) => { if (e.key === 'Enter') { const n = parseInt(e.target.value, 16); if (Number.isNaN(n)) toast('Type an offset in hex, such as 1A0.'); else { moveTo(n); $('hex').focus(); } } } })),
    h('div', { id: 'hex', tabIndex: 0, role: 'application', 'aria-label': 'Hex editor', onscroll: paint, onkeydown: hexKey, onmousedown: (e) => { const t = e.target.closest('[data-i]'); if (t) { e.preventDefault(); $('hex').focus({ preventScroll: true }); S.side = t.dataset.s; moveTo(Number(t.dataset.i), e.shiftKey); } } }),
    h('div', { className: 'insp', id: 'insp' }), hitsPanel(),
    h('p', { className: 'small dim', style: 'margin:8px 0 0;max-width:none' }, 'Click a byte and type. Shift-click selects a range. Most games store their own checksum, so a hand edit can make a game reject the save. Keep a backup.'));
  return el;
}

// ---------- Format guide ----------
function guideView() {
  return h('div', { className: 'wide' }, updatesBox(), screenBox(true), keysBox(), h('h2', {}, 'Every format this app knows'),
    h('p', {}, 'Conversions only happen inside one console’s table, between formats that hold the same kind of save.'),
    h('p', {}, 'An extension does not say what is inside. RetroArch names nearly every save .srm, most other emulators use .sav, and both are usually the same raw data. The app checks size and contents instead.'),
    h('p', {}, 'Byte order matters for N64 SRAM and FlashRAM: cartridge dumps and most emulators store each group of 4 bytes in opposite order. EEPROM and Controller Pak saves are never swapped.'),
    CONSOLES.map((s) => h('details', { className: 'con' }, h('summary', {}, h('h3', {}, s.name), h('span', { className: 'small dim' }, `${formatsOf(s, getSystem(s.id)).length} ${formatsOf(s, getSystem(s.id)).length === 1 ? 'format' : 'formats'}`)), h('div', { className: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Format', 'Extensions', 'Used by', 'Holds'].map((t) => h('th', {}, t)))), h('tbody', {}, formatsOf(s, getSystem(s.id)).map((f) => h('tr', {}, h('td', {}, f.name, f.readOnly || f.writeOnly ? h('div', { className: 'small dim' }, f.readOnly ? `Read only. ${f.readOnly}` : `Write only. ${f.writeOnly}`) : null), h('td', { className: 'ext' }, f.ext.map((e) => `.${e}`).join(' ') || 'none'), h('td', { className: 'small' }, f.usedBy), h('td', { className: 'small' }, [...new Set(f.carries.map((k) => getSystem(s.id).parts[k].replace(/ \d$/, '')))].join(', '))))))))));
}

// ---------- frame ----------
function render(focusId) {
  const keep = focusId || second?.document.activeElement?.id || document.activeElement?.id; const other = second && $('other'); const top2 = other?.scrollTop; const scroll = $('hex')?.scrollTop; const top = $('main').scrollTop;
  document.querySelectorAll('[role=tab]').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.view === S.view)));
  const same = $('main').dataset.view === S.view;
  $('main').replaceChildren({ convert: convertView, saves: savesView, edit: editView, guide: guideView }[S.view]());
  $('main').dataset.view = S.view;
  $('main').scrollTop = same ? top : 0; if (other) { other.replaceChildren(secondView()); other.scrollTop = top2; }
  if (keep && $(keep)) $(keep).focus({ preventScroll: true });
  if ($('hex')) { if (same && scroll) $('hex').scrollTop = scroll; paint(); }
}
document.querySelectorAll('[role=tab]').forEach((t) => t.addEventListener('click', () => { S.view = t.dataset.view; $('toast').classList.remove('on'); render(); }));
$('theme').addEventListener('change', (e) => { setTheme(e.target.value); try { localStorage.setItem('theme', e.target.value); } catch { toast('The theme could not be stored, so choose it again next time.'); } }); setTheme(savedTheme());
$('open').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', (e) => guarded(async () => { const list = [...e.target.files]; e.target.value = ''; const f = await readFiles(list); if (f.length) await openFiles(f); }));
$('folder').addEventListener('change', (e) => guarded(async () => {
  const list = [...e.target.files]; e.target.value = ''; if (!list.length) return;
  if (list.reduce((n, f) => n + f.size, 0) > MAX) throw new SaveError('This folder holds more than 512 MB, which is too much for a save. Open just one game’s save folder.');
  await openFolder(list[0].webkitRelativePath.split('/')[0] || 'save', await Promise.all(list.map(async (f) => ({ name: f.webkitRelativePath || f.name, bytes: await readFile(f) }))));
}));
$('keyfile').addEventListener('change', (e) => guarded(async () => { const list = [...e.target.files]; e.target.value = ''; await addKeys(list); }));
$('addfile').addEventListener('change', (e) => guarded(async () => { const list = [...e.target.files]; e.target.value = ''; const f = await readFiles(list); if (f.length) await addSaves(f); }));
window.addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('over'); });
window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('over'); });
window.addEventListener('drop', (e) => {
  e.preventDefault(); document.body.classList.remove('over'); const list = [...e.dataTransfer.files];
  const dir = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry?.()).find((x) => x?.isDirectory); // must be read before anything waits
  guarded(async () => { if (dir) await openFolder(dir.name, (await walkEntry(dir, '', { files: [], size: 0 })).files); else { const f = await readFiles(list); if (f.length) await openFiles(f); } });
});
window.addEventListener('resize', paint);
window.addEventListener('beforeunload', (e) => { if (S.dirty) e.preventDefault(); });
// Used by the Mac app: opening a file from Finder, and asking before it quits.
const unbase = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
window.openSave = (name, b64) => guarded(async () => openFiles([await takeFile(new File([unbase(b64)], name))]));
window.openSaveFolder = (name, files) => guarded(() => openFolder(name, files.map((f) => ({ name: f.name, bytes: unbase(f.data) }))));
window.hasUnsavedEdits = () => S.dirty;
window.checkUpdates = () => { S.view = 'guide'; return checkUpdates(false); };
if (wantSecond()) openSecond();
render();
if (updater) askApp('state').then(({ check, auto }) => { U.check = check !== false; U.auto = auto !== false; render(); return checkUpdates(true); });
