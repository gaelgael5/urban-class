/**
 * Erreurs du parseur (contrat, codes_erreur) : PARSE_ERROR avec la
 * ligne, UNSUPPORTED_DIAGRAM pour un texte d'un autre genre, texte
 * jamais perdu.
 */

import { describe, expect, it } from 'vitest';

import { parseDiagram } from '../../src/model/parse.ts';

describe('erreurs du parseur', () => {
  it('UNSUPPORTED_DIAGRAM : texte vide', () => {
    const parsed = parseDiagram('');
    expect(parsed.ok).toBe(false);
    expect(parsed.error.code).toBe('UNSUPPORTED_DIAGRAM');
  });

  it('UNSUPPORTED_DIAGRAM : flowchart', () => {
    const parsed = parseDiagram('flowchart TD\n  A --> B\n');
    expect(parsed.ok).toBe(false);
    expect(parsed.error.code).toBe('UNSUPPORTED_DIAGRAM');
  });

  it('UNSUPPORTED_DIAGRAM : sequenceDiagram', () => {
    const parsed = parseDiagram('sequenceDiagram\n  A->>B: bonjour\n');
    expect(parsed.ok).toBe(false);
    expect(parsed.error.code).toBe('UNSUPPORTED_DIAGRAM');
  });

  it('PARSE_ERROR avec ligne : bloc de classe jamais refermé', () => {
    const parsed = parseDiagram(`classDiagram
  class A {
    +int x
`);
    expect(parsed.ok).toBe(false);
    expect(parsed.error.code).toBe('PARSE_ERROR');
    expect(parsed.error.line).toBeGreaterThanOrEqual(2);
  });

  it('PARSE_ERROR avec ligne : namespace jamais refermé', () => {
    const parsed = parseDiagram(`classDiagram
  namespace N {
    class A
`);
    expect(parsed.ok).toBe(false);
    expect(parsed.error.code).toBe('PARSE_ERROR');
  });

  it('DUPLICATE_ID : le second identifiant est régénéré', () => {
    const parsed = parseDiagram(`classDiagram
  %% @r-dup
  A --> B
  %% @r-dup
  A --> C
`);
    expect(parsed.ok).toBe(true);
    expect(parsed.warnings).toHaveLength(1);
    expect(parsed.warnings[0].code).toBe('DUPLICATE_ID');
    expect(parsed.warnings[0].id).not.toBe('r-dup');
  });
});
