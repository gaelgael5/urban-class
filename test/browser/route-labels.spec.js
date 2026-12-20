/**
 * Tracés et libellés des relations — trois défauts relevés pendant
 * l'intégration d'Ossie-studio (1.0.2) :
 *
 * - a202bf58 : plusieurs relations partant d'une même boîte sortaient
 *   par le même point, suivaient le même couloir, et leurs libellés
 *   se recouvraient ;
 * - 87dfe851 : la boucle d'une relation réflexive et son libellé
 *   passaient sous la boîte voisine ;
 * - 84585092 : sur une boîte par référence, un titre plus large que
 *   les attributs recouvrait l'icône de référence.
 *
 * Mesures lues dans le shadow DOM, comme les tickets : cadres des
 * boîtes, points des tracés, getBBox() des textes.
 */

import { beforeEach, describe, expect, it } from 'vitest';

import '../../src/index.ts';

const frames = () => new Promise((resolve) => {
  requestAnimationFrame(() => requestAnimationFrame(resolve));
});

/** Élément de `largeur` × `hauteur` px, zoom 1 ; attend le dessin et,
 * avec un résolveur, l'événement urban-class-resolved. */
async function monter(mermaid, {
  extend = null,
  resolver = null,
  readonly = true,
  largeur = 900,
  hauteur = 600
} = {}) {
  const element = document.createElement('urban-class');
  element.style.display = 'block';
  element.style.width = `${ largeur }px`;
  element.style.height = `${ hauteur }px`;
  document.body.appendChild(element);
  element.readonly = readonly;
  if (resolver !== null) {
    element.schemaResolver = resolver;
  }
  const resolu = new Promise((resolve) => {
    element.addEventListener('urban-class-resolved', resolve,
      { once: true });
  });
  element.setSource({ mermaid, extend });
  element.zoom = 1;
  await expect.poll(() => element.shadowRoot
    .querySelector('[data-item-id]')).not.toBeNull();
  if (resolver !== null) {
    await resolu;
  }
  await frames();
  return element;
}

const svgOf = (element) => element.shadowRoot.querySelector('svg');

/** Les boîtes dessinées : id → cadre (attributs du rect). */
function boites(element) {
  const out = {};
  for (const group of svgOf(element).querySelectorAll('[data-item-id]')) {
    const id = group.getAttribute('data-item-id');
    const rect = group.querySelector(':scope > rect');
    if (rect !== null && !id.startsWith('r-') && !id.includes('#')) {
      out[id] = {
        x: Number(rect.getAttribute('x')),
        y: Number(rect.getAttribute('y')),
        width: Number(rect.getAttribute('width')),
        height: Number(rect.getAttribute('height'))
      };
    }
  }
  return out;
}

/** Les relations dessinées : id, de, vers, points du tracé (la
 * dernière polyline du groupe ; la flèche d'association en est une
 * autre), cadre du libellé. */
function relations(element) {
  const model = element.getModel();
  return model.relations.map((relation) => {
    const group = svgOf(element)
      .querySelector(`[data-item-id="${ relation.id }"]`);
    const lines = group.querySelectorAll(':scope > polyline');
    const points = lines[lines.length - 1].getAttribute('points')
      .split(' ').map((pair) => pair.split(',').map(Number))
      .map(([ x, y ]) => ({ x, y }));
    const text = [ ...group.querySelectorAll(':scope > text') ]
      .find((node) => relation.label !== ''
        && node.textContent === relation.label);
    return {
      id: relation.id,
      from: relation.from,
      to: relation.to,
      label: relation.label,
      points,
      polyline: lines[lines.length - 1].getAttribute('points'),
      text: text ?? null,
      cadre: text === undefined ? null : text.getBBox()
    };
  });
}

const recouvre = (a, b, marge = 0) =>
  a.x < b.x + b.width - marge && b.x < a.x + a.width - marge
  && a.y < b.y + b.height - marge && b.y < a.y + a.height - marge;

/** Paires de libellés qui se recouvrent (vide attendu). */
function libellesRecouverts(element) {
  const avec = relations(element).filter((r) => r.cadre !== null);
  const paires = [];
  for (let i = 0; i < avec.length; i++) {
    for (let j = i + 1; j < avec.length; j++) {
      if (recouvre(avec[i].cadre, avec[j].cadre)) {
        paires.push(`${ avec[i].label } / ${ avec[j].label }`);
      }
    }
  }
  return paires;
}

/** Libellés recouverts par une boîte (dessinée par-dessus), y compris
 * leurs extrémités, ou qui sortent du dessin (vide attendu). */
function libellesCaches(element) {
  const cadres = boites(element);
  const vue = svgOf(element).viewBox.baseVal;
  const caches = [];
  for (const relation of relations(element)) {
    if (relation.cadre === null) {
      continue;
    }
    for (const [ id, cadre ] of Object.entries(cadres)) {
      if (recouvre(relation.cadre, cadre)) {
        caches.push(`${ relation.label } sous ${ id }`);
      }
    }
    const { x, y, width, height } = relation.cadre;
    if (x < 0 || y < 0 || x + width > vue.width
      || y + height > vue.height) {
      caches.push(`${ relation.label } hors du dessin`);
    }
  }
  return caches;
}

