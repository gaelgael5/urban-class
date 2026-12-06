/**
 * Ticket « délégué search » (contrat commun urban-*) : search(texte)
 * asynchrone sur les boîtes et les relations, délégué search qui
 * reprend la main sur la recherche, select(id) aligné sur la famille
 * (émet urban-class-select, amène la sélection dans l'écran, rend un
 * booléen).
 */

import { beforeEach, describe, expect, it } from 'vitest';

import '../../src/index.ts';

const MERMAID = `classDiagram
  class Client {
    +String nomClient
  }
  class Commande["Bon de commande"]
  class CommandeFournisseur
  class LigneCommande
  class Article10["Article 10"]
  class Article9["Article 9"]
  class Etat["État client"]
  Client --> Commande : passe
  Client --> CommandeFournisseur : passe
  Commande *-- LigneCommande
  note for Client "client à vérifier"
`;

const EVENTS = [
  'urban-class-change', 'urban-class-select', 'urban-class-error',
  'urban-class-history', 'urban-class-zoom', 'urban-class-request'
];

function mount() {
  const element = document.createElement('urban-class');
  element.style.width = '600px';
  element.style.height = '400px';
  document.body.appendChild(element);
  return element;
}

const ready = async (element, source = { mermaid: MERMAID },
  first = 'data-item-id="C') => {
  element.setSource(source);
  await expect.poll(() => element.shadowRoot.innerHTML).toContain(first);
};

/** Compte les événements du contrat émis par l'élément. */
const recorder = (element) => {
  const seen = [];
  for (const name of EVENTS) {
    element.addEventListener(name, () => seen.push(name));
  }
  return seen;
};

/** Les identifiants des trois relations : les deux « passe » (dans
 * l'ordre des identifiants), puis la composition sans libellé. */
const relationsOf = (element) => {
  const relations = element.getModel().relations;
  const passe = relations.filter((relation) => relation.label === 'passe')
    .map((relation) => relation.id)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const composition = relations.find((relation) => relation.label === '');
  return { passe, composition: composition.id };
};

const ids = (matches) => matches.map((match) => match.id);

const frames = () => new Promise((resolve) => {
  requestAnimationFrame(() => requestAnimationFrame(resolve));
});

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('search(texte) sans délégué', () => {
  it('rend une promesse de { id, label } : boîtes et relations par'
    + ' libellé, casse et accents ignorés', async () => {
    const element = mount();
    await ready(element);
    const pending = element.search('CLIENT');
    expect(pending).toBeInstanceOf(Promise);
    // ni le membre nomClient, ni la note « client à vérifier »
    expect(await pending).toEqual([
      { id: 'Client', label: 'Client' },
      { id: 'Etat', label: 'État client' }
    ]);
    expect(await element.search('etat'))
      .toEqual([ { id: 'Etat', label: 'État client' } ]);
    // espaces répétés ignorés
    expect(await element.search('  bon   de  '))
      .toEqual([ { id: 'Commande', label: 'Bon de commande' } ]);
    expect(await element.search('zzz')).toEqual([]);
  });

  it("le libellé seul est cherché, pas l'identifiant ; une relation"
    + " sans libellé a son identifiant pour libellé", async () => {
    const element = mount();
    await ready(element);
    expect(await element.search('article10')).toEqual([]);
    expect(await element.search('Bon')).toEqual([
      { id: 'Commande', label: 'Bon de commande' }
    ]);
    const { passe, composition } = relationsOf(element);
    expect(await element.search('passe')).toEqual(
      passe.map((id) => ({ id, label: 'passe' })));
    expect(await element.search(composition))
      .toEqual([ { id: composition, label: composition } ]);
  });

  it("ordre : d'abord les libellés qui commencent par le texte, puis"
    + ' les autres ; alphabétique (numérique) puis identifiant',
  async () => {
    const element = mount();
    await ready(element);
    // CommandeFournisseur commence par « comm » : avant « Bon de
    // commande », pourtant premier dans l'alphabet
    expect(ids(await element.search('comm'))).toEqual([
      'CommandeFournisseur', 'Commande', 'LigneCommande'
    ]);
    // collation numérique : 9 avant 10
    expect(ids(await element.search('article')))
      .toEqual([ 'Article9', 'Article10' ]);
  });

  it('texte vide : tous les objets, par ordre alphabétique', async () => {
    const element = mount();
    await ready(element);
    const { passe, composition } = relationsOf(element);
    expect(ids(await element.search(''))).toEqual([
      'Article9', 'Article10', 'Commande', 'Client',
      'CommandeFournisseur', 'Etat', 'LigneCommande',
      ...passe, composition
    ]);
  });

  it('aucun diagramme chargé : liste vide', async () => {
    const element = mount();
    expect(await element.search('')).toEqual([]);
    element.setSource({ mermaid: 'sequenceDiagram\n  A->>B: x\n' });
    expect(await element.search('')).toEqual([]);
  });

  it("un texte qui n'est pas une chaîne fait rejeter la promesse"
    + ' (TypeError)', async () => {
    const element = mount();
    await ready(element);
    await expect(element.search(42)).rejects.toThrow(TypeError);
    await expect(element.search()).rejects.toThrow(TypeError);
  });

  it('lecture seule : ni document, ni sélection, ni événement',
    async () => {
      const element = mount();
      await ready(element);
      element.select('Client');
      const before = element.getSource();
      const seen = recorder(element);
      await element.search('client');
      await element.search('');
      expect(seen).toEqual([]);
      expect(element.getSource()).toEqual(before);
      expect(ids(element.getSelection())).toEqual([ 'Client' ]);
    });
});

