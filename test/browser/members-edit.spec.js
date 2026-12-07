/**
 * Feature « Éditer les membres sur le dessin » (3d086b93) : édition
 * sur place d'une ligne de membre en syntaxe Mermaid, bouton « + »,
 * Suppr, Alt + ↑ / ↓ ; rangs et annexe qui suivent. Les gestes passent
 * par la vraie souris et le vrai clavier de Playwright (realMouse).
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { commands } from 'vitest/browser';

import '../../src/index.ts';

const CLASSES = `classDiagram
  class Client {
    +String nom
    +String email
    +payer(montant) bool
  }
  Commande : +int numero
  Commande : +total() Decimal
`;

const REFERENCE = { cle: 'api/payer', type: 'operation' };

const CLASSES_EXTEND = { version: 1, items: {
  Client: { position: { x: 16, y: 16 } },
  Commande: { position: { x: 232, y: 16 } },
  'Client#2': { reference: REFERENCE }
} };

const ENTITES = `erDiagram
  CLIENT {
    int id PK
    string nom
  }
`;

const ENTITES_EXTEND = { version: 1, items: {
  CLIENT: { position: { x: 16, y: 16 } }
} };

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

const real = (actions) => commands.realMouse(actions, window.innerWidth);

const centerOf = (node) => {
  const rect = node.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
};

const lineOf = (element, id) => element.shadowRoot
  .querySelector(`[data-item-id="${ id }"]`);

const click = ({ x, y }) => real([
  { type: 'move', x, y }, { type: 'down', x, y }, { type: 'up', x, y }
]);

const dblclick = ({ x, y }) => real([ { type: 'dblclick', x, y } ]);

const typeText = (text) => real([ { type: 'type', text } ]);
const press = (key) => real([ { type: 'press', key } ]);

const field = (element) =>
  element.shadowRoot.querySelector('.urban-class-inline');

/** Ouvre l'édition d'une ligne, remplace son texte, puis `finish`. */
async function editLine(element, id, text, finish = 'Enter') {
  await dblclick(centerOf(lineOf(element, id)));
  await expect.poll(() => field(element)).not.toBeNull();
  await real([
    { type: 'press', key: 'ControlOrMeta+A' },
    { type: 'type', text },
    { type: 'press', key: finish }
  ]);
  await frames();
}

const mermaid = (element) => element.getSource().mermaid;
const extendItems = (element) => element.getSource().extend.items;

const errors = (element) => {
  const seen = [];
  element.addEventListener('urban-class-error', (event) => {
    seen.push(event.detail);
  });
  return seen;
};

beforeEach(() => {
  document.body.innerHTML = '';
  document.body.style.margin = '0';
});

