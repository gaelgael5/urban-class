/**
 * L'annexe `.extend.yaml` (contrat, formats.annexe) : positions lues
 * et rendues, entrées orphelines conservées et signalées, clés
 * inconnues conservées, annexe absente = annexe vide.
 */

import { describe, expect, it } from 'vitest';

import { parseDiagram } from '../../src/model/parse.ts';
import { UrbanClassDocument } from '../../src/model/document.ts';
import { normalizeExtend } from '../../src/model/extend.ts';

const TEXT = `classDiagram
  class A {
    +int x
  }
  class B
  %% @r-1
  A --> B
`;

function documentOf(extendYaml) {
  const parsed = parseDiagram(TEXT);
  expect(parsed.ok).toBe(true);
  const extend = extendYaml === null ? null : normalizeExtend(extendYaml);
  return new UrbanClassDocument(parsed, extend);
}

describe('annexe', () => {
  it('annexe absente → annexe vide', () => {
    const document = documentOf(null);
    expect(document.getExtend()).toEqual({ version: 1, items: {} });
  });

  it('les positions sont lues et exposées sur le modèle', () => {
    const document = documentOf(`version: 1
items:
  A:
    position: { x: 40, y: 56 }
`);
    const model = document.getModel();
    expect(model.boxes[0].position).toEqual({ x: 40, y: 56 });
    expect(model.boxes[0].extend.position).toEqual({ x: 40, y: 56 });
  });

  it('une entrée orpheline est conservée et signalée', () => {
    const document = documentOf(`version: 1
items:
  Disparue:
    position: { x: 1, y: 2 }
`);
    expect(document.orphanIds()).toEqual([ 'Disparue' ]);
    expect(document.getExtend().items.Disparue.position)
      .toEqual({ x: 1, y: 2 });
  });

  it('les clés inconnues sont conservées (item, diagram, racine)',
    () => {
      const document = documentOf(`version: 1
projet: ventes
diagram:
  references:
    - cle: domaines/ventes
      type: domaine
  revue: 2026-12-04
items:
  A:
    position: { x: 0, y: 0 }
    couleur: bleu
`);
      const extend = document.getExtend();
      expect(extend.projet).toBe('ventes');
      expect(extend.diagram.revue).toBeTruthy();
      expect(extend.diagram.references[0].cle).toBe('domaines/ventes');
      expect(extend.items.A.couleur).toBe('bleu');
    });

  it("l'entrée diagram est exposée par getModel().extend (copie)",
    () => {
      const document = documentOf(`version: 1
diagram:
  references:
    - cle: d/1
      type: domaine
items: {}
`);
      const model = document.getModel();
      expect(model.extend.references[0].cle).toBe('d/1');
      model.extend.references.push({ cle: 'x', type: 'y' });
      expect(document.getModel().extend.references).toHaveLength(1);
    });

  it("les positions mémorisées ne sont écrites qu'une fois le document"
    + ' touché', () => {
    const document = documentOf(null);
    document.rememberPosition('A', { x: 10, y: 20 });
    expect(document.getExtend().items.A).toBeUndefined();

    document.touch();
    expect(document.getExtend().items.A.position)
      .toEqual({ x: 10, y: 20 });
  });
});
