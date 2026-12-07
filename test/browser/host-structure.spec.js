/**
 * Feature « Mode structure="host" » (4bee407b) : l'hôte fait foi sur
 * la structure — chaque modification de structure, geste ou méthode,
 * devient un urban-class-request au lieu de s'appliquer ; positions,
 * sélection et zoom restent au composant. Les gestes passent par la
 * vraie souris et le vrai clavier de Playwright (realMouse).
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { commands } from 'vitest/browser';

import '../../src/index.ts';

const MERMAID = `classDiagram
  class Client {
    +String nom
    +String email
  }
  class Commande
  Client --> Commande : passe
`;

const EXTEND = { version: 1, items: {
  Client: { position: { x: 16, y: 16 } },
  Commande: { position: { x: 248, y: 16 } }
} };

async function mount({ mermaid = MERMAID, extend = EXTEND,
  structure = 'host', width = 480, height = 320 } = {}) {
  const element = document.createElement('urban-class');
  element.style.display = 'block';
  element.style.width = `${ width }px`;
  element.style.height = `${ height }px`;
  document.body.appendChild(element);
  element.structure = structure;
  element.setSource({ mermaid, extend });
  element.zoom = 1;
  await expect.poll(() => element.shadowRoot
    .querySelector('[data-item-id]')).not.toBeNull();
  await frames();
  return element;
}

const frames = () => new Promise((resolve) => {
  requestAnimationFrame(() => requestAnimationFrame(resolve));
});

const real = (actions) => commands.realMouse(actions, window.innerWidth);

const centerOf = (node) => {
  const rect = node.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
};

const node = (element, selector) => element.shadowRoot
  .querySelector(selector);

const titleOf = (element, id) =>
  centerOf(node(element, `[data-item-id="${ id }"] text`));

const click = ({ x, y }) => real([
  { type: 'move', x, y }, { type: 'down', x, y }, { type: 'up', x, y }
]);

const drag = (from, to) => real([
  { type: 'move', ...from },
  { type: 'down', ...from },
  { type: 'move', ...to, steps: 8 },
  { type: 'up', ...to }
]);

const press = (key) => real([ { type: 'press', key } ]);

const relationId = (element) => element.getModel().relations[0].id;

const selection = (element) =>
  element.getSelection().map((item) => item.id);

/** Les urban-class-request (detail), urban-class-change et
 * urban-class-connect émis. */
function recorder(element) {
  const seen = { requests: [], changes: 0, connects: 0 };
  element.addEventListener('urban-class-request', (event) => {
    seen.requests.push(event.detail);
  });
  element.addEventListener('urban-class-change', () => seen.changes++);
  element.addEventListener('urban-class-connect', () => seen.connects++);
  return seen;
}

/** Les demandes, sans leur apply. */
const asked = (seen) =>
  seen.requests.map(({ action, args }) => ({ action, args }));

beforeEach(() => {
  document.body.innerHTML = '';
  document.body.style.margin = '0';
});