/** Segments communs à deux relations distinctes (vide attendu). */
function segmentsCommuns(element) {
  const segments = relations(element).flatMap((relation) =>
    relation.points.slice(1).map((b, i) => {
      const a = relation.points[i];
      const horizontal = a.y === b.y;
      return {
        id: relation.label || relation.id,
        horizontal,
        coord: horizontal ? a.y : a.x,
        lo: horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y),
        hi: horizontal ? Math.max(a.x, b.x) : Math.max(a.y, b.y)
      };
    }));
  const communs = [];
  for (let i = 0; i < segments.length; i++) {
    for (let j = i + 1; j < segments.length; j++) {
      const [ s, t ] = [ segments[i], segments[j] ];
      if (s.id !== t.id && s.horizontal === t.horizontal
        && Math.abs(s.coord - t.coord) < 4
        && Math.min(s.hi, t.hi) - Math.max(s.lo, t.lo) > 2) {
        communs.push(`${ s.id } / ${ t.id }`);
      }
    }
  }
  return communs;
}

/** Résolveur immédiat sur une table cle → schéma. */
const resolveur = (schemas) =>
  (reference) => Promise.resolve(schemas[reference.cle]);

/** Annexe : chaque boîte par référence, sur la clé `essai/<id>`. */
const parReference = (ids, extra = {}) => ({
  version: 1,
  items: Object.fromEntries(ids.map((id) => [ id, {
    contenu: 'reference',
    reference: { cle: `essai/${ id }`, type: 'dataset', nom: id },
    ...extra[id] ?? {}
  } ]))
});

beforeEach(() => {
  document.body.innerHTML = '';
  document.body.style.margin = '0';
});

// ---------------------------------------------------------------------
// a202bf58 — plusieurs relations partant d'une même boîte
// ---------------------------------------------------------------------

const ORIGINE = `classDiagram
  class Origine {
    +int id
    +string code
    +Cible1 premier
    +Cible3[] lignes
  }
  class Cible1 {
    +int id
  }
  class Cible2
  class Cible3 {
    +int quantite
  }
  class Base {
    +string uid
  }
  Origine --> "1" Cible1 : premier
  Origine --> "0..1" Cible2 : second
  Origine --> "*" Cible3 : lignes
  Base <|-- Cible3
`;

const ORIGINE_REFERENCE = `classDiagram
  class Origine
  class Cible1
  class Cible2
  class Cible3
  class Base
  Origine --> "1" Cible1 : premier
  Origine --> "0..1" Cible2 : second
  Origine --> "*" Cible3 : lignes
  Base <|-- Cible3
`;

const objet = (title, properties) => ({ title, type: 'object', properties });
const SCHEMAS_ORIGINE = {
  'essai/Origine': objet('Origine', {
    id: { type: 'integer' },
    code: { type: 'string' },
    premier: { type: 'string' },
    lignes: { type: 'array' }
  }),
  'essai/Cible1': objet('Cible1', { id: { type: 'integer' } }),
  'essai/Cible2': objet('Cible2', {}),
  'essai/Cible3': objet('Cible3', { quantite: { type: 'integer' } }),
  'essai/Base': objet('Base', { uid: { type: 'string' } })
};

/** Les critères du ticket sur le dessin courant. */
function attendreLisible(element) {
  expect(libellesRecouverts(element)).toEqual([]);
  expect(segmentsCommuns(element)).toEqual([]);
  expect(libellesCaches(element)).toEqual([]);
}