describe('modèle : forme d\'origine et annexe des membres (3d086b93)',
  () => {
    it('critère 1 : un ajout respecte la forme — bloc pour Client,'
      + ' ligne « X : … » pour Commande', async () => {
      const element = await mount(CLASSES, CLASSES_EXTEND);
      element.insertMember('Client', { name: 'age', type: 'int',
        visibility: '+' });
      element.insertMember('Commande', { name: 'date', type: 'Date',
        visibility: '-' });
      expect(mermaid(element)).toBe(`classDiagram
  class Client {
    +String nom
    +String email
    +payer(montant) bool
    +int age
  }
  Commande : +int numero
  Commande : +total() Decimal
  Commande : -Date date
`);
    });

    it('un ajout au rang donné s\'insère avant le membre de ce rang,'
      + ' dans sa forme', async () => {
      const element = await mount(CLASSES, CLASSES_EXTEND);
      expect(element.insertMember('Commande', { name: 'id', type: 'int' },
        0)).toBe('Commande#0');
      expect(mermaid(element)).toContain(
        '  Commande : int id\n  Commande : +int numero\n');
    });

    it('critère 2 : retirer le premier membre — la référence du'
      + ' troisième le suit (désormais #1)', async () => {
      const element = await mount(CLASSES, CLASSES_EXTEND);
      element.remove([ 'Client#0' ]);
      const items = extendItems(element);
      expect(items['Client#1']).toEqual({ reference: REFERENCE });
      expect(items['Client#2']).toBeUndefined();
      expect(element.getModel().boxes[0].members[1].extend)
        .toEqual({ reference: REFERENCE });
    });

    it('ajouter en tête décale aussi l\'annexe ; annuler la remet',
      async () => {
        const element = await mount(CLASSES, CLASSES_EXTEND);
        element.insertMember('Client', { name: 'id', type: 'int' }, 0);
        expect(extendItems(element)['Client#3'])
          .toEqual({ reference: REFERENCE });
        expect(extendItems(element)['Client#2']).toBeUndefined();
        element.undo();
        expect(extendItems(element)['Client#2'])
          .toEqual({ reference: REFERENCE });
      });

    it('update(id, { index }) déplace un membre ; l\'annexe et la'
      + ' sélection suivent', async () => {
      const element = await mount(CLASSES, CLASSES_EXTEND);
      element.select('Client#2');
      element.update('Client#2', { index: 0 });
      expect(mermaid(element)).toContain(`  class Client {
    +payer(montant) bool
    +String nom
    +String email
  }`);
      expect(extendItems(element)['Client#0'])
        .toEqual({ reference: REFERENCE });
      expect(element.getSelection().map((item) => item.id))
        .toEqual([ 'Client#0' ]);
      expect(() => element.update('Client#0', { index: 'haut' }))
        .toThrow(TypeError);
    });

    it('retirer une boîte retire l\'annexe de ses membres',
      async () => {
        const element = await mount(CLASSES, CLASSES_EXTEND);
        element.remove([ 'Client' ]);
        expect(Object.keys(extendItems(element))).toEqual([ 'Commande' ]);
      });
  });

