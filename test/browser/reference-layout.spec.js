/**
 * Tickets « Boîtes par référence : placées comme des boîtes vides,
 * elles se chevauchent une fois leur contenu chargé » (dbd2a7cc) et
 * « autoLayout() ne tient pas compte du contenu résolu des boîtes par
 * référence » (fdad3b99). Reproduction des tickets : quatre entités
 * dont le contenu vient du délégué schemaResolver, sans position dans
 * l'annexe ; mesure par getBBox() de chaque boîte, comme le ticket.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { commands } from 'vitest/browser';

import '../../src/index.ts';

const TEXTE = `erDiagram
  Livre
  Auteur
  Editeur
  Emprunt
  Livre }o--|| Auteur : "ecrit_par"
  Livre }o--|| Editeur : "publie_par"
`;

const BOITES = [ 'Livre', 'Auteur', 'Editeur', 'Emprunt' ];

const annexe = (positions = {}) => ({
  version: 1,
  items: Object.fromEntries(BOITES.map((nom) => [ nom, {
    contenu: 'reference',
    reference: { cle: `bibli/${ nom }`, type: 'dataset', nom },
    ...positions[nom] === undefined ? {} : { position: positions[nom] }
  } ]))
});

const SCHEMAS = {
  'bibli/Livre': { title: 'Livre', type: 'object', properties: {
    id: { type: 'integer', 'x-keys': [ 'PK' ] },
    auteur_id: { type: 'integer', 'x-keys': [ 'FK' ] },
    editeur_id: { type: 'integer', 'x-keys': [ 'FK' ] },
    titre: { type: 'string' },
    isbn: { type: 'string' },
    pages: { type: 'integer' },
    paru_le: { type: 'string', format: 'date' },
    prix: { type: 'number' }
  } },
  'bibli/Auteur': { title: 'Auteur', type: 'object', properties: {
    id: { type: 'integer', 'x-keys': [ 'PK' ] },
    nom: { type: 'string' },
    ne_le: { type: 'string', format: 'date' },
    nationalite_d_origine: { type: 'string' }
  } },
  'bibli/Editeur': { title: 'Editeur', type: 'object', properties: {
    id: { type: 'integer', 'x-keys': [ 'PK' ] },
    nom: { type: 'string' },
    pays: { type: 'string' },
    adresse: { type: 'string' },
    ville: { type: 'string' },
    code_postal: { type: 'string' }
  } },
  'bibli/Emprunt': { title: 'Emprunt', type: 'object', properties: {
    id: { type: 'integer', 'x-keys': [ 'PK' ] },
    rendu: { type: 'boolean' }
  } }
};

/** Le résolveur du ticket : une promesse résolue tout de suite. */
const immediat = (schemas = SCHEMAS) =>
  (reference) => Promise.resolve(schemas[reference.cle]);

/** Le même, réglé après `delai` ms. */
const lent = (delai, schemas = SCHEMAS) => (reference) =>
  new Promise((resolve) => {
    setTimeout(() => resolve(schemas[reference.cle]), delai);
  });

const frames = () => new Promise((resolve) => {
  requestAnimationFrame(() => requestAnimationFrame(resolve));
});

const attendre = (ms) => new Promise((resolve) => {
  setTimeout(resolve, ms);
});

const prochainResolu = (element) => new Promise((resolve) => {
  element.addEventListener('urban-class-resolved',
    (event) => resolve(event.detail), { once: true });
});

/** Élément de 1200 × 700 px ; l'événement urban-class-resolved du
 * chargement est rendu par `resolu`. */
function monter({
  readonly = false,
  resolver = immediat(),
  extend = annexe(),
  mermaid = TEXTE,
  largeur = 1200,
  hauteur = 700
} = {}) {
  const element = document.createElement('urban-class');
  element.style.display = 'block';
  element.style.width = `${ largeur }px`;
  element.style.height = `${ hauteur }px`;
  document.body.appendChild(element);
  element.readonly = readonly;
  element.schemaResolver = resolver;
  const resolu = prochainResolu(element);
  element.setSource({ mermaid, extend });
  return { element, resolu };
}

/** Le cadre d'une boîte, par getBBox() comme dans le ticket. */
const cadre = (element, id) => {
  const box = element.shadowRoot
    .querySelector(`[data-item-id="${ id }"]`).getBBox();
  return { x: box.x, y: box.y, width: box.width, height: box.height };
};