describe('structure="host" : gestes à la vraie souris (4bee407b)', () => {
  it('critère 1 : Suppr sur une relation — Mermaid inchangé, une'
    + ' demande remove { ids }', async () => {
    const element = await mount();
    const seen = recorder(element);
    const id = relationId(element);
    await click(titleOf(element, id));
    await expect.poll(() => selection(element)).toEqual([ id ]);
    await press('Delete');
    await frames();
    expect(element.getSource().mermaid).toBe(MERMAID);
    expect(asked(seen)).toEqual([
      { action: 'remove', args: { ids: [ id ] } }
    ]);
    expect(seen.changes).toBe(0);
    expect(element.canUndo).toBe(false);
    // la sélection reste : rien n'a été retiré
    expect(selection(element)).toEqual([ id ]);
  });

  it('critère 2 : déplacer une boîte — position écrite,'
    + ' urban-class-change émis, aucune demande', async () => {
    const element = await mount();
    const seen = recorder(element);
    const from = titleOf(element, 'Commande');
    await drag(from, { x: from.x + 40, y: from.y + 80 });
    await expect.poll(() => seen.changes).toBe(1);
    expect(element.getSource().extend.items.Commande.position)
      .toEqual({ x: 288, y: 96 });
    // flèches : un pas de grille, direct aussi
    await press('ArrowRight');
    await expect.poll(() => seen.changes).toBe(2);
    expect(element.getSource().extend.items.Commande.position)
      .toEqual({ x: 296, y: 96 });
    expect(seen.requests).toEqual([]);
    element.undo();
    expect(element.getSource().extend.items.Commande.position)
      .toEqual({ x: 288, y: 96 });
  });

  it('critère 3 : un tracé émet d\'abord urban-class-connect ; non'
    + ' annulé, il devient une demande insertRelation', async () => {
    const element = await mount();
    const seen = recorder(element);
    const order = [];
    element.addEventListener('urban-class-connect',
      () => order.push('connect'));
    element.addEventListener('urban-class-request',
      () => order.push('request'));
    const start = titleOf(element, 'Commande');
    await real([ { type: 'move', ...start } ]);
    const handle = node(element, '.uc-handle[data-connect-from="Commande"]');
    await expect.poll(() => handle.getBoundingClientRect().width)
      .toBeGreaterThan(0);
    await drag(centerOf(handle), titleOf(element, 'Client'));
    await expect.poll(() => order).toEqual([ 'connect', 'request' ]);
    expect(asked(seen)).toEqual([ {
      action: 'insertRelation',
      args: { from: 'Commande', to: 'Client' }
    } ]);
    expect(element.getSource().mermaid).toBe(MERMAID);
    expect(seen.changes).toBe(0);
  });

  it('critère 3 : connect annulé — aucune demande ; apply(relation)'
    + ' de l\'hôte devient à son tour une demande', async () => {
    const element = await mount();
    const seen = recorder(element);
    let connect = null;
    element.addEventListener('urban-class-connect', (event) => {
      event.preventDefault();
      connect = event.detail;
    });
    const start = titleOf(element, 'Commande');
    await real([ { type: 'move', ...start } ]);
    const handle = node(element, '.uc-handle[data-connect-from="Commande"]');
    await drag(centerOf(handle), titleOf(element, 'Client'));
    await expect.poll(() => connect).not.toBeNull();
    expect(seen.requests).toEqual([]);
    expect(connect.apply({ type: 'composition' })).toBeNull();
    expect(asked(seen)).toEqual([ {
      action: 'insertRelation',
      args: { from: 'Commande', to: 'Client', type: 'composition' }
    } ]);
    expect(element.getSource().mermaid).toBe(MERMAID);
  });

  it('double-clic sur un titre : le libellé tapé devient une demande'
    + ' update', async () => {
    const element = await mount();
    const seen = recorder(element);
    await real([ { type: 'dblclick', ...titleOf(element, 'Client') } ]);
    await expect.poll(() => node(element, '.urban-class-inline'))
      .not.toBeNull();
    await real([
      { type: 'press', key: 'ControlOrMeta+A' },
      { type: 'type', text: 'Le client' },
      { type: 'press', key: 'Enter' }
    ]);
    await expect.poll(() => seen.requests.length).toBe(1);
    expect(asked(seen)).toEqual([ {
      action: 'update', args: { id: 'Client', patch: { label: 'Le client' } }
    } ]);
    expect(element.getSource().mermaid).toBe(MERMAID);
    expect(node(element, '.urban-class-inline')).toBeNull();
  });

  it('membres : réécrire une ligne, « + », Alt + ↓ — chacun une'
    + ' demande, rien d\'écrit', async () => {
    const element = await mount();
    const seen = recorder(element);
    const line = centerOf(node(element, '[data-item-id="Client#0"]'));
    await real([ { type: 'dblclick', ...line } ]);
    await expect.poll(() => node(element, '.urban-class-inline'))
      .not.toBeNull();
    await real([
      { type: 'press', key: 'ControlOrMeta+A' },
      { type: 'type', text: '-String prenom' },
      { type: 'press', key: 'Enter' }
    ]);
    await expect.poll(() => seen.requests.length).toBe(1);
    expect(asked(seen)[0]).toEqual({
      action: 'update',
      args: { id: 'Client#0', patch: {
        kind: 'attribute', visibility: '-', name: 'prenom',
        type: 'String', parameters: null, classifier: null
      } }
    });
    // Alt + ↓ sur le membre sélectionné
    await click(line);
    await expect.poll(() => selection(element)).toEqual([ 'Client#0' ]);
    await press('Alt+ArrowDown');
    await expect.poll(() => seen.requests.length).toBe(2);
    expect(asked(seen)[1]).toEqual({
      action: 'update', args: { id: 'Client#0', patch: { index: 1 } }
    });
    // « + » de la boîte sélectionnée
    await click(titleOf(element, 'Client'));
    const add = node(element, '[data-add-member-for="Client"]');
    await expect.poll(() => add.getBoundingClientRect().width)
      .toBeGreaterThan(0);
    await click(centerOf(add));
    await expect.poll(() => node(element, '.urban-class-inline'))
      .not.toBeNull();
    await real([
      { type: 'type', text: '+int age' },
      { type: 'press', key: 'Enter' }
    ]);
    await expect.poll(() => seen.requests.length).toBe(3);
    expect(asked(seen)[2]).toEqual({
      action: 'insertMember',
      args: { boxId: 'Client', member: {
        kind: 'attribute', visibility: '+', name: 'age', type: 'int',
        parameters: null, classifier: null
      } }
    });
    await press('Escape');
    expect(element.getSource().mermaid).toBe(MERMAID);
    expect(seen.changes).toBe(0);
  });

  it('boîte à outils : poser une classe devient une demande'
    + ' insertBox (nom par défaut, position du clic)', async () => {
    const element = await mount({ height: 420 });
    const seen = recorder(element);
    const button = [ ...element.shadowRoot
      .querySelectorAll('.urban-class-toolbox button') ]
      .find((candidate) => candidate.textContent === 'Classe');
    await click(centerOf(button));
    const box = node(element, '[data-item-id="Client"] rect')
      .getBoundingClientRect();
    await click({ x: box.left + 4, y: box.bottom + 160 });
    await expect.poll(() => seen.requests.length).toBe(1);
    const [ request ] = asked(seen);
    expect(request.action).toBe('insertBox');
    expect(request.args.id).toBe('Classe1');
    expect(request.args.position).toEqual(
      { x: expect.any(Number), y: expect.any(Number) });
    expect(element.getModel().boxes.map((b) => b.id))
      .toEqual([ 'Client', 'Commande' ]);
    expect(node(element, '.urban-class-inline')).toBeNull();
  });

  it('vue source : en lecture seule tant que la structure est à'
    + ' l\'hôte', async () => {
    const element = await mount();
    element.view = 'source';
    await expect.poll(() => node(element, '.urban-class-source'))
      .not.toBeNull();
    expect(node(element, '.urban-class-source').readOnly).toBe(true);
    element.structure = 'component';
    await frames();
    expect(node(element, '.urban-class-source').readOnly).toBe(false);
  });
});

