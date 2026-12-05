/**
 * Modification minimale (ticket « Parseur classDiagram », critère 2) :
 * après une modification, seul ce qui est touché change, plus les
 * identifiants ajoutés.
 */

import { describe, expect, it } from 'vitest';

import { parseDiagram } from '../../src/model/parse.ts';
import { UrbanClassDocument } from '../../src/model/document.ts';

describe('modification ciblée', () => {
  it("changer le libellé d'une relation ne réécrit que sa ligne, plus"
    + ' les identifiants ajoutés', () => {
    const text = `classDiagram
  %% commentaire conservé
  class A {
    +int x
  }
  class   B
  %% @r-1
  A --> B : ancien
  B --> C
`;
    const parsed = parseDiagram(text);
    expect(parsed.ok).toBe(true);
    const document = new UrbanClassDocument(parsed, null);
    document.setRelationLabel('r-1', 'nouveau');

    const lines = document.getMermaid().split('\n');
    expect(lines[1]).toBe('  %% commentaire conservé');
    expect(lines[5]).toBe('  class   B'); // ligne non touchée, telle quelle
    expect(lines[7]).toBe('  A --> B : nouveau');
    // l'identifiant généré de « B --> C » s'écrit à la modification
    expect(lines[8]).toMatch(/^ {2}%% @r-[0-9a-z]{4,8}$/);
    expect(lines[9]).toBe('  B --> C');
  });

  it("changer le texte d'une note, et l'id inconnu échoue en"
    + ' UNKNOWN_ID', () => {
    const text = `classDiagram
  class A
  %% @n-1
  note for A "avant"
`;
    const parsed = parseDiagram(text);
    const document = new UrbanClassDocument(parsed, null);
    document.setNoteText('n-1', 'après ; fin');

    expect(document.getMermaid()).toContain(
      'note for A "après #59; fin"');
    expect(() => document.setRelationLabel('absent', 'x'))
      .toThrowError(expect.objectContaining({ code: 'UNKNOWN_ID' }));
  });
});