describe('plusieurs relations partant d\'une même boîte (a202bf58)', () => {
  it('reproduction du ticket : tracés distincts, libellés lisibles',
    async () => {
      const element = await monter(ORIGINE);
      attendreLisible(element);
      // chaque relation quitte Origine par son propre point
      const departs = relations(element)
        .filter((r) => r.from === 'Origine')
        .map((r) => `${ r.points[0].x },${ r.points[0].y }`);
      expect(new Set(departs).size).toBe(3);
      // la flèche d'héritage ne part plus du point où arrive « lignes »
      const [ lignes ] = relations(element).filter((r) => r.label === 'lignes');
      const [ heritage ] = relations(element)
        .filter((r) => r.from === 'Cible3');
      expect(heritage.points[0]).not.toEqual(
        lignes.points[lignes.points.length - 1]);
    });

  it('même résultat avec des boîtes par référence', async () => {
    const element = await monter(ORIGINE_REFERENCE, {
      extend: parReference(Object.keys(SCHEMAS_ORIGINE)
        .map((cle) => cle.slice('essai/'.length))),
      resolver: resolveur(SCHEMAS_ORIGINE)
    });
    await expect.poll(() => svgOf(element)
      .querySelectorAll('[data-item-id^="Origine#"]').length).toBe(4);
    await frames();
    attendreLisible(element);
  });

  it('même résultat après autoLayout()', async () => {
    const element = await monter(ORIGINE, { readonly: false });
    element.autoLayout();
    await frames();
    expect(Object.keys(element.getSource().extend.items)).toContain('Origine');
    attendreLisible(element);
  });

  it('une boîte d\'où ne part qu\'une relation garde son tracé',
    async () => {
      // tracés d'avant 1.1.1, rapportés aux cadres des boîtes : la
      // largeur d'une boîte dépend des polices de la machine
      const centre = (box) => box.x + box.width / 2;
      const bas = (box) => box.y + box.height;

      const simple = await monter('classDiagram\n  class A {\n    +int id\n'
        + '  }\n  class B\n  A --> "1" B : lien\n');
      const [ lien ] = relations(simple);
      const { A, B } = boites(simple);
      // du bas de A au bas de B, par un couloir sous les deux boîtes
      const couloir = Math.max(bas(A), bas(B)) + 24;
      expect(lien.polyline).toBe([
        `${ centre(A) },${ bas(A) }`, `${ centre(A) },${ couloir }`,
        `${ centre(B) },${ couloir }`, `${ centre(B) },${ bas(B) }`
      ].join(' '));
      // libellé au milieu de la longueur du tracé, au-dessus du couloir
      const longueur = (couloir - bas(A)) + (centre(B) - centre(A))
        + (couloir - bas(B));
      expect([ Number(lien.text.getAttribute('x')),
        Number(lien.text.getAttribute('y')),
        lien.text.getAttribute('text-anchor') ])
        .toEqual([ centre(A) + longueur / 2 - (couloir - bas(A)),
          couloir - 4, 'middle' ]);

      document.body.innerHTML = '';
      const er = await monter('erDiagram\n  CLIENT {\n    int id PK\n  }\n'
        + '  COMMANDE {\n    int id PK\n  }\n  CLIENT ||--o{ COMMANDE : passe\n');
      const [ passe ] = relations(er);
      const { CLIENT, COMMANDE } = boites(er);
      // tout droit, du milieu du bas de CLIENT au haut de COMMANDE
      expect(centre(COMMANDE)).toBe(centre(CLIENT));
      expect(passe.polyline).toBe(`${ centre(CLIENT) },${ bas(CLIENT) }`
        + ` ${ centre(CLIENT) },${ COMMANDE.y }`);
      expect([ Number(passe.text.getAttribute('x')),
        Number(passe.text.getAttribute('y')) ])
        .toEqual([ centre(CLIENT), (bas(CLIENT) + COMMANDE.y) / 2 - 4 ]);
    });

  it('les flèches d\'héritage vers une même classe gardent leur triangle'
    + ' commun', async () => {
    const element = await monter('classDiagram\n  class Animal\n'
      + '  class Chien\n  class Chat\n  Animal <|-- Chien\n'
      + '  Animal <|-- Chat\n');
    expect(relations(element).map((r) => r.polyline)).toEqual([
      '71,106 71,78 148,78 148,62',
      '225,106 225,78 148,78 148,62'
    ]);
  });

  it('les boîtes sans boucle gardent leur placement', async () => {
    const element = await monter(ORIGINE);
    expect(boites(element)).toEqual({
      Origine: { x: 16, y: 16, width: 161, height: 118 },
      Cible1: { x: 221, y: 16, width: 110, height: 64 },
      Cible2: { x: 375, y: 16, width: 110, height: 34 },
      Cible3: { x: 264, y: 190, width: 138, height: 64 },
      Base: { x: 529, y: 16, width: 122, height: 64 }
    });
  });

  it('deux relations entre les deux mêmes boîtes restent distinctes',
    async () => {
      const element = await monter('erDiagram\n  CLIENT {\n    int id PK\n'
        + '  }\n  ADRESSE {\n    int id PK\n  }\n'
        + '  CLIENT ||--o{ ADRESSE : livre_a\n'
        + '  CLIENT ||--o{ ADRESSE : facture_a\n');
      attendreLisible(element);
    });
});

// ---------------------------------------------------------------------
// 87dfe851 — relation d'une boîte vers elle-même
// ---------------------------------------------------------------------

const BOUCLE_ER = `erDiagram
  Noeud {
    int id PK
    int parent
    string code
  }
  Voisin {
    int id PK
  }
  Autre {
    int id PK
    int noeud_id FK
  }
  Noeud }o..|| Noeud : "parent_de"
  Autre }o--|| Noeud : "rattache"
`;

const BOUCLE_CLASSE = `classDiagram
  class Noeud {
    +int id
    +Noeud parent
  }
  class Voisin {
    +int id
  }
  Noeud --> "0..1" Noeud : parent
`;

/** Les critères du ticket : la boucle et son libellé ne passent sous
 * aucune autre boîte, le libellé se lit en entier. */
function boucleLisible(element, libelle) {
  const [ boucle ] = relations(element).filter((r) => r.label === libelle);
  expect(boucle.from).toBe(boucle.to);
  expect(libellesCaches(element)).toEqual([]);
  expect(libellesRecouverts(element)).toEqual([]);
  for (const [ id, cadre ] of Object.entries(boites(element))) {
    if (id === boucle.from) {
      continue;
    }
    // le tracé de la boucle reste hors des autres boîtes
    for (const point of boucle.points) {
      expect(point.x > cadre.x && point.x < cadre.x + cadre.width
        && point.y > cadre.y && point.y < cadre.y + cadre.height,
      `${ libelle } dans ${ id }`).toBe(false);
    }
  }
  return boucle;
}

