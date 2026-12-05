/**
 * Le modèle du genre er (contrat, modele.Entity / Attribute /
 * Relation) : cardinalités des deux notations, entités implicites,
 * attributs à clés multiples et commentaires.
 */

import { describe, expect, it } from 'vitest';

import { parseDiagram } from '../../src/model/parse.ts';
import { UrbanClassDocument } from '../../src/model/document.ts';

function modelOf(text) {
  const parsed = parseDiagram(text);
  expect(parsed.ok, JSON.stringify(parsed.error ?? '')).toBe(true);
  return new UrbanClassDocument(parsed, null).getModel();
}

describe('modèle (genre er)', () => {
  it('lit entités, attributs, clés et commentaire', () => {
    const model = modelOf(`erDiagram
  VOITURE {
    string immatriculation PK "plaque #59; française"
    string conducteur_id FK, UK
    int annee
  }
`);
    expect(model.genre).toBe('er');
    const voiture = model.boxes[0];
    expect(voiture.kind).toBe('entity');
    expect(voiture.attributes).toHaveLength(3);
    expect(voiture.attributes[0]).toMatchObject({
      id: 'VOITURE#0',
      type: 'string',
      name: 'immatriculation',
      keys: [ 'PK' ],
      comment: 'plaque ; française'
    });
    expect(voiture.attributes[1].keys).toEqual([ 'FK', 'UK' ]);
    expect(voiture.attributes[2]).toMatchObject({
      keys: [], comment: null
    });
  });

  it('les deux notations de cardinalité donnent le même modèle', () => {
    const symbolic = modelOf(`erDiagram
  CAR ||--o{ DRIVER : allows
`);
    const textual = modelOf(`erDiagram
  CAR only one to zero or more DRIVER : allows
`);
    const clean = (relation) => ({
      from: relation.from,
      to: relation.to,
      cardinality_er: relation.cardinality_er,
      identifying: relation.identifying,
      label: relation.label
    });
    expect(clean(symbolic.relations[0])).toEqual(clean(textual.relations[0]));
    expect(symbolic.relations[0].cardinality_er)
      .toEqual({ from: 'exactly-one', to: 'zero-or-more' });
    expect(symbolic.relations[0].identifying).toBe(true);
  });

  it('`..` et « optionally to » : relation non identifiante', () => {
    const model = modelOf(`erDiagram
  A |o..o{ B : lie
  C many(0) optionally to 1 D : est
`);
    expect(model.relations[0].identifying).toBe(false);
    expect(model.relations[1].identifying).toBe(false);
    expect(model.relations[1].cardinality_er)
      .toEqual({ from: 'zero-or-more', to: 'exactly-one' });
  });

  it('une relation vers une entité non déclarée crée une entité'
    + ' implicite', () => {
    const model = modelOf(`erDiagram
  FACTURE ||--|{ LIGNE : contient
`);
    expect(model.boxes.map((box) => box.id))
      .toEqual([ 'FACTURE', 'LIGNE' ]);
  });

  it("lit l'alias, avec ou sans guillemets", () => {
    const model = modelOf(`erDiagram
  p[Person] {
    string nom
  }
  c["Compte client"]
`);
    expect(model.boxes[0].label).toBe('Person');
    expect(model.boxes[1].label).toBe('Compte client');
  });

  it('GENRE_MISMATCH conceptuel : pas de notes en er', () => {
    const model = modelOf(`erDiagram
  A ||--|| B : lie
`);
    expect(model.notes).toEqual([]);
  });
});