describe('structure="host" : méthodes (4bee407b)', () => {
  it('insert*, update, updateDiagram, remove : une demande chacune,'
    + ' args = arguments de la méthode, rien d\'appliqué, null rendu',
  async () => {
    const element = await mount();
    const seen = recorder(element);
    const before = element.getSource();
    const id = relationId(element);
    expect(element.insertBox({ id: 'Livre', position: { x: 8, y: 200 } }))
      .toBeNull();
    expect(element.insertMember('Client', { name: 'age', type: 'int' }, 0))
      .toBeNull();
    expect(element.insertRelation({ from: 'Client', to: 'Commande' }))
      .toBeNull();
    expect(element.insertNote({ for: 'Client', text: 'VIP' })).toBeNull();
    element.update(id, { label: 'commande' });
    element.updateDiagram({ extend: { description: 'Ventes' } });
    element.remove([ 'Commande' ]);
    expect(asked(seen)).toEqual([
      { action: 'insertBox',
        args: { id: 'Livre', position: { x: 8, y: 200 } } },
      { action: 'insertMember',
        args: { boxId: 'Client', member: { name: 'age', type: 'int' },
          index: 0 } },
      { action: 'insertRelation', args: { from: 'Client', to: 'Commande' } },
      { action: 'insertNote', args: { for: 'Client', text: 'VIP' } },
      { action: 'update', args: { id, patch: { label: 'commande' } } },
      { action: 'updateDiagram',
        args: { extend: { description: 'Ventes' } } },
      { action: 'remove', args: { ids: [ 'Commande' ] } }
    ]);
    expect(element.getSource()).toEqual(before);
    expect(seen.changes).toBe(0);
    expect(element.canUndo).toBe(false);
  });

  it('positions : moveTo, update(id, { position }) et autoLayout'
    + ' s\'appliquent', async () => {
    const element = await mount();
    const seen = recorder(element);
    element.moveTo('Client', { x: 40, y: 120 });
    element.update('Commande', { position: { x: 320, y: 120 } });
    element.autoLayout([ 'Client' ]);
    expect(seen.requests).toEqual([]);
    expect(seen.changes).toBe(3);
    expect(element.getSource().extend.items.Commande.position)
      .toEqual({ x: 320, y: 120 });
  });

  it('les arguments invalides lèvent les mêmes erreurs qu\'en'
    + ' structure=component, sans demande ni effet', async () => {
    const element = await mount();
    const seen = recorder(element);
    element.select('Client');
    const code = (run) => {
      try {
        run();
      } catch (error) {
        return error.code ?? error.name;
      }
      return null;
    };
    expect(code(() => element.insertMember('Inconnu', { name: 'x' })))
      .toBe('UNKNOWN_ID');
    expect(code(() => element.update('Client', { id: 'Commande' })))
      .toBe('DUPLICATE_ID');
    expect(code(() => element.update('Client#0', { index: 'haut' })))
      .toBe('TypeError');
    expect(code(() => element.insertBox({ id: 'Client' })))
      .toBe('DUPLICATE_ID');
    expect(seen.requests).toEqual([]);
    // un renommage valide est répété sur une copie : la sélection ne
    // suit pas un renommage qui n'a pas eu lieu
    element.update('Client', { id: 'Acheteur' });
    expect(asked(seen)).toEqual([
      { action: 'update', args: { id: 'Client', patch: { id: 'Acheteur' } } }
    ]);
    expect(selection(element)).toEqual([ 'Client' ]);
    expect(element.getSource().mermaid).toBe(MERMAID);
    element.readonly = true;
    expect(code(() => element.remove([ 'Client' ]))).toBe('READONLY');
    expect(seen.requests).toHaveLength(1);
  });

  it('apply() : le composant exécute la demande comme en'
    + ' structure=component — une fois, annulable', async () => {
    const element = await mount();
    const seen = recorder(element);
    element.insertMember('Client', { name: 'age', type: 'int',
      visibility: '+' });
    const [ request ] = seen.requests;
    // l'hôte reçoit une copie : la modifier ne change pas la demande
    request.args.member.name = 'autre';
    expect(request.apply()).toBe('Client#2');
    expect(element.getSource().mermaid).toContain('    +int age\n  }');
    expect(seen.changes).toBe(1);
    expect(request.apply()).toBeUndefined();
    expect(element.getModel().boxes[0].members).toHaveLength(3);
    expect(seen.requests).toHaveLength(1);
    element.undo();
    expect(element.getSource().mermaid).toBe(MERMAID);
  });

  it('critère 4 : repasser en component rétablit les modifications'
    + ' directes, et inversement', async () => {
    const element = await mount();
    const seen = recorder(element);
    element.remove([ 'Commande' ]);
    expect(seen.requests).toHaveLength(1);
    element.structure = 'component';
    element.remove([ 'Commande' ]);
    expect(element.getModel().boxes.map((box) => box.id))
      .toEqual([ 'Client' ]);
    expect(seen.changes).toBe(1);
    element.setAttribute('structure', 'host');
    expect(element.insertBox({ id: 'Livre' })).toBeNull();
    expect(seen.requests).toHaveLength(2);
    expect(element.getModel().boxes.map((box) => box.id))
      .toEqual([ 'Client' ]);
  });
});