describe('relation d\'une boîte vers elle-même (87dfe851)', () => {
  it('reproduction du ticket, entité-relation', async () => {
    const element = await monter(BOUCLE_ER, { hauteur: 500 });
    boucleLisible(element, 'parent_de');
  });

  it('reproduction du ticket, classes', async () => {
    const element = await monter(BOUCLE_CLASSE, { hauteur: 500 });
    boucleLisible(element, 'parent');
  });

  it('même résultat avec des boîtes par référence', async () => {
    const element = await monter(
      'erDiagram\n  Noeud\n  Voisin\n  Autre\n'
        + '  Noeud }o..|| Noeud : "parent_de"\n'
        + '  Autre }o--|| Noeud : "rattache"\n', {
        extend: parReference([ 'Noeud', 'Voisin', 'Autre' ]),
        resolver: resolveur({
          'essai/Noeud': objet('Noeud', {
            id: { type: 'integer', 'x-keys': [ 'PK' ] },
            parent: { type: 'integer' },
            code: { type: 'string' }
          }),
          'essai/Voisin': objet('Voisin', {
            id: { type: 'integer', 'x-keys': [ 'PK' ] }
          }),
          'essai/Autre': objet('Autre', {
            id: { type: 'integer', 'x-keys': [ 'PK' ] },
            noeud_id: { type: 'integer', 'x-keys': [ 'FK' ] }
          })
        })
      });
    await expect.poll(() => svgOf(element)
      .querySelectorAll('[data-item-id^="Noeud#"]').length).toBe(3);
    await frames();
    boucleLisible(element, 'parent_de');
  });

  it('même résultat après autoLayout()', async () => {
    for (const [ texte, libelle ] of [
      [ BOUCLE_ER, 'parent_de' ], [ BOUCLE_CLASSE, 'parent' ]
    ]) {
      document.body.innerHTML = '';
      const element = await monter(texte, { readonly: false });
      element.autoLayout();
      await frames();
      boucleLisible(element, libelle);
    }
  });

  it('une boîte voisine placée tout contre (annexe) : la boucle passe'
    + ' de l\'autre côté', async () => {
    const element = await monter(BOUCLE_CLASSE, {
      extend: { version: 1, items: {
        Noeud: { position: { x: 200, y: 40 } },
        Voisin: { position: { x: 382, y: 40 } }
      } }
    });
    const boucle = boucleLisible(element, 'parent');
    expect(boucle.points[1].x).toBeLessThan(200);
  });

  it('deux boucles sur une même boîte : deux libellés lisibles',
    async () => {
      const element = await monter('classDiagram\n  class Noeud {\n'
        + '    +int id\n  }\n  class Voisin\n  class Autre\n'
        + '  Noeud --> Noeud : parent\n  Noeud --> Noeud : suivant\n'
        + '  Autre --> Voisin : lien\n');
      boucleLisible(element, 'parent');
      boucleLisible(element, 'suivant');
    });
});

// ---------------------------------------------------------------------
// 84585092 — titre long et icône de référence
// ---------------------------------------------------------------------

const SCHEMAS_TITRES = {
  'essai/Court': objet('Court', {
    identifiant_tres_long_de_colonne: { type: 'integer', 'x-keys': [ 'PK' ] }
  }),
  'essai/Long': objet('Un titre de boîte bien plus long que ses attributs',
    { id: { type: 'integer', 'x-keys': [ 'PK' ] } })
};

/** Le titre (premier texte de la boîte) et l'icône de référence. */
function titreEtIcone(element, id) {
  const group = svgOf(element).querySelector(`[data-item-id="${ id }"]`);
  const titre = [ ...group.querySelectorAll(':scope > text') ]
    .find((node) => node.getAttribute('font-weight') === '700');
  const icone = svgOf(element)
    .querySelector(`.uc-reference[data-reference-for="${ id }"]`);
  return {
    boite: boites(element)[id],
    titre: titre.getBBox(),
    texte: titre.textContent,
    icone: icone.getBBox()
  };
}

/** Le critère 1 : le titre ne recouvre pas l'icône et tient entier
 * dans sa boîte. */
function titreLisible(element, id, texte) {
  const { boite, titre, texte: lu, icone } = titreEtIcone(element, id);
  expect(lu).toBe(texte);
  expect(recouvre(titre, icone), `${ id } : titre sur l'icône`).toBe(false);
  expect(titre.x).toBeGreaterThanOrEqual(boite.x);
  expect(titre.x + titre.width).toBeLessThanOrEqual(boite.x + boite.width);
}

