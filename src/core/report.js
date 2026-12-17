// The conversion report: what went in, what came out, and what was checked. It is written only when the user asks for it.
import { fmtSize, hex } from './bytes.js';
import { sha256 } from './codecs.js';
import { getFormat, getSystem } from './systems.js';

export async function sha256Hex(b) {
  if (globalThis.crypto?.subtle) { try { return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', b))); } catch { /* a local page may not be allowed to use it */ } }
  return hex(sha256(b));
}
const side = (systemId, formatId) => { const s = getSystem(systemId); const f = getFormat(s, formatId); return { console: s.name, format: f.name, usedBy: f.usedBy, kind: f.kind }; };
/** `source` is the file as the user gave it: { name, bytes, wrapper }. `result` is what convert.write returned, plus `check`. */
export async function buildReport({ version, source, system, from, to, readNotes = [], opts = {}, edited = false, result }) {
  const sys = getSystem(system); const label = (k) => sys.parts[k] || k; const chosen = Object.entries(opts).filter(([, v]) => ['string', 'number'].includes(typeof v) && v !== '' && v !== 'off').map(([k, v]) => `${k} = ${v}`).filter((x) => !x.startsWith('key ='));
  const given = Object.entries(opts).filter(([, v]) => v instanceof Uint8Array).map(([k]) => k);
  return {
    app: 'SaveSwap', version, created: new Date().toISOString(),
    source: { file: source.name, size: source.bytes.length, sha256: await sha256Hex(source.bytes), ...side(system, from) },
    target: { ...side(system, to), files: await Promise.all(result.files.map(async (f) => ({ file: f.name, size: f.bytes.length, sha256: await sha256Hex(f.bytes) }))) },
    steps: [source.wrapper && `Removed ${source.wrapper}`, `Read as “${getFormat(sys, from).name}”`, edited && 'Included the edits made in the app', `Wrote as “${getFormat(sys, to).name}”`, chosen.length && `Options: ${chosen.join(', ')}`, given.length && `Used extra files for: ${given.join(', ')}`, opts.rzip === 'on' && 'Added RetroArch compression'].filter(Boolean),
    kept: result.kept.map(label), leftOut: result.lost.map(label), check: result.check, notes: [...new Set([...readNotes, ...result.notes])],
  };
}
const size = (n) => `${fmtSize(n)}${n >= 1024 ? ` (${n.toLocaleString('en-US')} bytes)` : ''}`;
export const reportText = (r) => [
  `SaveSwap ${r.version || ''} conversion report`.replace('  ', ' '), r.created, '',
  'Source', `  File: ${r.source.file}`, `  Console: ${r.source.console}`, `  Format: ${r.source.format}`, `  Used by: ${r.source.usedBy}`, `  Size: ${size(r.source.size)}`, `  SHA-256: ${r.source.sha256}`, '',
  'Result', `  Format: ${r.target.format}`, `  Used by: ${r.target.usedBy}`, ...r.target.files.flatMap((f) => [`  File: ${f.file}`, `    Size: ${size(f.size)}`, `    SHA-256: ${f.sha256}`]), '',
  'What was done', ...r.steps.map((s) => `  - ${s}`), '', `Kept: ${r.kept.join(', ') || 'nothing'}`, `Left out: ${r.leftOut.join(', ') || 'nothing'}`, '', `Check: ${r.check.text}`, ...(r.notes.length ? ['', 'Notes', ...r.notes.map((n) => `  - ${n}`)] : []), '',
].join('\n');