describe('délégué search', () => {
  it('appelé une fois avec le texte et TOUS les objets : trouvés'
    + ' d\'abord (ordre par défaut), puis les autres', async () => {
    const element = mount();
    await ready(element);
    const defaut = ids(await element.search('client'));
    const calls = [];
    element.delegates = {
      search(texte, candidats) {
        calls.push({ texte, candidats });
        return [];
      }
    };
    expect(await element.search('client')).toEqual([]);
    expect(calls).toHaveLength(1);
    const { texte, candidats } = calls[0];
    expect(texte).toBe('client');
    const { passe, composition } = relationsOf(element);
    expect(candidats.map((c) => [ c.id, c.trouve ])).toEqual([
      [ 'Client', true ], [ 'Etat', true ],
      [ 'Article9', false ], [ 'Article10', false ],
      [ 'Commande', false ], [ 'CommandeFournisseur', false ],
      [ 'LigneCommande', false ],
      ...passe.map((id) => [ id, false ]), [ composition, false ]
    ]);
    // les trouvés redonnent exactement le résultat par défaut
    expect(candidats.filter((c) => c.trouve).map((c) => c.id))
      .toEqual(defaut);
    expect(candidats[1].label).toBe('État client');
  });

  it('objet : les données vivantes (boîte, ou relation avec from et'
    + ' to)', async () => {
    const element = mount();
    await ready(element);
    element.update('Client', { extend: {
      reference: { cle: 'APP-1', type: 'application' },
      responsable: 'X'
    } });
    let candidats = [];
    element.delegates = {
      search: (texte, liste) => {
        candidats = liste;
        return [];
      }
    };
    await element.search('');
    const client = candidats.find((c) => c.id === 'Client').objet;
    expect(client.kind).toBe('class');
    expect(client.members.map((member) => member.name))
      .toEqual([ 'nomClient' ]);
    expect(client.extend.reference.cle).toBe('APP-1');
    expect(client.extend.responsable).toBe('X');
    const { passe } = relationsOf(element);
    const relation = candidats.find((c) => c.id === passe[0]).objet;
    expect(relation.kind).toBe('relation');
    expect(relation.from).toBe('Client');
    expect([ 'Commande', 'CommandeFournisseur' ]).toContain(relation.to);
  });

  it('texte vide : tous les candidats ont trouve: true', async () => {
    const element = mount();
    await ready(element);
    const defaut = ids(await element.search(''));
    let candidats = [];
    element.delegates = {
      search: (texte, liste) => {
        candidats = liste;
        return [];
      }
    };
    await element.search('');
    expect(candidats.every((c) => c.trouve)).toBe(true);
    expect(candidats.map((c) => c.id)).toEqual(defaut);
  });

  it("l'ordre rendu par le délégué est respecté, objets non trouvés"
    + ' compris', async () => {
    const element = mount();
    await ready(element);
    const { passe } = relationsOf(element);
    element.delegates = {
      search: () => [ 'LigneCommande', 'Client', passe[1] ]
    };
    expect(await element.search('client')).toEqual([
      { id: 'LigneCommande', label: 'LigneCommande' },
      { id: 'Client', label: 'Client' },
      { id: passe[1], label: 'passe' }
    ]);
  });

  it('identifiants inconnus et doublons ignorés (la première place'
    + ' compte)', async () => {
    const element = mount();
    await ready(element);
    const note = element.getModel().notes[0].id;
    element.delegates = {
      search: () => [
        'Inconnue', 'Etat', 'Client#0', note, 'Client', 'Etat', 'Client'
      ]
    };
    expect(await element.search('')).toEqual([
      { id: 'Etat', label: 'État client' },
      { id: 'Client', label: 'Client' }
    ]);
  });

  it('délégué asynchrone : la réponse est attendue', async () => {
    const element = mount();
    await ready(element);
    element.delegates = {
      search: (texte, candidats) => new Promise((resolve) => {
        setTimeout(() => resolve(candidats
          .filter((c) => c.trouve).map((c) => c.id).reverse()), 10);
      })
    };
    expect(ids(await element.search('client')))
      .toEqual([ 'Etat', 'Client' ]);
  });

  it('rejet du délégué : search rejette avec la même erreur',
    async () => {
      const element = mount();
      await ready(element);
      const failure = new Error('service indisponible');
      element.delegates = { search: () => Promise.reject(failure) };
      await expect(element.search('a')).rejects.toBe(failure);
      // une exception levée tout de suite aussi
      element.delegates = {
        search: () => {
          throw failure;
        }
      };
      await expect(element.search('a')).rejects.toBe(failure);
    });

  it("retour qui n'est pas un tableau de chaînes : TypeError qui"
    + ' nomme le délégué search', async () => {
    const element = mount();
    await ready(element);
    for (const answer of [
      'Client', [ 'Client', 1 ], undefined, null,
      Promise.resolve({ 0: 'Client' })
    ]) {
      element.delegates = { search: () => answer };
      const error = await element.search('').then(
        () => null, (failure) => failure);
      expect(error).toBeInstanceOf(TypeError);
      expect(error.message).toMatch(/search/);
    }
  });

  it("aucun diagramme chargé : [] sans appeler le délégué", async () => {
    const element = mount();
    let called = 0;
    element.delegates = {
      search: () => {
        called++;
        return [ 'Client' ];
      }
    };
    expect(await element.search('client')).toEqual([]);
    element.setSource({ mermaid: 'sequenceDiagram\n  A->>B: x\n' });
    expect(await element.search('client')).toEqual([]);
    expect(called).toBe(0);
  });

  it("candidats et libellés du moment de l'appel", async () => {
    const element = mount();
    await ready(element);
    element.delegates = {
      search: async (texte, candidats) => {
        // l'hôte modifie le diagramme pendant que le délégué travaille
        element.update('Client', { label: 'Client renommé' });
        element.remove([ 'Etat' ]);
        return candidats.filter((c) => c.trouve).map((c) => c.id);
      }
    };
    expect(await element.search('client')).toEqual([
      { id: 'Client', label: 'Client' },
      { id: 'Etat', label: 'État client' }
    ]);
  });

  it('exemple du README : filtrer sur les objets reliés', async () => {
    const element = mount();
    await ready(element);
    element.update('Client', { extend: { responsable: 'X' } });
    element.delegates = {
      search(texte, candidats) {
        const parId = new Map(candidats.map((c) => [ c.id, c.objet ]));
        const responsableX = (id) =>
          parId.get(id)?.extend?.responsable === 'X';
        const relieAX = (id) => candidats.some(({ objet: r }) =>
          r.kind === 'relation'
          && ((r.from === id && responsableX(r.to))
            || (r.to === id && responsableX(r.from))));
        return candidats
          .filter((c) => c.trouve && relieAX(c.id))
          .map((c) => c.id);
      }
    };
    // LigneCommande est trouvée mais n'est reliée qu'à Commande
    expect(await element.search('comm')).toEqual([
      { id: 'CommandeFournisseur', label: 'CommandeFournisseur' },
      { id: 'Commande', label: 'Bon de commande' }
    ]);
  });

  it('lecture seule : ni document, ni sélection, ni événement',
    async () => {
      const element = mount();
      await ready(element);
      element.readonly = true;
      element.delegates = {
        search: (texte, candidats) => candidats.map((c) => c.id)
      };
      const before = element.getSource();
      const seen = recorder(element);
      expect(await element.search('client')).toHaveLength(10);
      expect(seen).toEqual([]);
      expect(element.getSource()).toEqual(before);
      expect(element.getSelection()).toEqual([]);
    });
});