describe('titre long et icône de référence (84585092)', () => {
  const montage = (options = {}) => monter('erDiagram\n  Court\n  Long\n', {
    extend: parReference([ 'Court', 'Long' ]),
    resolver: resolveur(SCHEMAS_TITRES),
    ...options
  });

  it('reproduction du ticket : le titre de « Long » laisse l\'icône'
    + ' visible', async () => {
    const element = await montage();
    titreLisible(element, 'Long', SCHEMAS_TITRES['essai/Long'].title);
    titreLisible(element, 'Court', 'Court');
  });

  it('« Court » garde sa largeur, une boîte sans référence n\'est pas'
    + ' élargie', async () => {
    const element = await montage();
    const temoin = await monter('erDiagram\n  Court {\n'
      + '    int identifiant_tres_long_de_colonne PK\n  }\n'
      + '  Long["Un titre de boîte bien plus long que ses attributs"] {\n'
      + '    int id PK\n  }\n');
    expect(boites(element).Court.width).toBe(boites(temoin).Court.width);
    // sans référence, le titre garde sa marge ordinaire (10 px)
    const long = boites(temoin).Long;
    const titre = svgOf(temoin).querySelector('[data-item-id="Long"] > text')
      .getBBox();
    expect(long.width - titre.width).toBeLessThanOrEqual(2 * 10 + 2);
    expect(boites(element).Long.width).toBeGreaterThan(long.width);
  });

  it('même résultat après autoLayout() et après un rechargement',
    async () => {
      const element = await montage({ readonly: false });
      element.autoLayout();
      await frames();
      titreLisible(element, 'Long', SCHEMAS_TITRES['essai/Long'].title);

      const plusLong = 'Un titre encore bien plus long que le précédent,'
        + ' pour voir';
      const resolu = new Promise((resolve) => {
        element.addEventListener('urban-class-resolved', resolve,
          { once: true });
      });
      element.schemaResolver = resolveur({
        ...SCHEMAS_TITRES,
        'essai/Long': { ...SCHEMAS_TITRES['essai/Long'], title: plusLong }
      });
      element.setSource(element.getSource());
      await resolu;
      await frames();
      titreLisible(element, 'Long', plusLong);
    });

  it('genre class, avec ou sans annotation', async () => {
    const titre = 'Un titre de classe bien plus long que ses attributs';
    const element = await monter('classDiagram\n  class Long\n'
      + '  class Note\n  <<une_annotation_bien_plus_longue>> Note\n', {
      extend: parReference([ 'Long', 'Note' ]),
      resolver: resolveur({
        'essai/Long': objet(titre, { id: { type: 'integer' } }),
        'essai/Note': objet('Note', { id: { type: 'integer' } })
      })
    });
    titreLisible(element, 'Long', titre);
    // l'annotation, première ligne de l'en-tête, laisse l'icône visible
    const { icone } = titreEtIcone(element, 'Note');
    const annotation = svgOf(element)
      .querySelector('[data-item-id="Note"] > text');
    expect(annotation.textContent).toBe('«une_annotation_bien_plus_longue»');
    expect(recouvre(annotation.getBBox(), icone)).toBe(false);
  });
});

// ---------------------------------------------------------------------
// a58bd4df — trois relations ou plus entre les deux mêmes boîtes
// ---------------------------------------------------------------------

const FAISCEAU_ER = `erDiagram
  CLIENT ||--o{ COMMANDE : passe
  CLIENT ||--o{ COMMANDE : reference
  CLIENT ||--o{ COMMANDE : lien
`;

const FAISCEAU_CLASSE = `classDiagram
  class Client
  class Commande
  Client --> Commande : passe
  Client --> Commande : reference
  Client --> Commande : lien
`;

const QUATRIEME_ER = '  CLIENT ||--o{ COMMANDE : quatrieme_relation\n';
const QUATRIEME_CLASSE = '  Client --> Commande : quatrieme_relation\n';

/** Les segments d'un tracé, en rectangles (largeur ou hauteur nulle). */
const segmentsDe = (points) => points.slice(1).map((b, i) => {
  const a = points[i];
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y)
  };
});

/** Distance entre deux rectangles (0 s'ils se touchent). */
const distance = (a, b) => Math.hypot(
  Math.max(0, a.x - (b.x + b.width), b.x - (a.x + a.width)),
  Math.max(0, a.y - (b.y + b.height), b.y - (a.y + a.height)));

/** Distance entre le cadre d'un libellé et un tracé. */
const eloignement = (cadre, points) =>
  Math.min(...segmentsDe(points).map((s) => distance(cadre, s)));

/** Un segment passe à travers le cadre d'un libellé. */
const traverse = (cadre, segment) =>
  segment.x < cadre.x + cadre.width && segment.x + segment.width > cadre.x
  && segment.y < cadre.y + cadre.height
  && segment.y + segment.height > cadre.y;

/** La place d'un marqueur d'extrémité (12 px, render/layout.ts
 * MARKER_SIZE) : le long du segment qui quitte la boîte. */
function marqueurs(points) {
  const zone = (bout, suivant) => {
    const dx = Math.sign(suivant.x - bout.x);
    const dy = Math.sign(suivant.y - bout.y);
    const fin = { x: bout.x + dx * 12, y: bout.y + dy * 12 };
    return {
      x: Math.min(bout.x, fin.x) - (dy !== 0 ? 6 : 0),
      y: Math.min(bout.y, fin.y) - (dx !== 0 ? 6 : 0),
      width: Math.abs(fin.x - bout.x) + (dy !== 0 ? 12 : 0),
      height: Math.abs(fin.y - bout.y) + (dx !== 0 ? 12 : 0)
    };
  };
  const n = points.length;
  return [ zone(points[0], points[1]), zone(points[n - 1], points[n - 2]) ];
}

/** Les critères 1 et 2 du ticket : aucun libellé ne traverse le tracé
 * d'une autre relation ni ne recouvre une boîte, un autre libellé ou un
 * marqueur d'extrémité ; le tracé le plus proche d'un libellé est le
 * sien. */
function faisceauLisible(element, nombre) {
  const toutes = relations(element);
  expect(toutes).toHaveLength(nombre);
  expect(libellesRecouverts(element)).toEqual([]);
  expect(libellesCaches(element)).toEqual([]);
  expect(segmentsCommuns(element)).toEqual([]);
  const defauts = [];
  for (const relation of toutes) {
    if (relation.label === '') {
      continue;
    }
    expect(relation.cadre, relation.label).not.toBeNull();
    for (const autre of toutes) {
      if (autre === relation) {
        continue;
      }
      if (segmentsDe(autre.points).some((s) => traverse(relation.cadre, s))) {
        defauts.push(`${ relation.label } traverse ${ autre.label }`);
      }
      if (eloignement(relation.cadre, autre.points)
        <= eloignement(relation.cadre, relation.points)) {
        defauts.push(`${ relation.label } plus près de ${ autre.label }`);
      }
    }
    for (const autre of toutes) {
      if (marqueurs(autre.points).some((zone) =>
        recouvre(relation.cadre, zone))) {
        defauts.push(`${ relation.label } sur un marqueur de ${ autre.label }`);
      }
    }
  }
  expect(defauts).toEqual([]);
}


