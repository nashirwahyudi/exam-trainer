// npm run unmask: packs/*.dat -> readable packs/*.json (ignored by git), ready to edit
// npm run mask:   packs/*.json -> packs/*.dat, the file the app loads
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { mask } from '../mask.js';

const [from, to] = process.argv[2] === 'unmask' ? ['.dat', '.json'] : ['.json', '.dat'];
const dir = new URL('../packs/', import.meta.url);
for (const name of readdirSync(dir).filter((f) => f.endsWith(from))) {
  const bytes = mask(new Uint8Array(readFileSync(new URL(name, dir))));
  if (to === '.dat') JSON.parse(readFileSync(new URL(name, dir), 'utf8')); // stop on broken JSON
  const out = name.replace(from, to);
  writeFileSync(new URL(out, dir), bytes);
  console.log(`packs/${name} -> packs/${out}`);
}