const seChevauchent = (a, b) =>
  a.x < b.x + b.width && b.x < a.x + a.width
  && a.y < b.y + b.height && b.y < a.y + a.height;

/** Les paires de boîtes qui se chevauchent (vide attendu). */
const chevauchements = (element, ids = BOITES) => {
  const cadres = ids.map((id) => [ id, cadre(element, id) ]);
  const paires = [];
  for (let i = 0; i < cadres.length; i++) {
    for (let j = i + 1; j < cadres.length; j++) {
      if (seChevauchent(cadres[i][1], cadres[j][1])) {
        paires.push(`${ cadres[i][0] } / ${ cadres[j][0] }`);
      }
    }
  }
  return paires;
};

/** Le dessin montre le contenu résolu de Livre (8 attributs). */
const contenuDessine = async (element, lignes = 8) => {
  await expect.poll(() => element.shadowRoot
    .querySelectorAll('[data-item-id^="Livre#"]').length)
    .toBe(lignes);
  await frames();
};

const positionsAnnexe = (element) => Object.fromEntries(
  Object.entries(element.getSource().extend.items)
    .filter(([ , entry ]) => entry.position !== undefined)
    .map(([ id, entry ]) => [ id, entry.position ]));

const positionsAffichees = (element, ids = BOITES) => Object.fromEntries(
  element.getModel().boxes
    .filter((box) => ids.includes(box.id))
    .map((box) => [ box.id, box.position ]));

beforeEach(() => {
  document.body.innerHTML = '';
  document.body.style.margin = '0';
});