describe('trois relations ou plus entre les deux mêmes boîtes (a58bd4df)',
  () => {
    it('reproduction du ticket, entité-relation', async () => {
      faisceauLisible(await monter(FAISCEAU_ER), 3);
    });

    it('reproduction du ticket, classes', async () => {
      faisceauLisible(await monter(FAISCEAU_CLASSE), 3);
    });

    it('quatre relations, les deux genres', async () => {
      faisceauLisible(await monter(FAISCEAU_ER + QUATRIEME_ER), 4);
      document.body.innerHTML = '';
      faisceauLisible(await monter(FAISCEAU_CLASSE + QUATRIEME_CLASSE), 4);
    });

    it('même résultat après autoLayout()', async () => {
      for (const texte of [ FAISCEAU_ER, FAISCEAU_CLASSE + QUATRIEME_CLASSE ]) {
        document.body.innerHTML = '';
        const element = await monter(texte, { readonly: false });
        element.autoLayout();
        await frames();
        expect(Object.keys(element.getSource().extend.items))
          .toHaveLength(2);
        faisceauLisible(element, element.getModel().relations.length);
      }
    });

    it('un faisceau qui partage son couloir avec d\'autres relations',
      async () => {
        // l'exemple « Relations (auto) » de la démo : livraison,
        // facturation et retour passent sous la rangée, avec client et
        // lignes
        const element = await monter(`classDiagram
  class Commande {
    +string id
    +Client client
    +Adresse livraison
    +Ligne[] lignes
  }
  class Client {
    +string nom
  }
  class Adresse
  class Ligne {
    +int quantite
  }
  class Element {
    +string uid
  }
  Commande --> "1" Client : client
  Commande --> "0..1" Adresse : livraison
  Commande --> Adresse : facturation
  Commande --> Adresse : retour
  Commande --> "*" Ligne : lignes
  Element <|-- Ligne
`);
        faisceauLisible(element, 6);
      });

    it('boîtes placées trop près par l\'annexe : elles restent où elles'
      + ' sont, aucun libellé n\'en recouvre un autre', async () => {
      const positions = {
        version: 1,
        items: {
          CLIENT: { position: { x: 16, y: 16 } },
          COMMANDE: { position: { x: 16, y: 106 } }
        }
      };
      for (const texte of [ FAISCEAU_ER, FAISCEAU_ER + QUATRIEME_ER ]) {
        document.body.innerHTML = '';
        const element = await monter(texte, {
          extend: structuredClone(positions)
        });
        expect(boites(element).CLIENT).toMatchObject({ x: 16, y: 16 });
        expect(boites(element).COMMANDE).toMatchObject({ x: 16, y: 106 });
        expect(element.getSource().extend.items).toEqual(positions.items);
        expect(libellesRecouverts(element)).toEqual([]);
      }
    });

    it('placées assez loin par l\'annexe : les libellés se lisent, les'
      + ' boîtes ne bougent pas', async () => {
      const element = await monter(FAISCEAU_ER + QUATRIEME_ER, {
        extend: {
          version: 1,
          items: {
            CLIENT: { position: { x: 40, y: 20 } },
            COMMANDE: { position: { x: 40, y: 220 } }
          }
        }
      });
      expect(boites(element).CLIENT).toMatchObject({ x: 40, y: 20 });
      expect(boites(element).COMMANDE).toMatchObject({ x: 40, y: 220 });
      faisceauLisible(element, 4);
    });

    it('une ou deux relations entre deux boîtes gardent leurs tracés et'
      + ' leurs libellés', async () => {
      // tracés et libellés d'avant le correctif, rapportés aux cadres
      // des boîtes (leur largeur dépend des polices de la machine)
      const centre = (box) => box.x + box.width / 2;
      const bas = (box) => box.y + box.height;
      const texte = (relation) => [ Number(relation.text.getAttribute('x')),
        Number(relation.text.getAttribute('y')),
        relation.text.getAttribute('text-anchor') ];

      const er = await monter('erDiagram\n  CLIENT ||--o{ COMMANDE : passe\n'
        + '  CLIENT ||--o{ COMMANDE : reference\n');
      const { CLIENT, COMMANDE } = boites(er);
      const c = centre(CLIENT);
      const milieu = (bas(CLIENT) + COMMANDE.y) / 2;
      const [ passe, reference ] = relations(er);
      expect(COMMANDE.y - bas(CLIENT)).toBe(56);
      expect(passe.polyline).toBe(`${ c - 8 },${ bas(CLIENT) } ${ c - 8 },${ COMMANDE.y }`);
      expect(reference.polyline)
        .toBe(`${ c + 8 },${ bas(CLIENT) } ${ c + 8 },${ COMMANDE.y }`);
      expect(texte(passe)).toEqual([ c - 14, milieu + 4, 'end' ]);
      expect(texte(reference)).toEqual([ c + 14, milieu + 4, 'start' ]);

      document.body.innerHTML = '';
      const classe = await monter('classDiagram\n  class Client\n'
        + '  class Commande\n  Client --> Commande : passe\n'
        + '  Client --> Commande : reference\n');
      const { Client, Commande } = boites(classe);
      const couloir = Math.max(bas(Client), bas(Commande)) + 24;
      const [ p, r ] = relations(classe);
      expect(p.polyline).toBe([
        `${ centre(Client) - 8 },${ bas(Client) }`,
        `${ centre(Client) - 8 },${ couloir + 4 }`,
        `${ centre(Commande) + 8 },${ couloir + 4 }`,
        `${ centre(Commande) + 8 },${ bas(Commande) }` ].join(' '));
      expect(r.polyline).toBe([
        `${ centre(Client) + 8 },${ bas(Client) }`,
        `${ centre(Client) + 8 },${ couloir - 4 }`,
        `${ centre(Commande) - 8 },${ couloir - 4 }`,
        `${ centre(Commande) - 8 },${ bas(Commande) }` ].join(' '));
      const entre = (centre(Client) + centre(Commande)) / 2;
      expect(texte(p)).toEqual([ entre, couloir + 4 + 4 + 11, 'middle' ]);
      expect(texte(r)).toEqual([ entre, couloir - 4 - 4, 'middle' ]);
    });
  });

