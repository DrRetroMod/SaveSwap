// Console keys. Some formats are locked or signed with keys that belong to the console’s maker. SaveSwap does not include them:
// people can add their own, and most things work without. Only a fingerprint (SHA-256) of each key is here, to recognize the right one. A key cannot be worked out from it.
import { SaveError, text } from './bytes.js';
import { sha256 } from './codecs.js';

/**
 * What can use keys, with the fingerprint of each key. `open`: the ones needed to open a file. `extra`: only used for a check, so never asked for.
 * `without`: what to do if you have no keys.
 */
export const KEY_GROUPS = [
  { id: 'psp', name: 'PSP saves', open: ['psp4', 'psp14', 'psp18', 'psp83', 'psp87', 'psp100', 'psp3pre', 'psp3post', 'psp5pre', 'psp5post'],
    without: 'Use a copy that is not locked, and open it as “Decrypted save data”. Apollo Save Tool exports one on a PSP or PS Vita. PPSSPP makes one if you set EncryptSave to False in its ppsspp.ini and save again in the game.',
    keys: {
    psp3: '4c7a2139d654b4f824f6f4ad8ceabe64ef6fcd820d8e5fdfb4f6333ee299e718',
    psp4: 'cde0d9b867277dbc3e036eff35a8db4df4613392007f50a4907fa466f3e0ff26',
    psp12: '1ba572cec5e2b8269704f2f7d2d5d7a0275e351d1085e961c191033632cc3ab1',
    psp14: 'a2bd9b8c819fc4bbfa58b804545a2df57fa0a961ab39fd11eb819b04536d93be',
    psp16: '127858b601267f1a9c2ae63fcc537b2caf68d692f3e11901a65f88e09f4c7ac4',
    psp18: '22e830fa0ac9b99cfd0706c7d907429f88f1de4b3605088d09e76c2ece69133f',
    psp83: '41250b98cc0f4fafd8bce7e0d81805eef7548f4300aac5f0e0a73c041d5d4fcd',
    psp87: '1f432ad17b09c699d536edbe334890d6b07012d8660f47aea3d94e6f3cde9485',
    psp100: '5855111a412d0aa6cf441adc1a80ea8db8a3fd8ba876e409b2dc10745775eeee',
    psp3after: '8919ede20cc185a3f1c2fd86eaa83d9df7076d73674363e07c14d84a4b337859',
    psp3pre: '942864b793d1c6df20378c22ccc65db5023716cbb9e9adb067c8f1e25b02136c',
    psp3post: '572076765f0929b07325e65d12b3dbcf849e35b9ab0e253bdc1647adaacaca9a',
    psp5after: '9f7bfa1f5136d4dfdd3a8322578dbbe5243bf4eb70428b101f27eb1144027461',
    psp5pre: 'a0bf478c1471e4115011e5e0f70d5e2d43c95e5ef2645d164b76ec3cd118ec10',
    psp5post: 'b58242561b16a8925126dbae5558dda53d6c275d712ee69f5bebce37c577af2d',
  } },
  { id: 'ps3', name: 'PS3 saves', open: ['ps3wrap'], extra: ['ps3sfo'],
    without: 'Use a copy that is not locked, such as a save from RPCS3 or one exported with Apollo Save Tool. If it still has a PARAM.PFD file, take that file out first. PS3 games that do not lock their files work without keys.',
    keys: {
    ps3wrap: 'dd700efd63b938f5dc56aafca237b7edfc18568b20c51d1510adf6a4aa78c0cb',
    ps3gen: '93b7ab90a6260c5c057c779c93306a8dab21a951230298123bf18c2948312aba',
    ps3sfo: '91ea5fdd9dd5879833c3bf095b8424ba4b558122150bc8f117c89c44c2702166',
  } },
  { id: 'psv', name: 'PS1 and PS2 saves for PS3, PSP and Vita (.psv, .vmp)', open: [],
    without: 'Opening works. New files are made without a signature. Apollo Save Tool can sign them on the console. For Apollo you can also use .mcs or .psu, which need no signature.',
    keys: {
    ps1psv: '1f8b74d1108dce2ee0317990b78ecd121fa03be241b85d7c9a8105c3aa5ad721',
    ps2psv: '3806191e4740714756ff1be70818ca24aaa81af2a174f631b0bc6700bbc859ed',
    psviv: '6e8b172d9e317db315cc7e16af39b48779afa2d9e11f7d3883f75b14be948c2f',
  } },
  { id: 'mcx', name: 'PocketStation for PS Vita (.mcx)', open: ['mcx'],
    without: 'To open one, use MemcardRex and save it as .mcr, which works here. This format cannot be written without keys, but the other PlayStation formats can.',
    keys: {
    mcx: '14d338de65de91a2e115c4bbe1b869ab16490e1713c43dc90afd7e0e218b23d1',
    mcxiv: '4a0398d68de26940c41a9c397f6ea1664662ec5d9fc2b1e2c256473ec3cf126d',
  } },
  { id: 'wii', name: 'Wii SD card saves', open: ['wii'],
    without: 'In Dolphin, choose Tools, Import Wii Save. Then right-click the game, choose Open Wii Save Folder, and open the save file from there. If the import fails, start the game in Dolphin once first.',
    keys: {
    wii: '02c596910cebf5af0a03fe6ab0b36c5ba2a4f2ff49abbf387998c5d31e350666',
  } },
  { id: 'cbs', name: 'CodeBreaker saves (.cbs)', open: ['cbs'],
    without: 'mymc+ can open this file and save it as .psu, which works here. Apollo Save Tool on a PS3 can do the same.',
    keys: {
    cbs: '1a4e9bdac392481979cf240d02079f368bba2c89b1abf47cd5c9060e265f93ec',
  } },
];
const SIZES = [16, 20, 256]; const IDS = new Map(KEY_GROUPS.flatMap((g) => Object.entries(g.keys).map(([id, print]) => [print, id])));
const held = new Map();
const hex = (b) => Array.from(b, (v) => v.toString(16).padStart(2, '0')).join('');