describe('boîtes par référence : placées d\'après leur taille réelle'
  + ' (dbd2a7cc)', () => {
  it('reproduction du ticket (lecture seule, résolution immédiate) :'
    + ' aucun chevauchement, rien d\'écrit dans l\'annexe', async () => {
    const { element, resolu } = monter({ readonly: true });
    expect(await resolu).toEqual({ failed: [] });
    await contenuDessine(element);
    expect(chevauchements(element)).toEqual([]);
    // les cadres sont ceux des boîtes pleines, pas des en-têtes seuls
    expect(cadre(element, 'Livre').height).toBeGreaterThan(100);
    // le modèle rend les places dessinées
    for (const id of BOITES) {
      const { x, y } = cadre(element, id);
      expect(positionsAffichees(element)[id], id).toEqual({ x, y });
    }
    // critère 7 : sans geste, aucune position écrite
    expect(positionsAnnexe(element)).toEqual({});
  });

  it('mêmes places que le témoin (contenu écrit dans le texte)',
    async () => {
      const { element, resolu } = monter({ readonly: true });
      await resolu;
      await contenuDessine(element);
      const temoin = document.createElement('urban-class');
      temoin.style.display = 'block';
      temoin.style.width = '1200px';
      temoin.style.height = '700px';
      document.body.appendChild(temoin);
      temoin.readonly = true;
      temoin.setSource({ mermaid: `erDiagram
  Livre {
    int id PK
    int auteur_id FK
    int editeur_id FK
    string titre
    string isbn
    int pages
    date paru_le
    decimal prix
  }
  Auteur {
    int id PK
    string nom
    date ne_le
    string nationalite_d_origine
  }
  Editeur {
    int id PK
    string nom
    string pays
    string adresse
    string ville
    string code_postal
  }
  Emprunt {
    int id PK
    bool rendu
  }
  Livre }o--|| Auteur : "ecrit_par"
  Livre }o--|| Editeur : "publie_par"
`, extend: null });
      await expect.poll(() => temoin.shadowRoot
        .querySelector('[data-item-id="Emprunt"]')).not.toBeNull();
      expect(positionsAffichees(element))
        .toEqual(positionsAffichees(temoin));
    });

  it('une boîte par référence qui a une position dans l\'annexe la'
    + ' garde ; les autres se placent sans la chevaucher', async () => {
    const { element, resolu } = monter({
      readonly: true,
      extend: annexe({ Livre: { x: 400, y: 240 } })
    });
    await resolu;
    await contenuDessine(element);
    expect(positionsAffichees(element).Livre).toEqual({ x: 400, y: 240 });
    expect(chevauchements(element)).toEqual([]);
    expect(positionsAnnexe(element)).toEqual({ Livre: { x: 400, y: 240 } });
  });

  it('diagramme mixte : les boîtes placées ne bougent pas, les boîtes'
    + ' par référence se placent sans les chevaucher', async () => {
    const mermaid = `${ TEXTE }  Lecteur {
    int id PK
    string nom
    string prenom
    string courriel
  }
  Emprunt }o--|| Lecteur : "par"
`;
    const extend = annexe({ Auteur: { x: 16, y: 16 } });
    extend.items.Lecteur = { position: { x: 320, y: 16 } };
    const { element, resolu } = monter({ readonly: true, mermaid, extend });
    await resolu;
    await contenuDessine(element);
    const affichees = positionsAffichees(element, [ ...BOITES, 'Lecteur' ]);
    expect(affichees.Auteur).toEqual({ x: 16, y: 16 });
    expect(affichees.Lecteur).toEqual({ x: 320, y: 16 });
    expect(chevauchements(element, [ ...BOITES, 'Lecteur' ])).toEqual([]);
  });

  it('résolution lente (500 ms) : en attendant, des en-têtes placés'
    + ' sans chevauchement et rien d\'écrit ; à l\'arrivée, aucun'
    + ' chevauchement', async () => {
    const { element, resolu } = monter({ readonly: true, resolver: lent(500) });
    await attendre(150);
    await frames();
    // pendant l'attente : les quatre boîtes sont dessinées en en-tête
    // seul, à des places provisoires
    for (const id of BOITES) {
      expect(element.shadowRoot
        .querySelectorAll(`[data-item-id^="${ id }#"]`).length, id).toBe(0);
      const { x, y } = cadre(element, id);
      expect(positionsAffichees(element)[id], id).toEqual({ x, y });
    }
    expect(chevauchements(element)).toEqual([]);
    expect(positionsAnnexe(element)).toEqual({});
    expect(await resolu).toEqual({ failed: [] });
    await contenuDessine(element);
    expect(chevauchements(element)).toEqual([]);
    expect(positionsAnnexe(element)).toEqual({});
  });

  it('résolution en échec pour une boîte : les autres se placent'
    + ' d\'après leur taille réelle, la boîte en échec ne chevauche'
    + ' rien', async () => {
    const erreurs = [];
    const resolver = (reference) => reference.cle === 'bibli/Emprunt'
      ? Promise.reject(new Error('introuvable'))
      : Promise.resolve(SCHEMAS[reference.cle]);
    const element = document.createElement('urban-class');
    element.style.display = 'block';
    element.style.width = '1200px';
    element.style.height = '700px';
    document.body.appendChild(element);
    element.addEventListener('urban-class-error', (event) => {
      erreurs.push(event.detail);
    });
    element.readonly = true;
    element.schemaResolver = resolver;
    const resolu = prochainResolu(element);
    element.setSource({ mermaid: TEXTE, extend: annexe() });
    expect(await resolu).toEqual({ failed: [ 'Emprunt' ] });
    await contenuDessine(element);
    expect(erreurs.map(({ code, id }) => ({ code, id })))
      .toEqual([ { code: 'REFERENCE_UNRESOLVED', id: 'Emprunt' } ]);
    expect(chevauchements(element)).toEqual([]);
  });

  it('rechargement avec une colonne de plus : aucun chevauchement, la'
    + ' boîte positionnée dans l\'annexe ne bouge pas', async () => {
    const extend = annexe({ Auteur: { x: 16, y: 16 } });
    const { element, resolu } = monter({ readonly: true, extend });
    await resolu;
    await contenuDessine(element);
    const plus = structuredClone(SCHEMAS);
    plus['bibli/Livre'].properties.langue = { type: 'string' };
    element.schemaResolver = immediat(plus);
    const resolu2 = prochainResolu(element);
    element.setSource({ mermaid: TEXTE, extend });
    await resolu2;
    await contenuDessine(element, 9);
    expect(positionsAffichees(element).Auteur).toEqual({ x: 16, y: 16 });
    expect(chevauchements(element)).toEqual([]);
  });

  it('résolveur posé après setSource : les boîtes déjà placées en'
    + ' en-tête seul sont replacées d\'après leur taille réelle',
  async () => {
    const element = document.createElement('urban-class');
    element.style.display = 'block';
    element.style.width = '1200px';
    element.style.height = '700px';
    document.body.appendChild(element);
    element.readonly = true;
    const echec = prochainResolu(element);
    element.setSource({ mermaid: TEXTE, extend: annexe() });
    expect((await echec).failed).toHaveLength(4);
    await frames();
    const resolu = prochainResolu(element);
    element.schemaResolver = immediat();
    expect(await resolu).toEqual({ failed: [] });
    await contenuDessine(element);
    expect(chevauchements(element)).toEqual([]);
    expect(positionsAnnexe(element)).toEqual({});
  });

  it('critère 10 (moveTo) : les places écrites pour les boîtes'
    + ' immobiles sont celles affichées, sans chevauchement', async () => {
    const { element, resolu } = monter();
    await resolu;
    await contenuDessine(element);
    const avant = positionsAffichees(element);
    element.moveTo('Emprunt', { x: 700, y: 400 });
    const ecrites = positionsAnnexe(element);
    expect(ecrites.Livre).toEqual(avant.Livre);
    expect(ecrites.Auteur).toEqual(avant.Auteur);
    expect(ecrites.Editeur).toEqual(avant.Editeur);
    expect(ecrites.Emprunt).toEqual({ x: 704, y: 400 });
    await frames();
    expect(chevauchements(element)).toEqual([]);
  });

  it('critère 10 (vraie souris) : glisser une seule boîte écrit, pour'
    + ' les autres, leurs places d\'après leur taille réelle', async () => {
    // l'iframe des tests est étroite : petit élément, zoom réduit, pour
    // que la souris atteigne la boîte
    const { element, resolu } = monter({ largeur: 400, hauteur: 300 });
    element.zoom = 0.4;
    await resolu;
    await contenuDessine(element);
    const avant = positionsAffichees(element);
    const titre = element.shadowRoot
      .querySelector('[data-item-id="Emprunt"] text')
      .getBoundingClientRect();
    const de = { x: titre.left + titre.width / 2, y: titre.top + titre.height / 2 };
    const vers = { x: de.x + 20, y: de.y + 60 };
    await commands.realMouse([
      { type: 'move', ...de },
      { type: 'down', ...de },
      { type: 'move', ...vers, steps: 8 },
      { type: 'up', ...vers }
    ], window.innerWidth);
    await expect.poll(() => positionsAnnexe(element).Emprunt)
      .not.toEqual(undefined);
    const ecrites = positionsAnnexe(element);
    expect(ecrites.Emprunt).not.toEqual(avant.Emprunt);
    expect({ Livre: ecrites.Livre, Auteur: ecrites.Auteur,
      Editeur: ecrites.Editeur })
      .toEqual({ Livre: avant.Livre, Auteur: avant.Auteur,
        Editeur: avant.Editeur });
    await frames();
    expect(chevauchements(element, [ 'Livre', 'Auteur', 'Editeur' ]))
      .toEqual([]);
  });
});