// ---------------------------------------------------------------------
// ec74ab86 — cardinalités de points d'attache voisins
// ---------------------------------------------------------------------

/** L'exemple « Relations (auto) » du site de démonstration. */
const DEMO_RELATIONS = Object.values(import.meta.glob(
  '../../site/public/relations.mmd',
  { query: '?raw', import: 'default', eager: true }))[0];

/** Cas A : deux relations entre les deux mêmes boîtes. */
const CARD_A = `classDiagram
  class Commande
  class Adresse
  Commande "1" --> "0..1" Adresse : livraison
  Commande "1" --> "0..1" Adresse : facturation
`;

/** Cas B : trois relations entre les deux mêmes boîtes (faisceau). */
const CARD_B = `${ CARD_A }  Commande "1" --> "0..1" Adresse : retour
`;

/** Cas C : éventail, cardinalités larges du côté commun. */
const CARD_C = `classDiagram
  class Commande
  class Client
  class Adresse
  class Ligne
  Commande "0..1" --> "1" Client : client
  Commande "0..1" --> "1" Adresse : livraison
  Commande "0..*" --> "1" Ligne : lignes
`;

/** Cas D : deux rangées, sous une boîte parente. */
const CARD_D = `classDiagram
  class Base
  class Commande
  class Adresse
  Base <|-- Commande
  Base <|-- Adresse
  Commande "1" --> "0..1" Adresse : livraison
  Commande "1" --> "0..1" Adresse : facturation
`;

/** Les cardinalités dessinées : relation, texte, cadre (getBBox) et
 * le bout du tracé qu'elles qualifient (le plus proche des deux). */
function cardinalites(element, toutes = relations(element)) {
  return toutes.flatMap((relation) => {
    const group = svgOf(element)
      .querySelector(`[data-item-id="${ relation.id }"]`);
    const debut = relation.points[0];
    const fin = relation.points[relation.points.length - 1];
    return [ ...group.querySelectorAll(':scope > text') ]
      .filter((node) => node !== relation.text)
      .map((node) => {
        const cadre = node.getBBox();
        const centre = {
          x: cadre.x + cadre.width / 2,
          y: cadre.y + cadre.height / 2
        };
        const loin = (point) => Math.hypot(point.x - centre.x,
          point.y - centre.y);
        return {
          relation,
          texte: node.textContent,
          node,
          cadre,
          centre,
          bout: loin(debut) <= loin(fin) ? debut : fin,
          loin
        };
      });
  });
}

/** Les défauts de lecture des cardinalités (vide attendu) : une
 * cardinalité recouvre une autre cardinalité, un libellé ou une boîte,
 * un tracé d'une autre relation la traverse, ou elle est plus près
 * d'un autre bout de tracé que du sien. */
function cardinalitesIllisibles(element) {
  const toutes = relations(element);
  const cartes = cardinalites(element, toutes);
  const cadres = boites(element);
  const nom = (carte) => `${ carte.texte } (${ carte.relation.label
    || carte.relation.id })`;
  const bouts = toutes.flatMap((relation) => [ relation.points[0],
    relation.points[relation.points.length - 1] ]);
  const defauts = [];
  cartes.forEach((carte, i) => {
    for (const autre of cartes.slice(i + 1)) {
      if (recouvre(carte.cadre, autre.cadre)) {
        defauts.push(`${ nom(carte) } / ${ nom(autre) }`);
      }
    }
    for (const relation of toutes) {
      if (relation.cadre !== null && recouvre(carte.cadre, relation.cadre)) {
        defauts.push(`${ nom(carte) } sous le libellé ${ relation.label }`);
      }
      if (relation !== carte.relation && segmentsDe(relation.points)
        .some((segment) => traverse(carte.cadre, segment))) {
        defauts.push(`${ nom(carte) } traversée par ${ relation.label
          || relation.id }`);
      }
    }
    for (const [ id, cadre ] of Object.entries(cadres)) {
      if (recouvre(carte.cadre, cadre)) {
        defauts.push(`${ nom(carte) } sur ${ id }`);
      }
    }
    const propre = carte.loin(carte.bout);
    if (bouts.some((bout) => bout !== carte.bout
      && carte.loin(bout) <= propre)) {
      defauts.push(`${ nom(carte) } plus près d'un autre bout`);
    }
  });
  return defauts;
}