const groupOf = (id) => KEY_GROUPS.find((g) => g.id === id || id in g.keys);
/** True if every one of these keys is here. */
export const has = (...ids) => ids.every((id) => held.has(id));
/** How much of a group is here: all, open (enough to open files), some or none. */
export function keyState(group) {
  const g = groupOf(group); const ids = Object.keys(g.keys); if (ids.every((id) => held.has(id) || g.extra?.includes(id))) return 'all';
  return has(...g.open) ? 'open' : ids.some((id) => held.has(id)) ? 'some' : 'none';
}
export const lacksText = (id) => { const g = groupOf(id); return `This needs console keys for ${g.name}, which SaveSwap does not include. Without them: ${g.without} Or add your key file under Formats, Console keys.`; };
/** One key, or a message that says what to do without it. */
export function secret(id) { const k = held.get(id); if (k) return k; throw new SaveError(lacksText(id)); }
/** Puts keys in place without checking them. For keys checked before, and for tests. */
export function setKeys(list) { held.clear(); for (const [id, v] of Object.entries(list)) if (KEY_GROUPS.some((g) => id in g.keys)) held.set(id, typeof v === 'string' ? Uint8Array.from(v.match(/../g) || [], (x) => parseInt(x, 16)) : v); }
export const savedKeys = () => Object.fromEntries([...held].map(([id, v]) => [id, hex(v)]));
/** Looks for known keys in any file: hex text in any layout, or the bytes themselves. Returns the ids it found. */
export function findKeys(b) {
  if (b.length > 1 << 20) throw new SaveError('This file is too large to be a key file.');
  const runs = []; const t = text(b, 0, b.length);
  for (const m of t.matchAll(/(?:0x[0-9a-f]{1,2}[\s,;{}]*){16,}/gi)) runs.push(Uint8Array.from(m[0].match(/0x[0-9a-f]{1,2}/gi), (x) => parseInt(x, 16)));
  for (const m of t.matchAll(/(?:[0-9a-f]{2}[ \t:,-]?){16,}/gi)) { const d = m[0].replace(/[^0-9a-f]/gi, ''); runs.push(Uint8Array.from(d.match(/../g), (x) => parseInt(x, 16))); }
  if (b.length <= 4096) runs.push(b);
  const found = []; let left = 60000;
  for (const r of runs) for (const n of SIZES) for (let i = 0; i + n <= r.length && left > 0; i += 1) { left -= 1; const k = r.slice(i, i + n); const id = IDS.get(hex(sha256(k))); if (id) { held.set(id, k); found.push(id); } }
  return [...new Set(found)];
}
