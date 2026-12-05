/**
 * Le modèle du contrat (section modele) : classes, membres,
 * relations, notes, fusion des déclarations multiples, classes
 * implicites, namespaces, annotations, génériques, libellés.
 */

import { describe, expect, it } from 'vitest';

import { parseDiagram } from '../../src/model/parse.ts';
import { UrbanClassDocument } from '../../src/model/document.ts';

function modelOf(text, extend = null) {
  const parsed = parseDiagram(text);
  expect(parsed.ok, JSON.stringify(parsed.error ?? '')).toBe(true);
  return new UrbanClassDocument(parsed, extend).getModel();
}

describe('modèle (genre class)', () => {
  it('lit classes, membres et relation', () => {
    const model = modelOf(`classDiagram
  class Commande {
    +String reference
    +total() Decimal
  }
  %% @r-1
  Commande "1" *-- "1..*" LigneCommande : contient
`);
    expect(model.genre).toBe('class');
    expect(model.boxes.map((box) => box.id))
      .toEqual([ 'Commande', 'LigneCommande' ]);

    const commande = model.boxes[0];
    expect(commande.label).toBe('Commande');
    expect(commande.members).toHaveLength(2);
    expect(commande.members[0]).toMatchObject({
      kind: 'attribute',
      id: 'Commande#0',
      visibility: '+',
      name: 'reference',
      type: 'String',
      parameters: null,
      classifier: null
    });
    expect(commande.members[1]).toMatchObject({
      kind: 'method',
      id: 'Commande#1',
      name: 'total',
      type: 'Decimal',
      parameters: ''
    });

    expect(model.relations).toHaveLength(1);
    expect(model.relations[0]).toMatchObject({
      id: 'r-1',
      from: 'Commande',
      to: 'LigneCommande',
      type_class: 'composition',
      label: 'contient',
      cardinality_class: { from: '1', to: '1..*' }
    });
  });

  it('oriente héritage vers le parent, composition depuis le tout', () => {
    const model = modelOf(`classDiagram
  Animal <|-- Chien
  Chat --|> Animal
`);
    expect(model.relations[0]).toMatchObject({
      from: 'Chien', to: 'Animal', type_class: 'inheritance'
    });
    expect(model.relations[1]).toMatchObject({
      from: 'Chat', to: 'Animal', type_class: 'inheritance'
    });
    const composition = modelOf(`classDiagram
  Commande *-- LigneCommande
  LigneCommande --* Panier
`);
    expect(composition.relations[0]).toMatchObject({
      from: 'Commande', to: 'LigneCommande', type_class: 'composition'
    });
    expect(composition.relations[1]).toMatchObject({
      from: 'Panier', to: 'LigneCommande', type_class: 'composition'
    });
  });

  it('reconnaît les 8 types de relation', () => {
    const model = modelOf(`classDiagram
  A <|-- B
  C *-- D
  E o-- F
  G --> H
  I ..> J
  K ..|> L
  M -- N
  O .. P
`);
    expect(model.relations.map((relation) => relation.type_class))
      .toEqual([
        'inheritance', 'composition', 'aggregation', 'association',
        'dependency', 'realization', 'link', 'link-dashed'
      ]);
  });

  it('fusionne deux déclarations de la même classe (comme Mermaid)', () => {
    const model = modelOf(`classDiagram
  class A {
    +int x
  }
  class A {
    +int y
  }
`);
    expect(model.boxes).toHaveLength(1);
    expect(model.boxes[0].members.map((member) => member.name))
      .toEqual([ 'x', 'y' ]);
    expect(model.boxes[0].members.map((member) => member.id))
      .toEqual([ 'A#0', 'A#1' ]);
  });

  it('crée une classe implicite pour une relation vers une inconnue',
    () => {
      const model = modelOf(`classDiagram
  Facture --> Client : adressée à
`);
      expect(model.boxes.map((box) => box.id))
        .toEqual([ 'Facture', 'Client' ]);
    });

  it('lit namespace, annotation, générique et libellé', () => {
    const model = modelOf(`classDiagram
  namespace Catalogue {
    class Produit
  }
  class Remise {
    <<interface>>
  }
  class panier["Panier #59; cie"]
  class Cache~K, V~
  <<service>> Cache
`);
    const byId = Object.fromEntries(
      model.boxes.map((box) => [ box.id, box ]));
    expect(byId.Produit.namespace).toBe('Catalogue');
    expect(byId.Remise.annotation).toBe('interface');
    expect(byId.panier.label).toBe('Panier ; cie');
    expect(byId.Cache.generic).toBe('K, V');
    expect(byId.Cache.annotation).toBe('service');
  });

  it('lit les membres en ligne et les classificateurs', () => {
    const model = modelOf(`classDiagram
  class Compte {
    -calculer()* Decimal
    +instance()$ Compte
  }
  Compte : +fermer() void
`);
    const members = model.boxes[0].members;
    expect(members[0].classifier).toBe('abstract');
    expect(members[1].classifier).toBe('static');
    expect(members[2]).toMatchObject({
      kind: 'method', name: 'fermer', id: 'Compte#2'
    });
  });

  it('lit les notes et la direction', () => {
    const model = modelOf(`classDiagram
  direction LR
  class Document
  note "Générale"
  %% @n-1
  note for Document "Ciblée"
`);
    expect(model.direction).toBe('LR');
    expect(model.notes).toHaveLength(2);
    expect(model.notes[0]).toMatchObject({ for: null, text: 'Générale' });
    expect(model.notes[1]).toMatchObject({
      id: 'n-1', for: 'Document', text: 'Ciblée'
    });
  });

  it('les identifiants générés sont déterministes', () => {
    const text = `classDiagram
  A --> B
  C --> D
`;
    const first = modelOf(text).relations.map((relation) => relation.id);
    const second = modelOf(text).relations.map((relation) => relation.id);
    expect(first).toEqual(second);
    expect(new Set(first).size).toBe(2);
    expect(first[0]).toMatch(/^r-[0-9a-z]{4,8}$/);
  });
});