describe('cardinalités de points d\'attache voisins (ec74ab86)', () => {
  it('cas A à D du ticket : chaque cardinalité se lit', async () => {
    for (const [ texte, nombre ] of [ [ CARD_A, 4 ], [ CARD_B, 6 ],
      [ CARD_C, 6 ], [ CARD_D, 4 ] ]) {
      document.body.innerHTML = '';
      const element = await monter(texte);
      expect(cardinalites(element)).toHaveLength(nombre);
      expect(cardinalitesIllisibles(element), texte).toEqual([]);
      expect(libellesRecouverts(element)).toEqual([]);
    }
  });

  it('cardinalités longues, puis après autoLayout()', async () => {
    const longues = (texte) => texte.replaceAll('"0..1"', '"0..1000"')
      .replaceAll('"0..*"', '"1..100"');
    for (const texte of [ longues(CARD_A), longues(CARD_C) ]) {
      document.body.innerHTML = '';
      const element = await monter(texte, { readonly: false });
      expect(cardinalitesIllisibles(element), texte).toEqual([]);
      element.autoLayout();
      await frames();
      expect(cardinalitesIllisibles(element), texte).toEqual([]);
    }
  });

  it('boîtes placées par l\'annexe : elles ne bougent pas', async () => {
    const extend = {
      version: 1,
      items: {
        Commande: { position: { x: 16, y: 16 } },
        Adresse: { position: { x: 170, y: 16 } }
      }
    };
    const element = await monter(CARD_A, { extend });
    expect(boites(element).Commande).toMatchObject({ x: 16, y: 16 });
    expect(boites(element).Adresse).toMatchObject({ x: 170, y: 16 });
    expect(cardinalitesIllisibles(element)).toEqual([]);
    expect(element.getSource().extend).toEqual(extend);

    // trop de cardinalités pour le côté : rien ne bouge, rien ne casse
    document.body.innerHTML = '';
    const pleine = await monter(`classDiagram
  class Commande
  class Adresse
${ Array.from({ length: 6 }, () =>
    '  Commande "0..1000" --> "0..1000" Adresse\n').join('') }`, { extend });
    expect(boites(pleine).Commande).toMatchObject({ x: 16, y: 16 });
    expect(boites(pleine).Adresse).toMatchObject({ x: 170, y: 16 });
    expect(cardinalites(pleine)).toHaveLength(12);
    expect(pleine.getSource().extend).toEqual(extend);
  });

  it('une relation seule garde la place de ses cardinalités ; sans'
    + ' cardinalité, les points d\'attache gardent leur pas', async () => {
    const seule = await monter('classDiagram\n  class Commande\n'
      + '  class Adresse\n  Commande "1" --> "0..1" Adresse : livraison\n');
    const [ relation ] = relations(seule);
    const debut = relation.points[0];
    const fin = relation.points[relation.points.length - 1];
    const { Commande, Adresse } = boites(seule);
    expect(debut.x).toBe(Commande.x + Commande.width / 2);
    expect(fin.x).toBe(Adresse.x + Adresse.width / 2);
    const places = cardinalites(seule).map((carte) => [ carte.texte,
      Number(carte.node.getAttribute('x')),
      Number(carte.node.getAttribute('y')) ]);
    // 14 px le long du tracé, 10 px de côté, ligne de base 4 px plus bas
    expect(places).toEqual([
      [ '1', debut.x - 10, debut.y + 14 + 4 ],
      [ '0..1', fin.x - 10, fin.y + 14 + 4 ] ]);

    document.body.innerHTML = '';
    const sans = await monter(CARD_C.replace(/ "[^"]*"/g, ''));
    const departs = relations(sans).map((r) => r.points[0].x)
      .sort((a, b) => a - b);
    expect(departs[1] - departs[0]).toBe(16);
    expect(departs[2] - departs[1]).toBe(16);
  });

  it('l\'exemple « Relations (auto) » de la démo', async () => {
    const element = await monter(DEMO_RELATIONS);
    expect(cardinalites(element).filter((carte) => carte.texte === '0..1'))
      .toHaveLength(4);
    expect(cardinalitesIllisibles(element)).toEqual([]);
    expect(libellesRecouverts(element)).toEqual([]);
  });

  it('l\'export SVG place les cardinalités comme le dessin', async () => {
    const element = await monter(CARD_C);
    const dessin = cardinalites(element).map((carte) => [ carte.texte,
      Number(carte.node.getAttribute('x')),
      Number(carte.node.getAttribute('y')) ]);
    const { content } = await element.exportDiagram({ format: 'svg' });
    const svg = new DOMParser().parseFromString(content, 'image/svg+xml');
    const exportees = [ ...svg.querySelectorAll('text') ]
      .filter((node) => [ '0..1', '0..*', '1' ].includes(node.textContent))
      .map((node) => [ node.textContent, Number(node.getAttribute('x')),
        Number(node.getAttribute('y')) ]);
    // même dessin, à une translation près (marges de l'export)
    const [ , dx, dy ] = exportees[0];
    const [ , x0, y0 ] = dessin[0];
    expect(exportees.map(([ t, x, y ]) => [ t, x - dx, y - dy ]))
      .toEqual(dessin.map(([ t, x, y ]) => [ t, x - x0, y - y0 ]));
  });
});