describe('vraie souris : édition sur place d\'un membre (3d086b93)',
  () => {
    it('double-clic : un champ posé sur la ligne, en syntaxe Mermaid ;'
      + ' Entrée valide', async () => {
      const element = await mount(CLASSES, CLASSES_EXTEND);
      await dblclick(centerOf(lineOf(element, 'Client#0')));
      await expect.poll(() => field(element)).not.toBeNull();
      expect(field(element).value).toBe('+String nom');
      // posé sur la ligne
      const line = lineOf(element, 'Client#0').getBoundingClientRect();
      const box = field(element).getBoundingClientRect();
      expect(box.top).toBeLessThanOrEqual(line.top + 1);
      expect(box.bottom).toBeGreaterThanOrEqual(line.bottom - 1);
      await real([
        { type: 'press', key: 'ControlOrMeta+A' },
        { type: 'type', text: '-String prenom' },
        { type: 'press', key: 'Enter' }
      ]);
      await expect.poll(() => field(element)).toBeNull();
      expect(mermaid(element)).toContain('    -String prenom\n');
      expect(extendItems(element)['Client#2'])
        .toEqual({ reference: REFERENCE });
    });

    it('une méthode, puis une ligne « X : … » : la forme reste',
      async () => {
        const element = await mount(CLASSES, CLASSES_EXTEND);
        await editLine(element, 'Client#2', '+payer(int montant)$ bool');
        expect(mermaid(element))
          .toContain('    +payer(int montant)$ bool\n');
        await editLine(element, 'Commande#1', '+totalTTC() Decimal');
        expect(mermaid(element))
          .toContain('  Commande : +totalTTC() Decimal\n');
      });

    it('Échap annule ; quitter le champ valide', async () => {
      const element = await mount(CLASSES, CLASSES_EXTEND);
      const before = mermaid(element);
      await editLine(element, 'Client#1', '+String courriel', 'Escape');
      expect(field(element)).toBeNull();
      expect(mermaid(element)).toBe(before);
      await dblclick(centerOf(lineOf(element, 'Client#1')));
      await expect.poll(() => field(element)).not.toBeNull();
      await real([
        { type: 'press', key: 'ControlOrMeta+A' },
        { type: 'type', text: '+String courriel' }
      ]);
      // clic ailleurs, dans le vide : le champ perd le focus
      const area = element.shadowRoot.querySelector('.urban-class-scroll')
        .getBoundingClientRect();
      await click({ x: area.right - 12, y: area.bottom - 12 });
      await expect.poll(() => field(element)).toBeNull();
      expect(mermaid(element)).toContain('    +String courriel\n');
    });

    it('critère 3 (er) : clés et commentaire saisis conservés tels'
      + ' quels', async () => {
      const element = await mount(ENTITES, ENTITES_EXTEND);
      await editLine(element, 'CLIENT#0',
        'int id PK, FK "identifiant client"');
      expect(mermaid(element))
        .toContain('    int id PK, FK "identifiant client"\n');
      const attribute = element.getModel().boxes[0].attributes[0];
      expect(attribute.keys).toEqual([ 'PK', 'FK' ]);
      expect(attribute.comment).toBe('identifiant client');
    });

    it('critère 4 : un texte invalide est refusé — rien d\'écrit,'
      + ' champ signalé, PARSE_ERROR', async () => {
      const element = await mount(CLASSES, CLASSES_EXTEND);
      const seen = errors(element);
      const before = mermaid(element);
      await editLine(element, 'Client#0', '+payer(montant');
      expect(field(element)).not.toBeNull();
      expect(field(element).getAttribute('aria-invalid')).toBe('true');
      expect(field(element).value).toBe('+payer(montant');
      expect(mermaid(element)).toBe(before);
      expect(seen.map((detail) => detail.code)).toEqual([ 'PARSE_ERROR' ]);
      await press('Escape');
      await expect.poll(() => field(element)).toBeNull();
      expect(mermaid(element)).toBe(before);
    });

    it('(er) une ligne se désigne sur toute sa largeur, espaces entre'
      + ' colonnes compris — pas dans l\'export', async () => {
      const element = await mount(ENTITES, ENTITES_EXTEND);
      const box = element.shadowRoot
        .querySelector('[data-item-id="CLIENT"] rect')
        .getBoundingClientRect();
      const row = lineOf(element, 'CLIENT#1').getBoundingClientRect();
      await click({ x: box.right - 4, y: row.top + row.height / 2 });
      await expect.poll(() => element.getSelection().map((i) => i.id))
        .toEqual([ 'CLIENT#1' ]);
      expect(await element.exportSvg()).not.toContain('pointer-events');
    });

    it('critère 4 (er) : « pas un attribut » refusé', async () => {
      const element = await mount(ENTITES, ENTITES_EXTEND);
      const before = mermaid(element);
      await editLine(element, 'CLIENT#1', 'nom');
      expect(field(element).getAttribute('aria-invalid')).toBe('true');
      expect(mermaid(element)).toBe(before);
    });

    it('bouton « + » de la boîte sélectionnée : une ligne vide en'
      + ' édition ; Entrée ajoute et ouvre la suivante', async () => {
      const element = await mount(CLASSES, CLASSES_EXTEND);
      let changes = 0;
      element.addEventListener('urban-class-change', () => changes++);
      const add = () => element.shadowRoot
        .querySelector('[data-add-member-for="Client"]');
      // montré seulement quand la boîte est sélectionnée
      expect(add().getBoundingClientRect().width).toBe(0);
      element.select('Client');
      await frames();
      expect(add().getBoundingClientRect().width).toBeGreaterThan(0);
      await click(centerOf(add()));
      await expect.poll(() => field(element)).not.toBeNull();
      expect(field(element).value).toBe('');
      await typeText('+int age');
      await press('Enter');
      await expect.poll(() => mermaid(element))
        .toContain('    +int age\n  }');
      await expect.poll(() => field(element)).not.toBeNull();
      expect(field(element).value).toBe('');
      await typeText('+vieillir() void');
      await press('Enter');
      await expect.poll(() => mermaid(element))
        .toContain('    +int age\n    +vieillir() void\n  }');
      await press('Escape');
      await expect.poll(() => field(element)).toBeNull();
      expect(changes).toBe(2);
      // critère 5 : chaque ajout est une action annulable
      element.undo();
      expect(mermaid(element)).not.toContain('vieillir');
      expect(mermaid(element)).toContain('+int age');
    });

    it('Suppr retire le membre sélectionné ; Alt + ↑ / ↓ le déplace,'
      + ' la sélection et l\'annexe suivent', async () => {
      const element = await mount(CLASSES, CLASSES_EXTEND);
      await click(centerOf(lineOf(element, 'Client#2')));
      await expect.poll(() => element.getSelection().map((i) => i.id))
        .toEqual([ 'Client#2' ]);
      await press('Alt+ArrowUp');
      await expect.poll(() => element.getSelection().map((i) => i.id))
        .toEqual([ 'Client#1' ]);
      expect(mermaid(element)).toContain(`    +String nom
    +payer(montant) bool
    +String email`);
      expect(extendItems(element)['Client#1'])
        .toEqual({ reference: REFERENCE });
      // au bord : rien
      await press('Alt+ArrowUp');
      await press('Alt+ArrowUp');
      expect(element.getSelection().map((i) => i.id))
        .toEqual([ 'Client#0' ]);
      const atTop = mermaid(element);
      await press('Alt+ArrowUp');
      expect(mermaid(element)).toBe(atTop);
      await press('Alt+ArrowDown');
      await expect.poll(() => element.getSelection().map((i) => i.id))
        .toEqual([ 'Client#1' ]);
      // Suppr
      await press('Delete');
      await expect.poll(() => mermaid(element)).not.toContain('payer');
      expect(extendItems(element)['Client#1']).toBeUndefined();
      element.undo();
      expect(mermaid(element)).toContain('payer');
      expect(extendItems(element)['Client#1'])
        .toEqual({ reference: REFERENCE });
    });

    it('critère 5 : en lecture seule, ni champ ni bouton « + »',
      async () => {
        const element = await mount(CLASSES, CLASSES_EXTEND,
          { readonly: true });
        await dblclick(centerOf(lineOf(element, 'Client#0')));
        await frames();
        expect(field(element)).toBeNull();
        element.select('Client');
        await frames();
        expect(element.shadowRoot
          .querySelector('[data-add-member-for]')).toBeNull();
        await press('Alt+ArrowDown');
        expect(mermaid(element)).toBe(CLASSES);
      });

    it('boîte par référence : contenu non éditable, pas de « + »',
      async () => {
        const element = document.createElement('urban-class');
        element.style.display = 'block';
        element.style.width = '400px';
        element.style.height = '300px';
        document.body.appendChild(element);
        element.schemaResolver = async () => ({
          title: 'CLIENT', type: 'object',
          properties: { id: { type: 'integer' } }
        });
        const resolved = new Promise((resolve) => {
          element.addEventListener('urban-class-resolved', resolve,
            { once: true });
        });
        element.setSource({ mermaid: 'erDiagram\n  CLIENT\n', extend: {
          version: 1,
          items: { CLIENT: { contenu: 'reference', position: { x: 16, y: 16 },
            reference: { cle: 'c', type: 'dataset' } } }
        } });
        element.zoom = 1;
        await resolved;
        await expect.poll(() => lineOf(element, 'CLIENT#0')).not.toBeNull();
        await frames();
        await dblclick(centerOf(lineOf(element, 'CLIENT#0')));
        await frames();
        expect(field(element)).toBeNull();
        expect(element.shadowRoot
          .querySelector('[data-add-member-for="CLIENT"]')).toBeNull();
      });
  });