describe('propriété delegates', () => {
  it('textEditor et schemaResolver restent des raccourcis de'
    + ' delegates', async () => {
    const element = mount();
    const search = () => [];
    element.delegates = { search };
    const editor = () => () => {};
    element.textEditor = editor;
    expect(element.delegates.textEditor).toBe(editor);
    expect(element.delegates.search).toBe(search);
    const resolver = async () => ({});
    element.schemaResolver = resolver;
    expect(element.delegates.schemaResolver).toBe(resolver);
    element.delegates = { search };
    expect(element.textEditor).toBeNull();
    expect(element.schemaResolver).toBeNull();
    element.delegates = null;
    expect(element.delegates).toEqual({});
  });

  it('delegates.textEditor est monté dans la fenêtre de propriétés',
    async () => {
      const element = mount();
      await ready(element);
      element.delegates = {
        textEditor: (container) => {
          const mark = document.createElement('div');
          mark.className = 'mon-editeur';
          container.appendChild(mark);
          return () => {};
        }
      };
      element.shadowRoot.querySelector('[data-item-id="Client"]')
        .dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await expect.poll(() => element.shadowRoot
        .querySelector('.mon-editeur')).not.toBeNull();
    });
});

describe('select(id)', () => {
  it('sélectionne comme un clic : émet urban-class-select, rend true,'
    + ' sans modifier le document', async () => {
    const element = mount();
    await ready(element);
    const before = element.getSource();
    const selected = [];
    const seen = recorder(element);
    element.addEventListener('urban-class-select', (event) => {
      selected.push(event.detail.items.map((item) => item.id));
      expect(typeof event.detail.apply).toBe('function');
    });
    expect(element.select('Commande')).toBe(true);
    expect(selected).toEqual([ [ 'Commande' ] ]);
    expect(seen).toEqual([ 'urban-class-select' ]);
    expect(ids(element.getSelection())).toEqual([ 'Commande' ]);
    expect(element.getSource()).toEqual(before);
    await expect.poll(() => element.shadowRoot.innerHTML)
      .toContain('data-selected');
    // pas de petite fenêtre : il n'y a pas de point de clic
    expect(element.shadowRoot.querySelector('.urban-class-props'))
      .toBeNull();
  });

  it('une liste reste acceptée (un seul événement)', async () => {
    const element = mount();
    await ready(element);
    const seen = recorder(element);
    expect(element.select([ 'Client', 'Commande', 'Client' ])).toBe(true);
    expect(ids(element.getSelection())).toEqual([ 'Client', 'Commande' ]);
    expect(seen).toEqual([ 'urban-class-select' ]);
  });

  it('identifiant inconnu : false, rien ne change', async () => {
    const element = mount();
    await ready(element);
    element.select('Client');
    const seen = recorder(element);
    expect(element.select('Inconnue')).toBe(false);
    expect(element.select([ 'Commande', 'Inconnue' ])).toBe(false);
    expect(ids(element.getSelection())).toEqual([ 'Client' ]);
    expect(seen).toEqual([]);
  });

  it('aucun diagramme chargé : false', async () => {
    const element = mount();
    const seen = recorder(element);
    expect(element.select('Client')).toBe(false);
    expect(seen).toEqual([]);
  });

  it("un identifiant qui n'est pas une chaîne : TypeError", async () => {
    const element = mount();
    await ready(element);
    expect(() => element.select(42)).toThrow(TypeError);
    expect(() => element.select([ 'Client', 1 ])).toThrow(TypeError);
  });

  it('marche en lecture seule, sans urban-class-change', async () => {
    const element = mount();
    await ready(element);
    element.readonly = true;
    const seen = recorder(element);
    expect(element.select('Etat')).toBe(true);
    expect(ids(element.getSelection())).toEqual([ 'Etat' ]);
    expect(seen).toEqual([ 'urban-class-select' ]);
  });

  it("amène la sélection dans l'écran sans changer le zoom",
    async () => {
      const element = mount();
      await ready(element, {
        mermaid: 'classDiagram\n  class Proche\n  class Lointaine\n',
        extend: { version: 1, items: {
          Proche: { position: { x: 0, y: 0 } },
          Lointaine: { position: { x: 1800, y: 1400 } }
        } }
      }, 'data-item-id="Lointaine"');
      element.zoom = 1;
      await frames();
      const scroller = element.shadowRoot
        .querySelector('.urban-class-scroll');
      scroller.scrollLeft = 0;
      scroller.scrollTop = 0;
      const box = () => element.shadowRoot
        .querySelector('[data-item-id="Lointaine"]')
        .getBoundingClientRect();
      const view = () => scroller.getBoundingClientRect();
      expect(box().left).toBeGreaterThan(view().right);

      expect(element.select('Lointaine')).toBe(true);
      await expect.poll(() => scroller.scrollLeft).toBeGreaterThan(0);
      await frames();
      expect(element.zoom).toBe(1);
      expect(box().left).toBeGreaterThanOrEqual(view().left);
      expect(box().right).toBeLessThanOrEqual(view().right);
      expect(box().top).toBeGreaterThanOrEqual(view().top);
      expect(box().bottom).toBeLessThanOrEqual(view().bottom);
    });
});
