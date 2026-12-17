// Bundles src/ into one self-contained HTML file. No dependencies.
// Modules are wrapped in functions and linked by name, so top-level names never clash.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { Script } from 'node:vm';

const done = new Map(); const out = [];
function add(file) {
  if (done.has(file)) return done.get(file);
  const id = `m${done.size}`; done.set(file, id);
  let src = readFileSync(file, 'utf8'); const names = new Set();
  src = src.replace(/^import\s+(\* as (\w+)|\{([^}]+)\})\s+from\s+'([^']+)';$/gm, (_, all, star, list, path) => {
    const dep = add(normalize(join(dirname(file), path)));
    return `const ${star || `{${list.trim().replace(/,$/, '')}}`} = ${dep};`;
  });
  src = src.replace(/^export (async function|function|const|class) (\w+)/gm, (_, kind, name) => { names.add(name); return `${kind} ${name}`; });
  if (/^(import|export) /m.test(src)) throw new Error(`Unsupported import/export in ${file}`);
  out.push(`const ${id} = (() => {\n${src}\nreturn { ${[...names].join(', ')} };\n})();`);
  return id;
}
add(normalize('src/ui/app.js'));
const js = `'use strict';\n${out.join('\n')}`.replace(/<\/script/g, '<\\/script').replace('__VERSION__', JSON.parse(readFileSync('package.json', 'utf8')).version);
new Script(js); // stops the build if the bundle would not run
const html = readFileSync('src/ui/index.html', 'utf8')
  .replace('/*CSS*/', () => readFileSync('src/ui/style.css', 'utf8')).replace('/*JS*/', () => js);
mkdirSync('dist', { recursive: true });
writeFileSync('dist/SaveSwap.html', html);
console.log(`dist/SaveSwap.html  ${(html.length / 1024).toFixed(0)} KB`);
