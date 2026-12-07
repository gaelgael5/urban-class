/**
 * Ticket « 0.2.0 : hors lecture seule, un clic sur une boîte ne la
 * sélectionne plus » (7fff6bb2) : ces tests passent par la VRAIE
 * souris de Playwright (commande realMouse), donc par une vraie
 * capture de pointeur — les événements synthétiques des autres tests
 * ne la reproduisent pas, et masquaient le défaut.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { commands } from 'vitest/browser';

import '../../src/index.ts';

// texte de la reproduction du ticket
const ER = `erDiagram
  CLIENT {
    int id PK
    string nom
  }
  COMMANDE {
    int numero PK
    int client_id FK
  }
  CLIENT ||--o{ COMMANDE : "passe"
`;

const ER_EXTEND = { version: 1, items: {
  CLIENT: { position: { x: 16, y: 16 } },
  COMMANDE: { position: { x: 224, y: 16 } }
} };

const CLASSES = `classDiagram
  class Client
  class Commande
  note for Client "à vérifier"
`;

const CLASSES_EXTEND = { version: 1, items: {
  Client: { position: { x: 16, y: 16 } },
  Commande: { position: { x: 200, y: 16 } }
} };

/** L'iframe du test est étroite : l'élément y tient en entier, au
 * zoom 100 %, pour que la souris l'atteigne partout. */
async function mount(source, extend, { readonly = false } = {}) {
  const element = document.createElement('urban-class');
  element.style.display = 'block';
  element.style.width = '400px';
  element.style.height = '300px';
  document.body.appendChild(element);
  element.readonly = readonly;
  element.setSource({ mermaid: source, extend });
  element.zoom = 1;
  await expect.poll(() => element.shadowRoot
    .querySelector('[data-item-id]')).not.toBeNull();
  await frames();
  return element;
}

const frames = () => new Promise((resolve) => {
  requestAnimationFrame(() => requestAnimationFrame(resolve));
});

const mouse = (actions) =>
  commands.realMouse(actions, window.innerWidth);

const center = (node) => {
  const rect = node.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
};

/** Le centre du titre d'une boîte. */
const titleOf = (element, id) => center(element.shadowRoot
  .querySelector(`[data-item-id="${ id }"] text`));

/** Le milieu du tracé d'une relation, en coordonnées écran. */
const middleOfRelation = (element, id) => {
  const path = element.shadowRoot
    .querySelector(`[data-item-id="${ id }"] polyline`);
  const point = path.getPointAtLength(path.getTotalLength() / 2);
  const screen = point.matrixTransform(path.getScreenCTM());
  return { x: screen.x, y: screen.y };
};

const click = ({ x, y }) => mouse([
  { type: 'move', x, y }, { type: 'down', x, y }, { type: 'up', x, y }
]);

const drag = (from, to) => mouse([
  { type: 'move', ...from },
  { type: 'down', ...from },
  { type: 'move', ...to, steps: 8 },
  { type: 'up', ...to }
]);

/** Les urban-class-select et urban-class-change émis. */
const recorder = (element) => {
  const seen = { select: [], change: 0 };
  element.addEventListener('urban-class-select', (event) => {
    seen.select.push(event.detail.items.map((item) => item.id));
  });
  element.addEventListener('urban-class-change', () => seen.change++);
  return seen;
};

const selection = (element) =>
  element.getSelection().map((item) => item.id);

beforeEach(() => {
  document.body.innerHTML = '';
  document.body.style.margin = '0';
});