describe('autoLayout() et contenu résolu (fdad3b99)', () => {
  it('reproduction du ticket : après autoLayout(), aucun chevauchement'
    + ' et l\'annexe porte les places affichées', async () => {
    const { element, resolu } = monter();
    await resolu;
    await contenuDessine(element);
    let changes = 0;
    element.addEventListener('urban-class-change', () => changes++);
    element.autoLayout();
    expect(changes).toBe(1);
    await frames();
    expect(chevauchements(element)).toEqual([]);
    const ecrites = positionsAnnexe(element);
    expect(Object.keys(ecrites).sort()).toEqual([ ...BOITES ].sort());
    for (const id of BOITES) {
      const { x, y } = cadre(element, id);
      expect(ecrites[id], id).toEqual({ x, y });
    }
  });

  it('autoLayout() en désordre : les places écrites tiennent compte du'
    + ' contenu résolu', async () => {
    // places « boîtes vides » des versions précédentes, écrites dans
    // l'annexe : autoLayout() répare
    const { element, resolu } = monter({
      extend: annexe({
        Livre: { x: 170, y: 106 },
        Auteur: { x: 16, y: 16 },
        Editeur: { x: 170, y: 16 },
        Emprunt: { x: 324, y: 16 }
      })
    });
    await resolu;
    await contenuDessine(element);
    expect(chevauchements(element)).not.toEqual([]);
    element.autoLayout();
    await frames();
    expect(chevauchements(element)).toEqual([]);
    // annuler rend les places d'avant
    element.undo();
    await frames();
    expect(positionsAnnexe(element)).toEqual({
      Livre: { x: 170, y: 106 },
      Auteur: { x: 16, y: 16 },
      Editeur: { x: 170, y: 16 },
      Emprunt: { x: 324, y: 16 }
    });
  });

  it('autoLayout() avant la fin de la résolution : appliqué à'
    + ' l\'arrivée du contenu, en une seule action annulable',
  async () => {
    const { element, resolu } = monter({ resolver: lent(300) });
    await frames();
    let changes = 0;
    element.addEventListener('urban-class-change', () => changes++);
    element.autoLayout();
    // rien d'appliqué pendant l'attente : pas de places de boîtes vides
    expect(changes).toBe(0);
    expect(positionsAnnexe(element)).toEqual({});
    await resolu;
    expect(changes).toBe(1);
    await contenuDessine(element);
    expect(chevauchements(element)).toEqual([]);
    const ecrites = positionsAnnexe(element);
    for (const id of BOITES) {
      const { x, y } = cadre(element, id);
      expect(ecrites[id], id).toEqual({ x, y });
    }
    element.undo();
    expect(positionsAnnexe(element)).toEqual({});
  });

  it('autoLayout() pendant l\'attente : les refus restent immédiats',
    async () => {
      const { element, resolu } = monter({ resolver: lent(100) });
      await frames();
      expect(() => element.autoLayout([ 'Inconnue' ]))
        .toThrow(expect.objectContaining({ code: 'UNKNOWN_ID' }));
      element.readonly = true;
      expect(() => element.autoLayout())
        .toThrow(expect.objectContaining({ code: 'READONLY' }));
      let changes = 0;
      element.addEventListener('urban-class-change', () => changes++);
      await resolu;
      await frames();
      expect(changes).toBe(0);
    });

  it('attente interrompue (résolveur retiré) : l\'autoLayout() demandé'
    + ' s\'applique aussitôt, sur les tailles dessinées', async () => {
    const { element } = monter({ resolver: lent(200) });
    await frames();
    element.autoLayout();
    let changes = 0;
    element.addEventListener('urban-class-change', () => changes++);
    element.schemaResolver = null;
    expect(changes).toBe(1);
    await frames();
    expect(chevauchements(element)).toEqual([]);
    expect(Object.keys(positionsAnnexe(element)).sort())
      .toEqual([ ...BOITES ].sort());
    // la réponse tardive du résolveur retiré est ignorée
    await attendre(250);
    expect(changes).toBe(1);
  });

  it('setSource pendant l\'attente annule un autoLayout() demandé',
    async () => {
      const { element } = monter({ resolver: lent(200) });
      await frames();
      element.autoLayout();
      let changes = 0;
      element.addEventListener('urban-class-change', () => changes++);
      const resolu = prochainResolu(element);
      element.setSource({ mermaid: TEXTE, extend: annexe() });
      await resolu;
      await frames();
      expect(changes).toBe(0);
      expect(positionsAnnexe(element)).toEqual({});
    });

  it('autoLayout([Emprunt]) : seule la boîte donnée bouge, sans'
    + ' chevaucher les autres', async () => {
    const places = {
      Livre: { x: 16, y: 16 },
      Auteur: { x: 240, y: 16 },
      Editeur: { x: 544, y: 16 }
    };
    const { element, resolu } = monter({
      extend: annexe({ ...places, Emprunt: { x: 32, y: 32 } })
    });
    await resolu;
    await contenuDessine(element);
    expect(chevauchements(element)).toContain('Livre / Emprunt');
    element.autoLayout([ 'Emprunt' ]);
    await frames();
    const ecrites = positionsAnnexe(element);
    expect(ecrites.Livre).toEqual(places.Livre);
    expect(ecrites.Auteur).toEqual(places.Auteur);
    expect(ecrites.Editeur).toEqual(places.Editeur);
    expect(chevauchements(element)).toEqual([]);
  });
});
