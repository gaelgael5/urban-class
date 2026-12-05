/**
 * Écrit le modèle (getModel) de chaque fixture partagée en JSON,
 * pour le test de parité du parseur Python
 * (python/tests/test_parity.py). Les identifiants générés étant
 * déterministes des deux côtés, les JSON doivent être identiques.
 *
 * Usage :
 *   node --experimental-strip-types scripts/dump-ts-models.mjs <dossier>
 *
 * Les fixtures vivent dans test/fixtures/roundtrip/{class,er}/ ; le
 * dossier de sortie reprend les deux sous-dossiers.
 */

import {
  mkdirSync, readFileSync, readdirSync, writeFileSync
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseDiagram } from '../src/model/parse.ts';
import { UrbanClassDocument } from '../src/model/document.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURES = join(ROOT, 'test/fixtures/roundtrip');

const out = process.argv[2];
if (!out) {
  console.error('usage : dump-ts-models.mjs <dossier de sortie>');
  process.exit(2);
}

let count = 0;
for (const genre of [ 'class', 'er' ]) {
  const dir = join(FIXTURES, genre);
  mkdirSync(join(out, genre), { recursive: true });
  for (const file of readdirSync(dir)
    .filter((name) => name.endsWith('.mmd')).sort()) {
    const text = readFileSync(join(dir, file), 'utf8');
    const parsed = parseDiagram(text);
    if (!parsed.ok) {
      throw new Error(`${ genre }/${ file } : ${
        JSON.stringify(parsed.error) }`);
    }
    const model = new UrbanClassDocument(parsed, null).getModel();
    writeFileSync(
      join(out, genre, basename(file, '.mmd') + '.json'),
      JSON.stringify(model, null, 2));
    count++;
  }
}
console.log(`${ count } modèles écrits dans ${ out }`);