describe('vraie souris : un clic sélectionne (7fff6bb2)', () => {
  it('reproduction du ticket : un clic sur le titre de CLIENT le'
    + ' sélectionne et émet urban-class-select', async () => {
    const element = await mount(ER, ER_EXTEND);
    const seen = recorder(element);
    await click(titleOf(element, 'CLIENT'));
    await expect.poll(() => selection(element)).toEqual([ 'CLIENT' ]);
    expect(seen.select).toEqual([ [ 'CLIENT' ] ]);
    expect(seen.change).toBe(0);
  });

  it('un glisser au-delà du seuil déplace la boîte : position écrite,'
    + ' un seul urban-class-change, la boîte est sélectionnée',
  async () => {
    const element = await mount(ER, ER_EXTEND);
    const seen = recorder(element);
    const from = titleOf(element, 'CLIENT');
    await drag(from, { x: from.x + 40, y: from.y + 64 });
    await expect.poll(() => seen.change).toBe(1);
    const position = element.getSource().extend.items.CLIENT.position;
    expect(position).toEqual({ x: 56, y: 80 });
    expect(selection(element)).toEqual([ 'CLIENT' ]);
    expect(seen.select).toEqual([ [ 'CLIENT' ] ]);

    // les flèches agissent sur elle sans appel à select()
    await mouse([
      { type: 'key-down', key: 'ArrowRight' },
      { type: 'key-up', key: 'ArrowRight' }
    ]);
    await expect.poll(() => element.getSource()
      .extend.items.CLIENT.position).toEqual({ x: 64, y: 80 });
  });

  it('glisser une boîte d\'une sélection multiple déplace le bloc et'
    + ' garde la sélection', async () => {
    const element = await mount(ER, ER_EXTEND);
    element.select([ 'CLIENT', 'COMMANDE' ]);
    const from = titleOf(element, 'COMMANDE');
    await drag(from, { x: from.x + 16, y: from.y + 40 });
    await expect.poll(() => element.getSource()
      .extend.items.COMMANDE.position).toEqual({ x: 240, y: 56 });
    expect(element.getSource().extend.items.CLIENT.position)
      .toEqual({ x: 32, y: 56 });
    expect(selection(element)).toEqual([ 'CLIENT', 'COMMANDE' ]);
  });

  it('clic dans le vide : la sélection se vide', async () => {
    const element = await mount(ER, ER_EXTEND);
    await click(titleOf(element, 'CLIENT'));
    await expect.poll(() => selection(element)).toEqual([ 'CLIENT' ]);
    // sous les boîtes, dans la zone du dessin
    const box = element.shadowRoot.querySelector('[data-item-id="CLIENT"]')
      .getBoundingClientRect();
    await click({ x: box.left + box.width / 2, y: box.bottom + 40 });
    await expect.poll(() => selection(element)).toEqual([]);
  });

  it('Ctrl+clic : sélection multiple', async () => {
    const element = await mount(ER, ER_EXTEND);
    await click(titleOf(element, 'CLIENT'));
    const { x, y } = titleOf(element, 'COMMANDE');
    await mouse([
      { type: 'key-down', key: 'Control' },
      { type: 'move', x, y }, { type: 'down', x, y }, { type: 'up', x, y },
      { type: 'key-up', key: 'Control' }
    ]);
    await expect.poll(() => selection(element))
      .toEqual([ 'CLIENT', 'COMMANDE' ]);
  });

  it('clic sur une relation : elle est sélectionnée', async () => {
    const element = await mount(ER, ER_EXTEND);
    const relation = element.getModel().relations[0].id;
    await click(middleOfRelation(element, relation));
    await expect.poll(() => selection(element)).toEqual([ relation ]);
  });

  it('clic sur une note : elle est sélectionnée', async () => {
    const element = await mount(CLASSES, CLASSES_EXTEND);
    const note = element.getModel().notes[0].id;
    await click(center(element.shadowRoot
      .querySelector(`[data-item-id="${ note }"]`)));
    await expect.poll(() => selection(element)).toEqual([ note ]);
  });

  it('lecture seule : le clic sélectionne, le glisser ne déplace rien',
    async () => {
      const element = await mount(ER, ER_EXTEND, { readonly: true });
      const seen = recorder(element);
      await click(titleOf(element, 'CLIENT'));
      await expect.poll(() => selection(element)).toEqual([ 'CLIENT' ]);
      const from = titleOf(element, 'COMMANDE');
      await drag(from, { x: from.x + 40, y: from.y + 64 });
      await frames();
      expect(seen.change).toBe(0);
      expect(element.getSource().extend.items.COMMANDE.position)
        .toEqual({ x: 224, y: 16 });
    });
});

/** Ticket « Lecture seule : un double-clic sur le titre d'une boîte
 * sélectionne son texte dans le navigateur » (58071a9e). */
describe('vraie souris : un double-clic ne surligne pas le texte'
  + ' (58071a9e)', () => {
  const LIVRES = `erDiagram
  Auteur {
    int id PK
    string nom
  }
  Livre {
    int id PK
    int auteur_id FK
    string titre
  }
  Livre }o--|| Auteur : "ecrit_par"
`;
  const LIVRES_EXTEND = { version: 1, items: {
    Auteur: { position: { x: 16, y: 16 } },
    Livre: { position: { x: 224, y: 16 } }
  } };

  const dblclick = ({ x, y }) => mouse([ { type: 'dblclick', x, y } ]);
  const selectedText = () => window.getSelection().toString();

  it('reproduction du ticket : lecture seule, double-clic sur le titre'
    + ' « Auteur » : rien de sélectionné, aucun champ d\'édition',
  async () => {
    const element = await mount(LIVRES, LIVRES_EXTEND, { readonly: true });
    await dblclick(titleOf(element, 'Auteur'));
    await frames();
    expect(selectedText()).toBe('');
    expect(element.shadowRoot.querySelector('.urban-class-inline'))
      .toBeNull();
  });

  it('lecture seule : double-clic sur un nom d\'attribut et sur le'
    + ' libellé d\'une relation : rien de sélectionné', async () => {
    const element = await mount(LIVRES, LIVRES_EXTEND, { readonly: true });
    const attribute = [ ...element.shadowRoot
      .querySelectorAll('[data-item-id="Auteur#1"] text') ]
      .find((node) => node.textContent === 'nom');
    await dblclick(center(attribute));
    await frames();
    expect(selectedText()).toBe('');
    const relation = element.getModel().relations[0].id;
    const label = [ ...element.shadowRoot
      .querySelectorAll(`[data-item-id="${ relation }"] text`) ]
      .find((node) => node.textContent === 'ecrit_par');
    await dblclick(center(label));
    await frames();
    expect(selectedText()).toBe('');
  });

  it('en écriture : le double-clic ouvre l\'édition sur place, dont'
    + ' le texte reste sélectionnable', async () => {
    const element = await mount(LIVRES, LIVRES_EXTEND);
    await dblclick(titleOf(element, 'Auteur'));
    await expect.poll(() => element.shadowRoot
      .querySelector('.urban-class-inline')).not.toBeNull();
    const field = element.shadowRoot.querySelector('.urban-class-inline');
    expect(getComputedStyle(field).userSelect).not.toBe('none');
    field.setSelectionRange(0, field.value.length);
    expect(field.value.slice(field.selectionStart, field.selectionEnd))
      .toBe('Auteur');
  });
});