describe('structure="host" : rechargement par l\'hôte (4bee407b)', () => {
  const LIBRE = `classDiagram
  class Auteur
  class Livre
  Auteur --> Livre
`;

  const placed = (element) => Object.fromEntries(
    [ ...element.shadowRoot.querySelectorAll('svg [data-item-id]') ]
      .filter((g) => !g.getAttribute('data-item-id').includes('#')
        && g.querySelector(':scope > rect') !== null)
      .map((g) => {
        const rect = g.querySelector(':scope > rect');
        return [ g.getAttribute('data-item-id'), {
          x: Number(rect.getAttribute('x')),
          y: Number(rect.getAttribute('y'))
        } ];
      }));

  it('les boîtes placées automatiquement gardent leur place, la'
    + ' sélection ce qui existe encore', async () => {
    const element = await mount({ mermaid: LIBRE, extend: null });
    const before = placed(element);
    element.select([ 'Auteur', 'Livre' ]);
    // l'hôte ajoute une boîte qui changerait le placement d'ensemble,
    // et retire Livre
    element.setSource({
      mermaid: 'classDiagram\n  class Editeur\n  class Auteur\n'
        + '  Editeur --> Auteur\n',
      extend: element.getSource().extend
    });
    await frames();
    expect(placed(element).Auteur).toEqual(before.Auteur);
    expect(selection(element)).toEqual([ 'Auteur' ]);
    expect(element.canUndo).toBe(false);
  });

  it('en structure=component, setSource repart de zéro (inchangé)',
    async () => {
      const element = await mount({ mermaid: LIBRE, extend: null,
        structure: 'component' });
      element.select('Auteur');
      element.setSource({ mermaid: LIBRE, extend: null });
      expect(selection(element)).toEqual([]);
    });

  it('boîtes par référence : la place gardée survit à la nouvelle'
    + ' résolution du contenu', async () => {
    const element = document.createElement('urban-class');
    element.style.display = 'block';
    element.style.width = '600px';
    element.style.height = '400px';
    document.body.appendChild(element);
    element.structure = 'host';
    element.schemaResolver = async (reference) => ({
      title: reference.cle, type: 'object',
      properties: { id: { type: 'integer' }, nom: { type: 'string' } }
    });
    const marked = (ids) => ({ version: 1, items: Object.fromEntries(
      ids.map((id) => [ id, {
        contenu: 'reference', reference: { cle: id, type: 'dataset' }
      } ])) });
    const resolved = () => new Promise((resolve) => {
      element.addEventListener('urban-class-resolved', resolve,
        { once: true });
    });
    let settled = resolved();
    element.setSource({
      mermaid: 'erDiagram\n  CLIENT\n  COMMANDE\n'
        + '  CLIENT ||--o{ COMMANDE : passe\n',
      extend: marked([ 'CLIENT', 'COMMANDE' ])
    });
    element.zoom = 1;
    await settled;
    await frames();
    const before = placed(element);
    settled = resolved();
    element.setSource({
      mermaid: 'erDiagram\n  PRODUIT\n  CLIENT\n  COMMANDE\n'
        + '  CLIENT ||--o{ COMMANDE : passe\n'
        + '  PRODUIT ||--o{ COMMANDE : figure\n',
      extend: marked([ 'PRODUIT', 'CLIENT', 'COMMANDE' ])
    });
    await settled;
    await frames();
    const after = placed(element);
    expect(after.CLIENT).toEqual(before.CLIENT);
    expect(after.COMMANDE).toEqual(before.COMMANDE);
    expect(after.PRODUIT).toBeDefined();
  });
});
