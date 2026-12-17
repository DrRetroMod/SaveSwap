// Converts several saves of one console in one go. Every file either ends up in the result or in the list of problems.
import { SaveError } from './bytes.js';
import { detect, optionsFor, read, splitName, targets, unwrap, verify, write } from './convert.js';
import { buildReport } from './report.js';
import { foreignState } from './refuse.js';
import { getFormat, getSystem } from './systems.js';

/** Consoles that could own every one of these files, best first. */
export function commonSystems(files) {
  const lists = files.map((f) => new Set(f.found.candidates.map((c) => c.system)));
  return lists.length ? [...lists[0]].filter((id) => !getSystem(id).folder && lists.every((l) => l.has(id))) : [];
}
export async function inspect(file) {
  const u = await unwrap(file.bytes); const name = u.name || file.name;
  return { ...file, inner: u.bytes, innerName: name, wrapper: u.wrapper, found: detect(u.bytes, name) };
}
const stem = (n) => splitName(n)[0].toLowerCase();
/** `extras` are helper files such as .VMI or .rtc, matched to a save by file name. */
export async function convertMany(files, system, target, { extras = [], version, opts = {}, onStep } = {}) {
  const sys = getSystem(system); const f = getFormat(sys, target); const done = []; const failed = []; const reports = []; const taken = new Set();
  const free = (name) => { let n = name; const [a, b] = splitName(name); for (let i = 2; taken.has(n.toLowerCase()); i += 1) n = `${a} (${i})${b ? `.${name.slice(name.lastIndexOf('.') + 1)}` : ''}`; taken.add(n.toLowerCase()); return n; };
  for (const [i, file] of files.entries()) {
    onStep?.(i, files.length);
    try {
      const why = foreignState(file.bytes, file.name); if (why) throw new SaveError(why);
      const x = file.inner ? file : await inspect(file); const hit = x.found.candidates.find((c) => c.system === system); if (!hit) throw new SaveError(`This does not look like a save for ${sys.name}.`);
      const src = getFormat(sys, hit.format); const ctx = { name: splitName(x.innerName)[0], file: x.innerName };
      (src.inputs || []).forEach((n) => { const e = extras.find((v) => n.match.test(v.name) && stem(v.name) === stem(file.name)); if (e) ctx[n.id] = e.bytes; });
      const r = await read(x.inner, system, hit.format, ctx); if (!targets(system, r.parts).includes(f)) throw new SaveError(`${f.name} cannot hold what is in this save.`);
      const choices = optionsFor(system, target, r.parts); const base = Object.fromEntries(choices.filter((o) => o.type !== 'file').map((o) => [o.id, opts[o.id] ?? o.value]));
      const entries = choices.find((o) => o.id === 'entry')?.choices.map((c) => c.value) ?? [null]; if (!entries.length) throw new SaveError('This memory card is empty.');
      for (const entry of entries) {
        const use = { ...opts, ...base, ...(entry === null ? {} : { entry }) }; const res = await write(system, target, r.parts, use, ctx.name); res.check = await verify(system, target, r.parts, res, use);
        if (res.check.level === 'differs') throw new SaveError(res.check.text);
        res.files = res.files.map((o) => ({ ...o, name: res.files.length > 1 ? o.name : free(o.name) })); done.push(...res.files.map((o) => ({ ...o, from: file.name })));
        reports.push(await buildReport({ version, source: { name: file.name, bytes: file.bytes, wrapper: x.wrapper }, system, from: hit.format, to: target, readNotes: r.notes, opts: use, result: res }));
      }
    } catch (e) { failed.push({ name: file.name, reason: e instanceof SaveError ? e.message : `Could not be converted (${e.message}).` }); }
  }
  return { files: done, failed, reports };
}
