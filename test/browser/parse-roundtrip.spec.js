/**
 * Réécriture SANS PERTE (contrat, import_export.mermaid) : pour
 * chaque fixture partagée, `parse` puis `write` sans modification
 * rend EXACTEMENT le texte d'origine — indentation, commentaires,
 * lignes vides, lignes inconnues, CRLF et fin de fichier compris.
 */

import { describe, expect, it } from 'vitest';

import { parseDiagram } from '../../src/model/parse.ts';
import { UrbanClassDocument } from '../../src/model/document.ts';

const CLASS_FIXTURES = import.meta.glob(
  '../fixtures/roundtrip/class/*.mmd',
  { query: '?raw', import: 'default', eager: true });
const ER_FIXTURES = import.meta.glob(
  '../fixtures/roundtrip/er/*.mmd',
  { query: '?raw', import: 'default', eager: true });

function roundtrip(name, text) {
  const parsed = parseDiagram(text);
  expect(parsed.ok, `${ name } : ${ JSON.stringify(parsed.error ?? '') }`)
    .toBe(true);
  const document = new UrbanClassDocument(parsed, null);
  expect(document.getMermaid(), name).toBe(text);
}

describe('roundtrip sans perte (genre class)', () => {
  it('a au moins 15 fixtures', () => {
    expect(Object.keys(CLASS_FIXTURES).length).toBeGreaterThanOrEqual(15);
  });

  for (const [ path, text ] of Object.entries(CLASS_FIXTURES)) {
    it(path.split('/').pop(), () => {
      roundtrip(path, text);
    });
  }
});

describe('roundtrip sans perte (genre er)', () => {
  it('a au moins 10 fixtures', () => {
    expect(Object.keys(ER_FIXTURES).length).toBeGreaterThanOrEqual(10);
  });

  for (const [ path, text ] of Object.entries(ER_FIXTURES)) {
    it(path.split('/').pop(), () => {
      roundtrip(path, text);
    });
  }
});
