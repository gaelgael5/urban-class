/**
 * L'élément <urban-class> de bout en bout (tickets « Rendu SVG » et
 * « Vue source ») : setSource dessine dans le Shadow DOM, getSource
 * rend le texte sans perte, la vue source applique les frappes et
 * signale les erreurs sans perdre le texte, moveTo écrit la position
 * aimantée dans l'annexe, annulation, zoom, export SVG autonome.
 */

import { beforeEach, describe, expect, it } from 'vitest';

import '../../src/index.ts';

const MERMAID = `classDiagram
  class Client {
    +String nom
  }
  class Commande
  Client --> Commande : passe
`;

function mount() {
  const element = document.createElement('urban-class');
  element.style.width = '600px';
  element.style.height = '400px';
  document.body.appendChild(element);
  return element;
}

/** Tape `text` dans la textarea de la vue source (geste React). */
function typeInSource(element, text) {
  const textarea = element.shadowRoot.querySelector('textarea');
  expect(textarea).not.toBeNull();
  const setter = Object.getOwnPropertyDescriptor(
    HTMLTextAreaElement.prototype, 'value').set;
  setter.call(textarea, text);
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
}

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('setSource et dessin', () => {
  it('dessine le diagramme dans le Shadow DOM, chaque élément porte'
    + ' data-item-id', async () => {
    const element = mount();
    element.setSource({ mermaid: MERMAID });
    await expect.poll(() => element.shadowRoot.innerHTML)
      .toContain('data-item-id="Client"');
    const html = element.shadowRoot.innerHTML;
    expect(html).toContain('data-item-id="Commande"');
    expect(html).toContain('data-item-id="Client#0"');
    expect(html).toContain('<svg');
  });

  it('getSource rend le texte exact et getModel le genre', () => {
    const element = mount();
    element.setSource({ mermaid: MERMAID });
    expect(element.getSource().mermaid).toBe(MERMAID);
    expect(element.getModel().genre).toBe('class');
  });

  it('dessine aussi le genre er (pattes de corbeau)', async () => {
    const element = mount();
    element.setSource({
      mermaid: 'erDiagram\n  Client ||--o{ Commande : passe\n'
    });
    await expect.poll(() => element.shadowRoot.innerHTML)
      .toContain('data-item-id="Client"');
    expect(element.getModel().genre).toBe('er');
  });

  it("émet urban-class-error PARSE_ERROR sur une annexe illisible,"
    + ' sans perdre le diagramme', async () => {
    const element = mount();
    const errors = [];
    element.addEventListener('urban-class-error',
      (event) => errors.push(event.detail));
    element.setSource({ mermaid: MERMAID, extend: '{{{ pas du yaml' });
    expect(errors.some((detail) => detail.code === 'PARSE_ERROR'))
      .toBe(true);
    expect(element.getSource().mermaid).toBe(MERMAID);
  });
});

describe('vue source', () => {
  it('affiche le texte et applique une frappe valide (événement'
    + ' change)', async () => {
    const element = mount();
    element.setAttribute('view', 'source');
    element.setSource({ mermaid: MERMAID });
    await expect.poll(
      () => element.shadowRoot.querySelector('textarea')?.value
    ).toBe(MERMAID);

    const changes = [];
    element.addEventListener('urban-class-change',
      (event) => changes.push(event.detail));
    const edited = MERMAID + '  class Remise\n';
    typeInSource(element, edited);
    await expect.poll(() => element.getSource().mermaid, {
      timeout: 3000
    }).toBe(edited);
    expect(changes[changes.length - 1].mermaid).toBe(edited);
  });

  it('signale une frappe invalide sans perdre le texte tapé ni le'
    + ' dernier état valide', async () => {
    const element = mount();
    element.setAttribute('view', 'source');
    element.setSource({ mermaid: MERMAID });
    await expect.poll(
      () => element.shadowRoot.querySelector('textarea')?.value
    ).toBe(MERMAID);

    const errors = [];
    element.addEventListener('urban-class-error',
      (event) => errors.push(event.detail));
    const invalid = 'classDiagram\n  class A {\n    +int x\n';
    typeInSource(element, invalid);
    await expect.poll(
      () => errors.some((detail) => detail.code === 'PARSE_ERROR'),
      { timeout: 3000 }
    ).toBe(true);
    // bandeau d'erreur visible, texte tapé conservé à l'écran
    // (l'événement part avant le rendu React : attendre le bandeau)
    await expect.poll(
      () => element.shadowRoot.textContent, { timeout: 3000 }
    ).toContain('PARSE_ERROR');
    expect(element.shadowRoot.querySelector('textarea').value)
      .toBe(invalid);
    // le dernier état valide reste la source du composant
    expect(element.getSource().mermaid).toBe(MERMAID);
  });
});

describe('moveTo, annexe et annulation', () => {
  it("moveTo aimante sur la grille, écrit l'annexe et s'annule",
    async () => {
      const element = mount();
      element.setSource({ mermaid: MERMAID });

      const changes = [];
      element.addEventListener('urban-class-change',
        (event) => changes.push(event.detail));
      expect(element.canUndo).toBe(false);

      element.moveTo('Client', { x: 37, y: 53 });
      // grille par défaut : 8 → (40, 56)
      const written = element.getSource().extend.items.Client.position;
      expect(written).toEqual({ x: 40, y: 56 });
      expect(changes.length).toBe(1);
      expect(element.canUndo).toBe(true);

      element.undo();
      expect(element.getSource().extend.items.Client?.position)
        .toBeUndefined();
      expect(element.canRedo).toBe(true);

      element.redo();
      expect(element.getSource().extend.items.Client.position)
        .toEqual({ x: 40, y: 56 });
    });

  it('moveTo refuse un identifiant inconnu (UNKNOWN_ID) et la'
    + ' lecture seule (READONLY)', () => {
    const element = mount();
    element.setSource({ mermaid: MERMAID });
    const codeOf = (action) => {
      try {
        action();
        return null;
      } catch (error) {
        return error.code;
      }
    };
    expect(codeOf(() => element.moveTo('Fantome', { x: 0, y: 0 })))
      .toBe('UNKNOWN_ID');
    element.readonly = true;
    expect(codeOf(() => element.moveTo('Client', { x: 0, y: 0 })))
      .toBe('READONLY');
  });

  it("update(id, { position }) et autoLayout écrivent l'annexe en"
    + ' une action annulable', () => {
    const element = mount();
    element.setSource({ mermaid: MERMAID });
    element.update('Commande', { position: { x: 160, y: 240 } });
    expect(element.getSource().extend.items.Commande.position)
      .toEqual({ x: 160, y: 240 });

    element.autoLayout();
    const items = element.getSource().extend.items;
    expect(items.Client.position).toBeDefined();
    expect(items.Commande.position).toBeDefined();

    element.undo();
    expect(element.getSource().extend.items.Commande.position)
      .toEqual({ x: 160, y: 240 });
  });
});

describe('zoom', () => {
  it('zoomTo borne et émet urban-class-zoom ; zoomIn suit les'
    + ' paliers', async () => {
    const element = mount();
    element.setSource({ mermaid: MERMAID });
    const zooms = [];
    element.addEventListener('urban-class-zoom',
      (event) => zooms.push(event.detail));

    element.zoomTo(2);
    expect(element.zoom).toBe(2);
    expect(zooms[zooms.length - 1]).toEqual({ zoom: 2, mode: 'fixed' });

    element.zoomIn();
    expect(element.zoom).toBe(3);
    element.zoomTo(99);
    expect(element.zoom).toBe(4);
    element.zoomTo(0.01);
    expect(element.zoom).toBe(0.25);
  });

  it('fit() sans argument ajuste le zoom (mode fit-all) et le dessin'
    + ' est centré dans la zone', async () => {
    const element = mount();
    element.setSource({ mermaid: MERMAID });
    await expect.poll(() => element.shadowRoot.innerHTML)
      .toContain('data-item-id="Client"');
    element.zoomTo(0.5);
    const zooms = [];
    element.addEventListener('urban-class-zoom',
      (event) => zooms.push(event.detail));
    element.fit();
    expect(element.zoom).toBe('fit-all');
    expect(zooms[zooms.length - 1].mode).toBe('fit-all');
    expect(zooms[zooms.length - 1].zoom).toBeGreaterThan(0.5);
    // l'axe non limitant (ici la hauteur) est centré : marges hautes
    // et basses égales, non nulles
    await expect.poll(() => {
      const content = element.shadowRoot
        .querySelector('.urban-class-content').getBoundingClientRect();
      const scroller = element.shadowRoot
        .querySelector('.urban-class-scroll').getBoundingClientRect();
      return content.top - scroller.top;
    }).toBeGreaterThan(10);
    const content = element.shadowRoot
      .querySelector('.urban-class-content').getBoundingClientRect();
    const scroller = element.shadowRoot
      .querySelector('.urban-class-scroll').getBoundingClientRect();
    expect(Math.abs((content.top - scroller.top)
      - (scroller.bottom - content.bottom))).toBeLessThanOrEqual(2);
  });

  it('fit() recentre le défilement quand le dessin déborde encore',
    async () => {
      const element = mount();
      element.setSource({ mermaid: MERMAID });
      await expect.poll(() => element.shadowRoot.innerHTML)
        .toContain('data-item-id="Client"');
      // un dessin bien plus large que la zone, même au zoom minimal
      element.moveTo('Commande', { x: 4000, y: 20 });
      element.fit();
      const scroller = element.shadowRoot
        .querySelector('.urban-class-scroll');
      await expect.poll(() => scroller.scrollLeft).toBeGreaterThan(10);
      const expected =
        (scroller.scrollWidth - scroller.clientWidth) / 2;
      expect(Math.abs(scroller.scrollLeft - expected))
        .toBeLessThanOrEqual(1);
    });
});

describe('export', () => {
  it('exportSvg rend un SVG autonome aux couleurs résolues', async () => {
    const element = mount();
    element.setSource({ mermaid: MERMAID });
    const svg = await element.exportSvg();
    expect(svg.startsWith('<svg xmlns=')).toBe(true);
    expect(svg).toContain('viewBox=');
    expect(svg).toContain('data-item-id="Client"');
    expect(svg).not.toContain('var(--urban-class-');
  });
});

describe('insertion et retrait (contrat : insertBox, insertMember,'
  + ' insertRelation, insertNote, remove)', () => {
  const codeOf = (action) => {
    try {
      action();
      return null;
    } catch (error) {
      return error.code;
    }
  };

  it('insertBox ajoute une classe (libellé, position aimantée),'
    + ' refuse un doublon', () => {
    const element = mount();
    element.setSource({ mermaid: MERMAID });
    element.insertBox({
      id: 'Remise', label: 'Remise fidèle', position: { x: 37, y: 53 }
    });
    const source = element.getSource();
    expect(source.mermaid).toContain('  class Remise["Remise fidèle"]');
    expect(source.extend.items.Remise.position)
      .toEqual({ x: 40, y: 56 });
    expect(element.getModel().boxes.some((box) => box.id === 'Remise'))
      .toBe(true);
    expect(codeOf(() => element.insertBox({ id: 'Client' })))
      .toBe('DUPLICATE_ID');
    expect(codeOf(() => element.insertBox({ id: 'pas un nom !' })))
      .toBe('PARSE_ERROR');
  });

  it('insertMember ouvre le bloc au besoin et rend l’id du membre ;'
    + ' index respecté', () => {
    const element = mount();
    element.setSource({ mermaid: MERMAID });
    // Commande est déclarée sans bloc
    const id = element.insertMember('Commande', {
      kind: 'attribute', visibility: '+', name: 'total', type: 'Decimal'
    });
    expect(id).toBe('Commande#0');
    expect(element.getSource().mermaid)
      .toContain('  class Commande {\n    +Decimal total\n  }');
    // au rang 0 de Client, devant +String nom
    const first = element.insertMember('Client', {
      kind: 'method', visibility: '+', name: 'valider',
      parameters: '', type: 'bool'
    }, 0);
    expect(first).toBe('Client#0');
    const client = element.getModel().boxes
      .find((box) => box.id === 'Client');
    expect(client.members.map((member) => member.name))
      .toEqual([ 'valider', 'nom' ]);
    expect(codeOf(() => element.insertMember('Fantome', { name: 'x' })))
      .toBe('UNKNOWN_ID');
  });

  it('insertRelation (class) : défaut association, id écrit en'
    + ' commentaire %% @', () => {
    const element = mount();
    element.setSource({ mermaid: MERMAID });
    const id = element.insertRelation({ from: 'Commande', to: 'Client' });
    expect(id).toMatch(/^r-/);
    const mermaid = element.getSource().mermaid;
    expect(mermaid).toContain(`  %% @${ id }`);
    expect(mermaid).toContain('  Commande --> Client');
    const composition = element.insertRelation({
      from: 'Client', to: 'Commande', type: 'composition',
      label: 'contient', cardinality: { from: '1', to: '0..*' }
    });
    expect(element.getSource().mermaid)
      .toContain('  Client "1" *-- "0..*" Commande : contient');
    const relation = element.getModel().relations
      .find((candidate) => candidate.id === composition);
    expect(relation.type_class).toBe('composition');
    expect(codeOf(() => element.insertRelation(
      { from: 'Client', to: 'Fantome' }))).toBe('UNKNOWN_ID');
  });

  it('insertRelation (er) : défauts exactly-one → zero-or-more', () => {
    const element = mount();
    element.setSource({
      mermaid: 'erDiagram\n  CLIENT ||--o{ COMMANDE : passe\n'
    });
    element.insertBox({ id: 'FACTURE' });
    const id = element.insertRelation({
      from: 'CLIENT', to: 'FACTURE', label: 'reçoit'
    });
    expect(element.getSource().mermaid)
      .toContain('  CLIENT ||--o{ FACTURE : "reçoit"');
    const relation = element.getModel().relations
      .find((candidate) => candidate.id === id);
    expect(relation.cardinality_er)
      .toEqual({ from: 'exactly-one', to: 'zero-or-more' });
  });

  it('insertRelation par clef d’objet : { cle } résolu par'
    + ' reference.cle de l’annexe', () => {
    const element = mount();
    element.setSource({
      mermaid: MERMAID,
      extend: {
        version: 1,
        items: {
          Client: { reference: { cle: 'client', type: 'json-schema' } },
          Commande: { reference: { cle: 'commande', type: 'json-schema' } }
        }
      }
    });
    const id = element.insertRelation({
      from: { cle: 'client' }, to: { cle: 'commande' },
      type: 'composition'
    });
    expect(id).toMatch(/^r-/);
    expect(element.getSource().mermaid)
      .toContain('  Client *-- Commande');
    // mélange accepté : nom d'un côté, clef de l'autre
    element.insertRelation({ from: 'Commande', to: { cle: 'client' } });
    expect(element.getSource().mermaid)
      .toContain('  Commande --> Client');
    // clef inconnue → UNKNOWN_ID, rien d'écrit
    const avant = element.getSource().mermaid;
    expect(codeOf(() => element.insertRelation(
      { from: { cle: 'fantome' }, to: 'Client' }))).toBe('UNKNOWN_ID');
    expect(element.getSource().mermaid).toBe(avant);
    // clef portée par deux boîtes → DUPLICATE_ID, rien d'écrit
    element.update('Commande', {
      extend: { reference: { cle: 'client', type: 'json-schema' } }
    });
    const double = element.getSource().mermaid;
    expect(codeOf(() => element.insertRelation(
      { from: { cle: 'client' }, to: 'Client' }))).toBe('DUPLICATE_ID');
    expect(element.getSource().mermaid).toBe(double);
  });

  it('insertNote rattache à une boîte ; GENRE_MISMATCH en er', () => {
    const element = mount();
    element.setSource({ mermaid: MERMAID });
    const id = element.insertNote({
      for: 'Client', text: 'la racine du domaine'
    });
    expect(element.getSource().mermaid)
      .toContain('  note for Client "la racine du domaine"');
    expect(element.getModel().notes.some((note) => note.id === id))
      .toBe(true);

    const er = mount();
    er.setSource({ mermaid: 'erDiagram\n  CLIENT\n' });
    const codeEr = (() => {
      try {
        er.insertNote({ text: 'x' });
        return null;
      } catch (error) {
        return error.code;
      }
    })();
    expect(codeEr).toBe('GENRE_MISMATCH');
  });

  it('remove : une boîte part avec ses relations, ses notes et son'
    + ' annexe ; un membre part seul ; undo restaure', () => {
    const element = mount();
    element.setSource({ mermaid: MERMAID });
    element.insertNote({ for: 'Commande', text: 'à livrer' });
    element.moveTo('Commande', { x: 80, y: 80 });
    const before = element.getSource().mermaid;

    element.remove([ 'Commande' ]);
    const after = element.getSource();
    expect(after.mermaid).not.toContain('Commande');
    expect(after.mermaid).not.toContain('à livrer');
    expect(element.getModel().relations).toEqual([]);
    expect(after.extend.items.Commande).toBeUndefined();

    element.undo();
    expect(element.getSource().mermaid).toBe(before);

    element.remove([ 'Client#0' ]);
    expect(element.getSource().mermaid).not.toContain('+String nom');
    expect(element.getSource().mermaid).toContain('class Client {');

    expect(codeOf(() => element.remove([ 'Fantome' ])))
      .toBe('UNKNOWN_ID');
  });

  it('remove(ids) retire les items sélectionnés de la sélection ;'
    + ' remove() sans argument reste celui du DOM', () => {
    const element = mount();
    element.setSource({ mermaid: MERMAID });
    element.select([ 'Client', 'Commande' ]);
    element.remove([ 'Commande' ]);
    expect(element.getSelection().map((item) => item.id))
      .toEqual([ 'Client' ]);
    expect(element.isConnected).toBe(true);
    element.remove();
    expect(element.isConnected).toBe(false);
  });
});

describe('libellés et propriétés exclues', () => {
  it("update(id, { label }) écrit le libellé d'une boîte, l'encode"
    + ' entre guillemets, et le vide le retire', () => {
    const element = mount();
    element.setSource({ mermaid: MERMAID });
    element.update('Commande', { label: 'Vente "flash"' });
    expect(element.getSource().mermaid)
      .toContain('  class Commande["Vente #34;flash#34;"]');
    expect(element.getModel().boxes
      .find((box) => box.id === 'Commande').label).toBe('Vente "flash"');

    element.update('Commande', { label: '' });
    expect(element.getSource().mermaid).toContain('\n  class Commande\n');
    expect(element.getModel().boxes
      .find((box) => box.id === 'Commande').label).toBe('Commande');
  });

  it("l'annexe proprietes_exclues masque des membres au dessin sans"
    + ' toucher le document', async () => {
    const element = mount();
    element.setSource({
      mermaid: MERMAID,
      extend: {
        version: 1,
        items: { Client: { proprietes_exclues: [ 'nom' ] } }
      }
    });
    await expect.poll(() => element.shadowRoot.innerHTML)
      .toContain('data-item-id="Client"');
    // masqué au dessin…
    expect(element.shadowRoot.innerHTML)
      .not.toContain('data-item-id="Client#0"');
    // …mais toujours dans le document et le modèle
    expect(element.getSource().mermaid).toContain('+String nom');
    const client = element.getModel().boxes
      .find((box) => box.id === 'Client');
    expect(client.members.length).toBe(1);
    expect(client.extend.proprietes_exclues).toEqual([ 'nom' ]);
    // tout réafficher : l'entrée disparaît
    element.update('Client', { extend: { proprietes_exclues: null } });
    await expect.poll(() => element.shadowRoot.innerHTML)
      .toContain('data-item-id="Client#0"');
  });
});

describe("édition sur place (double-clic, contrat : comportements"
  + ' repris d’urban-sequence)', () => {
  const ready = async (element, mermaid = MERMAID) => {
    element.setSource({ mermaid });
    await expect.poll(() => element.shadowRoot.innerHTML)
      .toContain('data-item-id=');
  };
  const dblclickOn = (element, id) => {
    element.shadowRoot.querySelector(`[data-item-id="${ id }"]`)
      .dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  };
  const inlineInput = (element) =>
    element.shadowRoot.querySelector('.urban-class-inline');
  const openEditor = async (element, id) => {
    dblclickOn(element, id);
    await expect.poll(() => inlineInput(element) !== null).toBe(true);
    return inlineInput(element);
  };

  it('double-clic sur une boîte : le libellé s’édite sur place,'
    + ' Entrée valide', async () => {
    const element = mount();
    await ready(element);
    const input = await openEditor(element, 'Client');
    expect(input.value).toBe('Client');
    input.value = 'Client fidèle';
    input.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Enter', bubbles: true
    }));
    await expect.poll(() => inlineInput(element)).toBeNull();
    expect(element.getSource().mermaid)
      .toContain('class Client["Client fidèle"] {');
  });

  it('double-clic sur une note (jaune) : le texte s’édite sur place',
    async () => {
      const element = mount();
      await ready(element,
        'classDiagram\n  class A\n  note for A "hello"\n');
      const note = element.getModel().notes[0];
      const input = await openEditor(element, note.id);
      expect(input.value).toBe('hello');
      input.value = 'bonjour';
      input.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Enter', bubbles: true
      }));
      await expect.poll(() => element.getModel().notes[0].text)
        .toBe('bonjour');
      expect(element.getSource().mermaid)
        .toContain('note for A "bonjour"');
    });

  it('Échap abandonne sans modifier ; readonly n’ouvre pas l’éditeur',
    async () => {
      const element = mount();
      await ready(element);
      const before = element.getSource().mermaid;
      const input = await openEditor(element, 'Client');
      input.value = 'Perdu';
      input.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Escape', bubbles: true
      }));
      await expect.poll(() => inlineInput(element)).toBeNull();
      expect(element.getSource().mermaid).toBe(before);

      element.readonly = true;
      dblclickOn(element, 'Client');
      await new Promise((resolve) => setTimeout(resolve, 60));
      expect(inlineInput(element)).toBeNull();
    });
});

describe('sélection au clic', () => {
  const ready = async (element) => {
    element.setSource({ mermaid: MERMAID });
    await expect.poll(() => element.shadowRoot.innerHTML)
      .toContain('data-item-id="Client"');
  };
  const clickOn = (element, id, init = {}) => {
    element.shadowRoot.querySelector(`[data-item-id="${ id }"]`)
      .dispatchEvent(new MouseEvent('click', { bubbles: true, ...init }));
  };

  it("cliquer une boîte émet urban-class-select (annulable, items,"
    + ' apply) et la surligne', async () => {
    const element = mount();
    await ready(element);
    const selections = [];
    element.addEventListener('urban-class-select', (event) => {
      event.preventDefault();
      selections.push(event.detail);
    });
    clickOn(element, 'Client');
    expect(selections.length).toBe(1);
    expect(selections[0].items.map((item) => item.id))
      .toEqual([ 'Client' ]);
    expect(element.getSelection().map((item) => item.id))
      .toEqual([ 'Client' ]);
    await expect.poll(() => element.shadowRoot.innerHTML)
      .toContain('data-selected');
    // apply(id, patch) modifie par update()
    selections[0].apply('Client',
      { extend: { description: 'la racine' } });
    expect(element.getSource().extend.items.Client.description)
      .toBe('la racine');
  });

  it('cliquer une ligne de membre sélectionne le membre, pas la'
    + ' boîte', async () => {
    const element = mount();
    await ready(element);
    clickOn(element, 'Client#0');
    expect(element.getSelection().map((item) => item.id))
      .toEqual([ 'Client#0' ]);
    expect(element.getSelection()[0].kind).toBe('attribute');
  });

  it('Ctrl ajoute et retire ; clic dans le vide et Échap vident',
    async () => {
      const element = mount();
      await ready(element);
      const emitted = [];
      element.addEventListener('urban-class-select', (event) => {
        event.preventDefault();
        emitted.push(event.detail.items.map((item) => item.id));
      });
      clickOn(element, 'Client');
      clickOn(element, 'Commande', { ctrlKey: true });
      expect(emitted[emitted.length - 1])
        .toEqual([ 'Client', 'Commande' ]);
      clickOn(element, 'Client', { ctrlKey: true });
      expect(emitted[emitted.length - 1]).toEqual([ 'Commande' ]);
      // clic dans le vide (le fond du dessin) : sélection vidée
      element.shadowRoot.querySelector('.urban-class-diagram')
        .dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(emitted[emitted.length - 1]).toEqual([]);
      // Échap
      clickOn(element, 'Client');
      element.shadowRoot.querySelector('.urban-class-scroll')
        .dispatchEvent(new KeyboardEvent('keydown', {
          key: 'Escape', bubbles: true
        }));
      expect(emitted[emitted.length - 1]).toEqual([]);
      expect(element.getSelection()).toEqual([]);
    });

  it('select() programmatique surligne et émet comme un clic',
    async () => {
      const element = mount();
      await ready(element);
      let emitted = 0;
      element.addEventListener('urban-class-select', () => emitted++);
      expect(element.select([ 'Commande' ])).toBe(true);
      expect(element.getSelection().map((item) => item.id))
        .toEqual([ 'Commande' ]);
      expect(emitted).toBe(1);
      await expect.poll(() => element.shadowRoot.innerHTML)
        .toContain('data-selected');
    });
});

describe('tracé de relation (contrat : urban-class-connect,'
  + ' annulable)', () => {
  const ready = async (element, source) => {
    element.setSource(source);
    await expect.poll(() =>
      element.shadowRoot.querySelector('.uc-handle')).not.toBeNull();
  };

  const scrollerOf = (element) =>
    element.shadowRoot.querySelector('.urban-class-scroll');

  const pointer = (type, target, init = {}) => {
    target.dispatchEvent(new PointerEvent(type, {
      bubbles: true, pointerId: 7, ...init
    }));
  };

  const handleOf = (element, id) => element.shadowRoot
    .querySelector(`.uc-handle[data-connect-from="${ id }"]`);

  /** Tire un lien de la poignée de `fromId` jusqu'à la boîte `toId`. */
  const trace = (element, fromId, toId) => {
    const handle = handleOf(element, fromId);
    expect(handle).not.toBeNull();
    pointer('pointerdown', handle);
    pointer('pointermove', scrollerOf(element),
      { clientX: 50, clientY: 50 });
    pointer('pointerup', element.shadowRoot
      .querySelector(`[data-item-id="${ toId }"]`));
  };

  it('tirer de la poignée vers une boîte insère l’association par'
    + ' défaut : un seul change, relation sélectionnée,'
    + ' annulable d’un coup', async () => {
    const element = mount();
    await ready(element, { mermaid: MERMAID });
    let changes = 0;
    element.addEventListener('urban-class-change', () => changes++);
    trace(element, 'Commande', 'Client');
    const mermaid = element.getSource().mermaid;
    expect(mermaid).toContain('  Commande --> Client\n');
    expect(mermaid).toMatch(/%% @r-/);
    expect(changes).toBe(1);
    const selected = element.getSelection();
    expect(selected).toHaveLength(1);
    expect(selected[0].kind).toBe('relation');
    element.undo();
    expect(element.getSource().mermaid).toBe(MERMAID);
  });

  it('genre er : la boîte de départ est le côté « plusieurs »'
    + ' (COMMANDE }o--|| CLIENT)', async () => {
    const element = mount();
    await ready(element, {
      mermaid: 'erDiagram\n  CLIENT {\n    string id PK\n  }\n'
        + '  COMMANDE {\n    string id PK\n  }\n'
    });
    trace(element, 'COMMANDE', 'CLIENT');
    expect(element.getSource().mermaid)
      .toContain('  COMMANDE }o--|| CLIENT');
  });

  it('annulable : preventDefault n’insère rien, apply(relation)'
    + ' insère le choix de l’hôte', async () => {
    const element = mount();
    await ready(element, { mermaid: MERMAID });
    let detail = null;
    element.addEventListener('urban-class-connect', (event) => {
      event.preventDefault();
      detail = event.detail;
    });
    trace(element, 'Commande', 'Client');
    expect(detail).not.toBeNull();
    expect(detail.from).toBe('Commande');
    expect(detail.to).toBe('Client');
    expect(detail.genre).toBe('class');
    expect(element.getModel().relations).toHaveLength(1);
    detail.apply({ type: 'composition', label: 'contient' });
    expect(element.getSource().mermaid)
      .toContain('  Commande *-- Client : contient');
    expect(element.getSelection()[0].kind).toBe('relation');
  });

  it('pendant le tracé le curseur est une croix ; au survol d’une'
    + ' boîte cible il montre que le dépôt est possible', async () => {
    const element = mount();
    await ready(element, { mermaid: MERMAID });
    const scroller = scrollerOf(element);
    pointer('pointerdown', handleOf(element, 'Commande'));
    // dans le vide : croix, pas de cible signalée
    const rect = element.shadowRoot
      .querySelector('.urban-class-content').getBoundingClientRect();
    const vide = { clientX: rect.left - 10, clientY: rect.top + 5 };
    pointer('pointermove', scroller, vide);
    await expect.poll(() => scroller.classList
      .contains('urban-class-connecting')).toBe(true);
    expect(scroller.classList.contains('urban-class-connect-target'))
      .toBe(false);
    expect(getComputedStyle(scroller).cursor).toBe('crosshair');
    // sur une boîte : la cible est signalée par le curseur
    const target = element.shadowRoot
      .querySelector('[data-item-id="Client"]');
    pointer('pointermove', target, { clientX: 60, clientY: 60 });
    await expect.poll(() => scroller.classList
      .contains('urban-class-connect-target')).toBe(true);
    expect(getComputedStyle(target).cursor).toBe('copy');
    // relâché dans le vide : curseur normal, rien n'est inséré
    const before = element.getModel().relations.length;
    pointer('pointerup', scroller, vide);
    await expect.poll(() => scroller.classList
      .contains('urban-class-connecting')).toBe(false);
    expect(element.getModel().relations).toHaveLength(before);
  });

  it('réflexif : une boîte vers elle-même', async () => {
    const element = mount();
    await ready(element, { mermaid: MERMAID });
    trace(element, 'Client', 'Client');
    expect(element.getSource().mermaid)
      .toContain('  Client --> Client\n');
  });

  it('Alt+appui sur une boîte démarre aussi le tracé', async () => {
    const element = mount();
    await ready(element, { mermaid: MERMAID });
    pointer('pointerdown',
      element.shadowRoot.querySelector('[data-item-id="Client"]'),
      { altKey: true });
    pointer('pointerup',
      element.shadowRoot.querySelector('[data-item-id="Commande"]'));
    expect(element.getSource().mermaid)
      .toContain('  Client --> Commande\n');
  });

  it('relâché dans le vide ou Échap : rien, la sélection ne bouge'
    + ' pas', async () => {
    const element = mount();
    await ready(element, { mermaid: MERMAID });
    element.select([ 'Client' ]);
    const avant = element.getSource().mermaid;
    let connects = 0;
    element.addEventListener('urban-class-connect', () => connects++);
    // relâché dans le vide
    pointer('pointerdown', handleOf(element, 'Client'));
    pointer('pointermove', scrollerOf(element),
      { clientX: 30, clientY: 30 });
    pointer('pointerup', scrollerOf(element),
      { clientX: -200, clientY: -200 });
    // Échap pendant un tracé : le pointerup qui suit est inerte
    pointer('pointerdown', handleOf(element, 'Client'));
    scrollerOf(element).dispatchEvent(new KeyboardEvent('keydown',
      { key: 'Escape', bubbles: true }));
    pointer('pointerup', element.shadowRoot
      .querySelector('[data-item-id="Commande"]'));
    expect(connects).toBe(0);
    expect(element.getSource().mermaid).toBe(avant);
    expect(element.getSelection().map((item) => item.id))
      .toEqual([ 'Client' ]);
  });

  it('readonly : pas de poignée, Alt+appui inerte', async () => {
    const element = mount();
    element.setAttribute('readonly', '');
    element.setSource({ mermaid: MERMAID });
    await expect.poll(() => element.shadowRoot.innerHTML)
      .toContain('data-item-id="Client"');
    expect(element.shadowRoot.querySelector('.uc-handle')).toBeNull();
    pointer('pointerdown',
      element.shadowRoot.querySelector('[data-item-id="Client"]'),
      { altKey: true });
    pointer('pointerup',
      element.shadowRoot.querySelector('[data-item-id="Commande"]'));
    expect(element.getModel().relations).toHaveLength(1);
  });

  it('l’export SVG ne contient jamais la poignée', async () => {
    const element = mount();
    await ready(element, { mermaid: MERMAID });
    expect(await element.exportSvg()).not.toContain('uc-handle');
  });
});

describe('boîtes par référence (contrat : contenu_reference,'
  + ' delegues.schemaResolver)', () => {
  const codeOf = (action) => {
    try {
      action();
      return null;
    } catch (error) {
      return error.code;
    }
  };

  const ER = 'erDiagram\n  CLIENT\n  COMMANDE {\n    string id PK\n  }\n';

  const EXTEND_REF = (entry = {}) => ({
    version: 1,
    items: {
      CLIENT: {
        contenu: 'reference',
        reference: { cle: 'client', type: 'json-schema' },
        ...entry
      }
    }
  });

  const SCHEMA_CLIENT = {
    title: 'Client',
    type: 'object',
    properties: {
      id: { type: 'string', format: 'uuid', 'x-keys': [ 'PK' ] },
      nom: { type: 'string', description: 'le nom affiché' },
      actif: { type: 'boolean' }
    }
  };

  const resolved = (element) => new Promise((resolve) => {
    element.addEventListener('urban-class-resolved',
      (event) => resolve(event.detail), { once: true });
  });

  it('résout le contenu au chargement (er) : modèle et dessin le'
    + ' montrent, getSource ne l’écrit jamais', async () => {
    const element = mount();
    element.schemaResolver = async () => SCHEMA_CLIENT;
    const done = resolved(element);
    element.setSource({ mermaid: ER, extend: EXTEND_REF() });
    const detail = await done;
    expect(detail.failed).toEqual([]);
    const client = element.getModel().boxes
      .find((box) => box.id === 'CLIENT');
    expect(client.label).toBe('Client');
    expect(client.attributes.map((attribute) => [
      attribute.type, attribute.name, attribute.keys, attribute.comment
    ])).toEqual([
      [ 'uuid', 'id', [ 'PK' ], null ],
      [ 'string', 'nom', [], 'le nom affiché' ],
      [ 'bool', 'actif', [], null ]
    ]);
    expect(client.attributes[0].id).toBe('CLIENT#0');
    await expect.poll(() => element.shadowRoot.innerHTML)
      .toContain('data-item-id="CLIENT#0"');
    expect(element.getSource().mermaid).toBe(ER);
  });

  it('genre class : attributs publics +type nom', async () => {
    const element = mount();
    element.schemaResolver = async () => SCHEMA_CLIENT;
    const done = resolved(element);
    const mermaid = 'classDiagram\n  class Client\n';
    element.setSource({
      mermaid,
      extend: {
        version: 1,
        items: { Client: {
          contenu: 'reference',
          reference: { cle: 'client', type: 'json-schema' }
        } }
      }
    });
    await done;
    const client = element.getModel().boxes[0];
    expect(client.members.map((member) =>
      `${ member.visibility }${ member.type } ${ member.name }`))
      .toEqual([ '+uuid id', '+string nom', '+bool actif' ]);
    expect(element.getSource().mermaid).toBe(mermaid);
  });

  it('résolveur absent : avertissement REFERENCE_UNRESOLVED, boîte en'
    + ' en-tête seul, le reste vit', async () => {
    const element = mount();
    const codes = [];
    element.addEventListener('urban-class-error',
      (event) => codes.push(event.detail.code));
    const done = resolved(element);
    element.setSource({ mermaid: ER, extend: EXTEND_REF() });
    const detail = await done;
    expect(detail.failed).toEqual([ 'CLIENT' ]);
    expect(codes).toContain('REFERENCE_UNRESOLVED');
    const client = element.getModel().boxes
      .find((box) => box.id === 'CLIENT');
    expect(client.attributes).toEqual([]);
    expect(element.getModel().boxes
      .some((box) => box.id === 'COMMANDE')).toBe(true);
  });

  it('résolution rejetée : échec signalé, le chargement n’échoue'
    + ' pas', async () => {
    const element = mount();
    element.schemaResolver = async () => {
      throw new Error('schéma introuvable');
    };
    const done = resolved(element);
    element.setSource({ mermaid: ER, extend: EXTEND_REF() });
    const detail = await done;
    expect(detail.failed).toEqual([ 'CLIENT' ]);
    expect(element.getSource().mermaid).toBe(ER);
  });

  it('REFERENCE_LOCKED : le contenu résolu ne se modifie pas, la'
    + ' boîte reste retirable', async () => {
    const element = mount();
    element.schemaResolver = async () => SCHEMA_CLIENT;
    const done = resolved(element);
    element.setSource({ mermaid: ER, extend: EXTEND_REF() });
    await done;
    const avant = element.getSource().mermaid;
    expect(codeOf(() => element.insertMember('CLIENT',
      { kind: 'attribute', type: 'string', name: 'x' })))
      .toBe('REFERENCE_LOCKED');
    expect(codeOf(() => element.remove([ 'CLIENT#0' ])))
      .toBe('REFERENCE_LOCKED');
    expect(codeOf(() => element.update('CLIENT#0', { label: 'x' })))
      .toBe('REFERENCE_LOCKED');
    expect(element.getSource().mermaid).toBe(avant);
    element.remove([ 'CLIENT' ]);
    expect(element.getModel().boxes
      .some((box) => box.id === 'CLIENT')).toBe(false);
  });

  it('proprietes_exclues s’applique au contenu résolu', async () => {
    const element = mount();
    element.schemaResolver = async () => SCHEMA_CLIENT;
    const done = resolved(element);
    element.setSource({
      mermaid: ER,
      extend: EXTEND_REF({ proprietes_exclues: [ 'nom' ] })
    });
    await done;
    await expect.poll(() => element.shadowRoot
      .querySelectorAll('[data-item-id^="CLIENT#"]').length).toBe(2);
  });

  it('setSource pendant une résolution : la réponse périmée est'
    + ' ignorée (jeton)', async () => {
    const element = mount();
    let resolveFirst;
    element.schemaResolver = () => new Promise((resolve) => {
      resolveFirst = resolve;
    });
    element.setSource({ mermaid: ER, extend: EXTEND_REF() });
    // la résolution part en microtâche : attendre qu'elle ait saisi
    // le premier résolveur avant de le périmer
    await expect.poll(() => resolveFirst).toBeTypeOf('function');
    const done = resolved(element);
    element.schemaResolver = async () => SCHEMA_CLIENT;
    resolveFirst({
      title: 'Périmé', properties: { vieux: { type: 'string' } }
    });
    const detail = await done;
    expect(detail.failed).toEqual([]);
    const client = element.getModel().boxes
      .find((box) => box.id === 'CLIENT');
    expect(client.label).toBe('Client');
    expect(client.attributes.some((attribute) =>
      attribute.name === 'vieux')).toBe(false);
  });

  it('recharger (re-setSource du même texte) re-résout', async () => {
    const element = mount();
    let calls = 0;
    element.schemaResolver = async () => {
      calls++;
      return SCHEMA_CLIENT;
    };
    const first = resolved(element);
    element.setSource({ mermaid: ER, extend: EXTEND_REF() });
    await first;
    const second = resolved(element);
    element.setSource(element.getSource());
    await second;
    expect(calls).toBe(2);
  });
});

describe('outils d’objet (contrat : proprietes.itemTools,'
  + ' evenements.urban-class-tool)', () => {
  const TOOLS = [
    {
      name: 'supprimer',
      label: 'Supprimer du diagramme',
      svg: '<svg viewBox="0 0 16 16"><path d="M2 2 L14 14"/></svg>'
    },
    {
      name: 'ouvrir',
      label: 'Ouvrir chez l’hôte',
      svg: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6"/></svg>'
    }
  ];

  const ready = async (element) => {
    element.setSource({ mermaid: MERMAID });
    await expect.poll(() => element.shadowRoot
      .querySelector('[data-item-id="Client"]')).not.toBeNull();
  };

  const toggleOf = (element, id) => element.shadowRoot
    .querySelector(`[data-tools-for="${ id }"]`);

  const click = (target) => {
    target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  };

  it('sans itemTools pas de chevron ; posés, chaque boîte porte le'
    + ' sien, dans le groupe d’affordances de la poignée', async () => {
    const element = mount();
    await ready(element);
    expect(toggleOf(element, 'Client')).toBeNull();
    element.itemTools = TOOLS;
    await expect.poll(() => toggleOf(element, 'Client')).not.toBeNull();
    expect(toggleOf(element, 'Commande')).not.toBeNull();
    expect(toggleOf(element, 'Client')
      .closest('.uc-affordances')
      .querySelector('.uc-handle')).not.toBeNull();
  });

  it('readonly : pas de chevron', async () => {
    const element = mount();
    element.readonly = true;
    element.itemTools = TOOLS;
    await ready(element);
    expect(toggleOf(element, 'Client')).toBeNull();
  });

  it('le chevron déplie le panneau à droite de la boîte (icônes de'
    + ' l’hôte, libellé en title), le re-clic le replie', async () => {
    const element = mount();
    element.itemTools = TOOLS;
    await ready(element);
    click(toggleOf(element, 'Client'));
    await expect.poll(() => element.shadowRoot
      .querySelector('.urban-class-tools')).not.toBeNull();
    const buttons = element.shadowRoot
      .querySelectorAll('.urban-class-tools button');
    expect(buttons).toHaveLength(2);
    expect(buttons[0].title).toBe('Supprimer du diagramme');
    expect(buttons[0].querySelector('path')).not.toBeNull();
    expect(buttons[1].title).toBe('Ouvrir chez l’hôte');
    click(toggleOf(element, 'Client'));
    await expect.poll(() => element.shadowRoot
      .querySelector('.urban-class-tools')).toBeNull();
  });

  it('un clic sur un outil émet urban-class-tool { tool, id },'
    + ' referme le panneau et ne touche pas au document', async () => {
    const element = mount();
    element.itemTools = TOOLS;
    await ready(element);
    const before = element.getSource().mermaid;
    let changes = 0;
    element.addEventListener('urban-class-change', () => changes++);
    let detail = null;
    element.addEventListener('urban-class-tool', (event) => {
      detail = event.detail;
    });
    click(toggleOf(element, 'Commande'));
    await expect.poll(() => element.shadowRoot
      .querySelector('.urban-class-tools button')).not.toBeNull();
    click(element.shadowRoot
      .querySelector('.urban-class-tools button'));
    expect(detail).toEqual({ tool: 'supprimer', id: 'Commande' });
    await expect.poll(() => element.shadowRoot
      .querySelector('.urban-class-tools')).toBeNull();
    expect(element.getSource().mermaid).toBe(before);
    expect(changes).toBe(0);
  });

  it('Échap referme le panneau sans toucher à la sélection ; un clic'
    + ' ailleurs le referme aussi', async () => {
    const element = mount();
    element.itemTools = TOOLS;
    await ready(element);
    element.select([ 'Client' ]);
    click(toggleOf(element, 'Client'));
    await expect.poll(() => element.shadowRoot
      .querySelector('.urban-class-tools')).not.toBeNull();
    const scroller = element.shadowRoot
      .querySelector('.urban-class-scroll');
    scroller.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Escape', bubbles: true
    }));
    await expect.poll(() => element.shadowRoot
      .querySelector('.urban-class-tools')).toBeNull();
    expect(element.getSelection()).toHaveLength(1);
    click(toggleOf(element, 'Client'));
    await expect.poll(() => element.shadowRoot
      .querySelector('.urban-class-tools')).not.toBeNull();
    click(element.shadowRoot.querySelector('[data-item-id="Commande"]'));
    await expect.poll(() => element.shadowRoot
      .querySelector('.urban-class-tools')).toBeNull();
  });

  it('l’export reste vierge : ni chevron ni affordances dans'
    + ' exportSvg', async () => {
    const element = mount();
    element.itemTools = TOOLS;
    await ready(element);
    const svg = await element.exportSvg();
    expect(svg).not.toContain('uc-tools-toggle');
    expect(svg).not.toContain('uc-affordances');
    expect(svg).not.toContain('uc-handle');
  });
});

describe('annuler/rétablir sur le dessin (contrat :'
  + ' comportements.annulation)', () => {
  const ready = async (element) => {
    element.setSource({ mermaid: MERMAID });
    await expect.poll(() => element.shadowRoot
      .querySelector('[data-item-id="Client"]')).not.toBeNull();
  };

  const key = (element, init) => {
    element.shadowRoot.querySelector('.urban-class-scroll')
      .dispatchEvent(new KeyboardEvent('keydown', {
        bubbles: true, ...init
      }));
  };

  const undoButton = (element) => element.shadowRoot
    .querySelector('button[title^="Annuler"]');
  const redoButton = (element) => element.shadowRoot
    .querySelector('button[title^="Rétablir"]');

  it('Ctrl+Z annule, Ctrl+Maj+Z rétablit, Ctrl+Y rétablit'
    + ' aussi', async () => {
    const element = mount();
    await ready(element);
    element.update('Client', { label: 'Clientèle' });
    expect(element.getSource().mermaid).toContain('Clientèle');
    key(element, { key: 'z', ctrlKey: true });
    expect(element.getSource().mermaid).not.toContain('Clientèle');
    key(element, { key: 'Z', ctrlKey: true, shiftKey: true });
    expect(element.getSource().mermaid).toContain('Clientèle');
    key(element, { key: 'z', ctrlKey: true });
    expect(element.getSource().mermaid).not.toContain('Clientèle');
    key(element, { key: 'y', ctrlKey: true });
    expect(element.getSource().mermaid).toContain('Clientèle');
  });

  it('la barre porte annuler/rétablir : inactifs à vide, actifs'
    + ' après un change, le clic agit', async () => {
    const element = mount();
    await ready(element);
    expect(undoButton(element).disabled).toBe(true);
    expect(redoButton(element).disabled).toBe(true);
    element.update('Client', { label: 'Clientèle' });
    await expect.poll(() => undoButton(element).disabled).toBe(false);
    undoButton(element).click();
    expect(element.getSource().mermaid).not.toContain('Clientèle');
    await expect.poll(() => redoButton(element).disabled).toBe(false);
    redoButton(element).click();
    expect(element.getSource().mermaid).toContain('Clientèle');
  });

  it('readonly : boutons inactifs et Ctrl+Z inopérant', async () => {
    const element = mount();
    await ready(element);
    element.update('Client', { label: 'Clientèle' });
    // attendre le re-render intermédiaire (bouton actif), sinon le
    // poll suivant passerait sur l'état initial, déjà inactif
    await expect.poll(() => undoButton(element).disabled).toBe(false);
    element.readonly = true;
    await expect.poll(() => undoButton(element).disabled).toBe(true);
    key(element, { key: 'z', ctrlKey: true });
    expect(element.getSource().mermaid).toContain('Clientèle');
  });
});

describe('références du diagramme (contrat : updateDiagram,'
  + ' annexe diagram.references)', () => {
  const REFERENCES = [
    { cle: 'client', type: 'dataset', nom: 'Client' },
    { cle: 'commande', type: 'dataset' }
  ];

  it('updateDiagram rattache la liste : modèle, annexe écrite,'
    + ' un change, annulable', async () => {
    const element = mount();
    element.setSource({ mermaid: MERMAID });
    let changes = 0;
    element.addEventListener('urban-class-change', () => changes++);
    element.updateDiagram({ extend: { references: REFERENCES } });
    expect(changes).toBe(1);
    expect(element.getModel().extend.references).toEqual(REFERENCES);
    expect(element.getSource().extend.diagram.references)
      .toEqual(REFERENCES);
    element.undo();
    expect(element.getSource().extend.diagram).toBeUndefined();
    expect(element.getModel().extend.references).toBeUndefined();
  });

  it('references: null détache la liste', async () => {
    const element = mount();
    element.setSource({ mermaid: MERMAID });
    element.updateDiagram({ extend: { references: REFERENCES } });
    element.updateDiagram({ extend: { references: null } });
    expect(element.getSource().extend.diagram).toBeUndefined();
  });

  it('une annexe chargée avec diagram.references est relue puis'
    + ' réécrite telle quelle', async () => {
    const element = mount();
    element.setSource({
      mermaid: MERMAID,
      extend: {
        version: 1,
        diagram: { references: REFERENCES },
        items: {}
      }
    });
    expect(element.getModel().extend.references).toEqual(REFERENCES);
    const source = element.getSource();
    expect(source.extend.diagram.references).toEqual(REFERENCES);
    element.setSource(source);
    expect(element.getModel().extend.references).toEqual(REFERENCES);
  });
});

describe('renommer une boîte (contrat : update(id, { id }) —'
  + ' relations, notes et annexe suivent)', () => {
  const CITED = `classDiagram
  class Client {
    +String nom
  }
  class Commande
  class Facture
  class Avoir
  Client --> Commande : passe
  Facture --> Client : adressée à
  Client *-- Avoir
  Client : +String email
  note for Client "Premier client"
`;
  const EXTEND = () => ({
    version: 1,
    items: {
      Client: {
        position: { x: 40, y: 60 },
        reference: { cle: 'client', type: 'dataset' }
      }
    }
  });

  it('réécrit les trois relations, le membre sur une ligne et la'
    + ' note ; la position et la référence suivent ; un seul change ;'
    + ' annulable', async () => {
    const element = mount();
    element.setSource({ mermaid: CITED, extend: EXTEND() });
    const before = element.getSource();
    let changes = 0;
    element.addEventListener('urban-class-change', () => changes++);
    element.select([ 'Client' ]);
    element.update('Client', { id: 'Acheteur' });
    expect(changes).toBe(1);
    const source = element.getSource();
    expect(source.mermaid).toContain('class Acheteur {');
    expect(source.mermaid).toContain('Acheteur --> Commande : passe');
    expect(source.mermaid).toContain('Facture --> Acheteur : adressée à');
    expect(source.mermaid).toContain('Acheteur *-- Avoir');
    expect(source.mermaid).toContain('Acheteur : +String email');
    expect(source.mermaid).toContain('note for Acheteur "Premier client"');
    expect(source.mermaid).not.toMatch(/\bClient\b/);
    expect(source.extend.items.Acheteur).toEqual({
      position: { x: 40, y: 60 },
      reference: { cle: 'client', type: 'dataset' }
    });
    expect(source.extend.items.Client).toBeUndefined();
    expect(element.getSelection()[0].id).toBe('Acheteur');
    element.undo();
    expect(element.getSource()).toEqual(before);
  });

  it('nom déjà pris → DUPLICATE_ID, rien ne change ; nom invalide →'
    + ' INVALID_NAME', async () => {
    const element = mount();
    element.setSource({ mermaid: CITED, extend: EXTEND() });
    const before = element.getSource();
    expect(() => element.update('Client', { id: 'Commande' }))
      .toThrowError(expect.objectContaining({ code: 'DUPLICATE_ID' }));
    expect(() => element.update('Client', { id: 'Mon Client' }))
      .toThrowError(expect.objectContaining({ code: 'INVALID_NAME' }));
    expect(element.getSource()).toEqual(before);
  });

  it('une ligne non comprise qui cite le nom bloque (RENAME_BLOCKED) ;'
    + ' un commentaire ne bloque pas', async () => {
    const element = mount();
    element.setSource({
      mermaid: 'classDiagram\n  class Client\n'
        + '  style Client fill:#eee\n'
    });
    expect(() => element.update('Client', { id: 'Acheteur' }))
      .toThrowError(expect.objectContaining({ code: 'RENAME_BLOCKED' }));
    element.setSource({
      mermaid: 'classDiagram\n  class Client\n'
        + '  %% Client est au coeur du domaine\n'
    });
    element.update('Client', { id: 'Acheteur' });
    expect(element.getSource().mermaid).toContain('class Acheteur');
    expect(element.getSource().mermaid)
      .toContain('%% Client est au coeur du domaine');
  });

  it('genre er : les relations suivent le nouveau nom', async () => {
    const element = mount();
    element.setSource({
      mermaid: 'erDiagram\n  CLIENT {\n    string id PK\n  }\n'
        + '  COMMANDE {\n    string id PK\n  }\n'
        + '  %% @r-aaaaaa\n'
        + '  COMMANDE }o--|| CLIENT : "passée par"\n'
    });
    element.update('CLIENT', { id: 'ACHETEUR' });
    expect(element.getSource().mermaid)
      .toContain('COMMANDE }o--|| ACHETEUR : "passée par"');
  });
});

describe('boîte à outils intégrée (contrat :'
  + ' comportements.boite_a_outils) et touche Suppr', () => {
  const ready = async (element, mermaid = MERMAID) => {
    element.setSource({ mermaid });
    await expect.poll(() => element.shadowRoot
      .querySelector('.urban-class-toolbox')).not.toBeNull();
  };

  const toolButton = (element, name) =>
    [ ...element.shadowRoot
      .querySelectorAll('.urban-class-toolbox button') ]
      .find((button) => button.textContent === name) ?? null;

  const scrollerOf = (element) =>
    element.shadowRoot.querySelector('.urban-class-scroll');

  const clickAt = (element, clientX, clientY) => {
    scrollerOf(element).dispatchEvent(new MouseEvent('click', {
      bubbles: true, clientX, clientY
    }));
  };

  it('genre class : Classe, Note, Relation ; genre er : Entité sans'
    + ' Note ; readonly ou toolbox="none" : masquée', async () => {
    const element = mount();
    await ready(element);
    expect(toolButton(element, 'Classe')).not.toBeNull();
    expect(toolButton(element, 'Note')).not.toBeNull();
    expect(toolButton(element, 'Relation')).not.toBeNull();
    element.setSource({ mermaid: 'erDiagram\n  CLIENT\n' });
    await expect.poll(() => toolButton(element, 'Entité')).not.toBeNull();
    expect(toolButton(element, 'Note')).toBeNull();
    element.readonly = true;
    await expect.poll(() => element.shadowRoot
      .querySelector('.urban-class-toolbox')).toBeNull();
    element.readonly = false;
    element.toolbox = 'none';
    await expect.poll(() => element.shadowRoot
      .querySelector('.urban-class-toolbox')).toBeNull();
  });

  it('armer « Classe » puis cliquer le dessin pose Classe1 à cet'
    + ' endroit : position dans l’annexe, sélection, nom en édition'
    + ' sur place ; la valider renomme', async () => {
    const element = mount();
    await ready(element);
    toolButton(element, 'Classe').click();
    await expect.poll(() => element.shadowRoot
      .querySelector('.urban-class-insert-hint')).not.toBeNull();
    const rect = scrollerOf(element).getBoundingClientRect();
    clickAt(element, rect.left + 300, rect.top + 220);
    expect(element.getModel().boxes.some((box) => box.id === 'Classe1'))
      .toBe(true);
    const entry = element.getSource().extend.items.Classe1;
    expect(entry.position).toBeDefined();
    expect(element.getSelection()[0].id).toBe('Classe1');
    await expect.poll(() => element.shadowRoot
      .querySelector('.urban-class-inline')).not.toBeNull();
    const input = element.shadowRoot.querySelector('.urban-class-inline');
    expect(input.value).toBe('Classe1');
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype, 'value').set;
    setter.call(input, 'Mon Panier');
    input.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Enter', bubbles: true
    }));
    // conversion documentée : « Mon Panier » → Mon_Panier
    expect(element.getSource().mermaid).toContain('class Mon_Panier');
    expect(element.getSource().extend.items.Mon_Panier).toBeDefined();
  });

  it('les noms par défaut restent uniques (Classe1 pris → Classe2) ;'
    + ' Échap désarme', async () => {
    const element = mount();
    await ready(element, 'classDiagram\n  class Classe1\n');
    const rect = scrollerOf(element).getBoundingClientRect();
    toolButton(element, 'Classe').click();
    await expect.poll(() => element.shadowRoot
      .querySelector('.urban-class-insert-hint')).not.toBeNull();
    clickAt(element, rect.left + 250, rect.top + 200);
    expect(element.getModel().boxes.map((box) => box.id))
      .toContain('Classe2');
    toolButton(element, 'Classe').click();
    await expect.poll(() => element.shadowRoot
      .querySelector('.urban-class-insert-hint')).not.toBeNull();
    scrollerOf(element).dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Escape', bubbles: true
    }));
    await expect.poll(() => element.shadowRoot
      .querySelector('.urban-class-insert-hint')).toBeNull();
    const count = element.getModel().boxes.length;
    clickAt(element, rect.left + 100, rect.top + 100);
    expect(element.getModel().boxes.length).toBe(count);
  });

  it('l’outil Relation arme le tracé sans poignée ni Alt ; un simple'
    + ' clic sur une boîte n’insère pas de réflexive', async () => {
    const element = mount();
    await ready(element);
    const pointer = (type, target, init = {}) => {
      target.dispatchEvent(new PointerEvent(type, {
        bubbles: true, pointerId: 9, ...init
      }));
    };
    toolButton(element, 'Relation').click();
    await expect.poll(() => element.shadowRoot
      .querySelector('.urban-class-insert-hint')).not.toBeNull();
    // simple clic (down puis up sans bouger) sur Client : rien
    pointer('pointerdown', element.shadowRoot
      .querySelector('[data-item-id="Client"]'));
    pointer('pointerup', element.shadowRoot
      .querySelector('[data-item-id="Client"]'));
    expect(element.getModel().relations).toHaveLength(1);
    // tracé armé : Commande → Client, sans Alt
    toolButton(element, 'Relation').click();
    await expect.poll(() => element.shadowRoot
      .querySelector('.urban-class-insert-hint')).not.toBeNull();
    pointer('pointerdown', element.shadowRoot
      .querySelector('[data-item-id="Commande"]'));
    pointer('pointermove', scrollerOf(element),
      { clientX: 42, clientY: 42 });
    pointer('pointerup', element.shadowRoot
      .querySelector('[data-item-id="Client"]'));
    expect(element.getSource().mermaid)
      .toContain('  Commande --> Client\n');
    // le tracé fini désarme l'outil
    await expect.poll(() => element.shadowRoot
      .querySelector('.urban-class-insert-hint')).toBeNull();
  });

  it('insérer puis retirer une boîte rend le document d’origine'
    + ' (critère d’acceptation du ticket)', async () => {
    const element = mount();
    await ready(element);
    // une première modification matérialise ids de relations et
    // positions (règle du dépôt) : stabiliser avant de comparer
    element.moveTo('Client', { x: 16, y: 16 });
    const before = element.getSource();
    const id = element.insertBox({
      id: 'Ephemere', position: { x: 100, y: 100 }
    });
    element.remove([ id ]);
    expect(element.getSource()).toEqual(before);
  });

  it('Suppr retire la sélection (la boîte part avec sa relation),'
    + ' annulable ; inopérant en readonly', async () => {
    const element = mount();
    await ready(element);
    element.select([ 'Commande' ]);
    scrollerOf(element).dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Delete', bubbles: true
    }));
    const mermaid = element.getSource().mermaid;
    expect(mermaid).not.toContain('Commande');
    element.undo();
    expect(element.getSource().mermaid).toBe(MERMAID);
    element.select([ 'Commande' ]);
    element.readonly = true;
    await expect.poll(() => element.shadowRoot
      .querySelector('.urban-class-toolbox')).toBeNull();
    scrollerOf(element).dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Delete', bubbles: true
    }));
    expect(element.getSource().mermaid).toBe(MERMAID);
  });
});

describe('déplacer une boîte (glisser-déposer et clavier, contrat :'
  + ' comportements.deplacement)', () => {
  const ready = async (element, source = { mermaid: MERMAID }) => {
    element.setSource(source);
    await expect.poll(() => element.shadowRoot
      .querySelector('[data-item-id]')).not.toBeNull();
    element.zoomTo(1);
  };

  const scrollerOf = (element) =>
    element.shadowRoot.querySelector('.urban-class-scroll');

  const pointer = (type, target, init = {}) => {
    target.dispatchEvent(new PointerEvent(type, {
      bubbles: true, pointerId: 11, ...init
    }));
  };

  const boxAt = (element, id) => {
    const rect = element.shadowRoot
      .querySelector(`[data-item-id="${ id }"] rect`);
    return rect === null
      ? null
      : { x: Number(rect.getAttribute('x')),
        y: Number(rect.getAttribute('y')) };
  };

  /** Glisse la boîte `id` de (dx, dy) pixels (zoom 1). */
  const drag = (element, id, dx, dy) => {
    pointer('pointerdown', element.shadowRoot
      .querySelector(`[data-item-id="${ id }"]`),
    { clientX: 100, clientY: 100 });
    pointer('pointermove', scrollerOf(element),
      { clientX: 100 + dx, clientY: 100 + dy });
    pointer('pointerup', scrollerOf(element),
      { clientX: 100 + dx, clientY: 100 + dy });
  };

  it('glisser écrit la position aimantée dans l’annexe — un seul'
    + ' change, Mermaid intact octet pour octet, même place au'
    + ' rechargement', async () => {
    const element = mount();
    await ready(element);
    // une première modification matérialise ids de relations et
    // positions (règle du dépôt) : stabiliser avant de comparer
    element.moveTo('Client', { x: 16, y: 16 });
    const mermaidBefore = element.getSource().mermaid;
    let changes = 0;
    element.addEventListener('urban-class-change', () => changes++);
    drag(element, 'Client', 48, 32);
    expect(changes).toBe(1);
    const source = element.getSource();
    expect(source.mermaid).toBe(mermaidBefore);
    expect(source.extend.items.Client.position)
      .toEqual({ x: 64, y: 48 });
    // rechargé ailleurs : la boîte est à la même place
    const second = mount();
    await ready(second, source);
    await expect.poll(() => boxAt(second, 'Client'))
      .toEqual({ x: 64, y: 48 });
  });

  it('quelques pixels sous le seuil : un clic (sélection), pas un'
    + ' déplacement', async () => {
    const element = mount();
    await ready(element);
    element.moveTo('Client', { x: 16, y: 16 });
    const before = element.getSource();
    let changes = 0;
    element.addEventListener('urban-class-change', () => changes++);
    drag(element, 'Client', 1, 1);
    expect(changes).toBe(0);
    expect(element.getSource()).toEqual(before);
    // le clic qui suit sélectionne normalement
    element.shadowRoot.querySelector('[data-item-id="Client"]')
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(element.getSelection().map((item) => item.id))
      .toEqual([ 'Client' ]);
  });

  it('trois boîtes sélectionnées se déplacent d’un bloc ; une seule'
    + ' annulation remet les trois', async () => {
    const element = mount();
    await ready(element,
      { mermaid: 'classDiagram\n  class A\n  class B\n  class C\n' });
    element.moveTo('A', { x: 16, y: 16 });
    element.moveTo('B', { x: 160, y: 16 });
    element.moveTo('C', { x: 16, y: 160 });
    element.select([ 'A', 'B', 'C' ]);
    let changes = 0;
    element.addEventListener('urban-class-change', () => changes++);
    drag(element, 'A', 48, 32);
    expect(changes).toBe(1);
    const items = element.getSource().extend.items;
    expect(items.A.position).toEqual({ x: 64, y: 48 });
    expect(items.B.position).toEqual({ x: 208, y: 48 });
    expect(items.C.position).toEqual({ x: 64, y: 192 });
    element.undo();
    const back = element.getSource().extend.items;
    expect(back.A.position).toEqual({ x: 16, y: 16 });
    expect(back.B.position).toEqual({ x: 160, y: 16 });
    expect(back.C.position).toEqual({ x: 16, y: 160 });
  });

  it('la boîte suit le pointeur pendant le glissement ; Échap la'
    + ' remet en place sans rien écrire', async () => {
    const element = mount();
    await ready(element);
    element.moveTo('Client', { x: 16, y: 16 });
    const before = element.getSource();
    let changes = 0;
    element.addEventListener('urban-class-change', () => changes++);
    pointer('pointerdown', element.shadowRoot
      .querySelector('[data-item-id="Client"]'),
    { clientX: 100, clientY: 100 });
    pointer('pointermove', scrollerOf(element),
      { clientX: 148, clientY: 132 });
    // la boîte (et ses relations) suivent en direct, rien n'est écrit
    await expect.poll(() => boxAt(element, 'Client'))
      .toEqual({ x: 64, y: 48 });
    expect(element.getSource()).toEqual(before);
    scrollerOf(element).dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Escape', bubbles: true
    }));
    await expect.poll(() => boxAt(element, 'Client'))
      .toEqual({ x: 16, y: 16 });
    pointer('pointerup', scrollerOf(element),
      { clientX: 148, clientY: 132 });
    expect(changes).toBe(0);
    expect(element.getSource()).toEqual(before);
  });

  it('une position négative est gardée dans l’annexe sans réécrire'
    + ' les autres ; à l’affichage tout le dessin glisse du côté'
    + ' opposé', async () => {
    const element = mount();
    await ready(element);
    element.moveTo('Commande', { x: 200, y: 16 });
    element.moveTo('Client', { x: -64, y: -24 });
    const items = element.getSource().extend.items;
    expect(items.Client.position).toEqual({ x: -64, y: -24 });
    expect(items.Commande.position).toEqual({ x: 200, y: 16 });
    await expect.poll(() => boxAt(element, 'Client'))
      .toEqual({ x: 0, y: 0 });
    expect(boxAt(element, 'Commande')).toEqual({ x: 264, y: 40 });
  });

  it('pousser au-delà du bord haut ou gauche ne bloque pas : la'
    + ' position écrite devient négative et le reste du diagramme'
    + ' est poussé du côté opposé', async () => {
    const element = mount();
    await ready(element);
    element.moveTo('Client', { x: 16, y: 16 });
    element.moveTo('Commande', { x: 240, y: 120 });
    drag(element, 'Client', -64, -48);
    const items = element.getSource().extend.items;
    expect(items.Client.position).toEqual({ x: -48, y: -32 });
    expect(items.Commande.position).toEqual({ x: 240, y: 120 });
    await expect.poll(() => boxAt(element, 'Client'))
      .toEqual({ x: 0, y: 0 });
    expect(boxAt(element, 'Commande')).toEqual({ x: 288, y: 152 });
  });

  it('grid=0 : le déplacement est au pixel près', async () => {
    const element = mount();
    element.grid = 0;
    await ready(element);
    element.moveTo('Client', { x: 15, y: 17 });
    drag(element, 'Client', 5, 7);
    expect(element.getSource().extend.items.Client.position)
      .toEqual({ x: 20, y: 24 });
  });

  it('flèches : un pas de grille (Maj : 4 pas), une annulation par'
    + ' appui ; readonly inopérant', async () => {
    const element = mount();
    await ready(element);
    element.moveTo('Client', { x: 16, y: 16 });
    element.select([ 'Client' ]);
    await expect.poll(() => element.shadowRoot
      .querySelector('[data-selected]')).not.toBeNull();
    const key = (init) => scrollerOf(element)
      .dispatchEvent(new KeyboardEvent('keydown',
        { bubbles: true, ...init }));
    key({ key: 'ArrowRight' });
    expect(element.getSource().extend.items.Client.position)
      .toEqual({ x: 24, y: 16 });
    key({ key: 'ArrowDown', shiftKey: true });
    expect(element.getSource().extend.items.Client.position)
      .toEqual({ x: 24, y: 48 });
    element.undo();
    expect(element.getSource().extend.items.Client.position)
      .toEqual({ x: 24, y: 16 });
    element.readonly = true;
    await expect.poll(() => element.shadowRoot
      .querySelector('.urban-class-toolbox')).toBeNull();
    key({ key: 'ArrowRight' });
    expect(element.getSource().extend.items.Client.position)
      .toEqual({ x: 24, y: 16 });
  });
});

describe('autoLayout : réorganiser tout ou une sélection (contrat :'
  + ' comportements.reorganiser)', () => {
  const MERMAID3 = 'classDiagram\n  class A\n  class B\n  class C\n';

  const ready = async (element, source = { mermaid: MERMAID3 }) => {
    element.setSource(source);
    await expect.poll(() => element.shadowRoot
      .querySelector('[data-item-id]')).not.toBeNull();
  };

  const rectOf = (element, id) => {
    const rect = element.shadowRoot
      .querySelector(`[data-item-id="${ id }"] rect`);
    return rect === null ? null : {
      x: Number(rect.getAttribute('x')),
      y: Number(rect.getAttribute('y')),
      width: Number(rect.getAttribute('width')),
      height: Number(rect.getAttribute('height'))
    };
  };

  const overlaps = (a, b) =>
    a.x < b.x + b.width && b.x < a.x + a.width
    && a.y < b.y + b.height && b.y < a.y + a.height;

  const reorgButton = (element) => [ ...element.shadowRoot
    .querySelectorAll('.urban-class-bar button') ]
    .find((button) => button.textContent === 'Réorganiser');

  const codeOf = (action) => {
    try {
      action();
      return null;
    } catch (error) {
      return error.code ?? String(error);
    }
  };

  it('autoLayout() sur un diagramme en désordre : plus aucun'
    + ' chevauchement, positions écrites, annulable en une fois',
  async () => {
    const element = mount();
    await ready(element);
    element.moveTo('A', { x: 16, y: 16 });
    element.moveTo('B', { x: 16, y: 16 });
    element.moveTo('C', { x: 16, y: 16 });
    let changes = 0;
    element.addEventListener('urban-class-change', () => changes++);
    element.autoLayout();
    expect(changes).toBe(1);
    const items = element.getSource().extend.items;
    for (const id of [ 'A', 'B', 'C' ]) {
      expect(items[id].position).toBeDefined();
      await expect.poll(() => rectOf(element, id))
        .toMatchObject(items[id].position);
    }
    const rects = [ 'A', 'B', 'C' ].map((id) => rectOf(element, id));
    expect(overlaps(rects[0], rects[1])).toBe(false);
    expect(overlaps(rects[0], rects[2])).toBe(false);
    expect(overlaps(rects[1], rects[2])).toBe(false);
    element.undo();
    const back = element.getSource().extend.items;
    expect(back.A.position).toEqual({ x: 16, y: 16 });
    expect(back.B.position).toEqual({ x: 16, y: 16 });
    expect(back.C.position).toEqual({ x: 16, y: 16 });
  });

  it('autoLayout([C]) ne bouge que C, sans chevaucher les autres',
    async () => {
      const element = mount();
      await ready(element);
      element.moveTo('A', { x: 16, y: 16 });
      element.moveTo('B', { x: 160, y: 16 });
      element.moveTo('C', { x: 16, y: 16 });
      element.autoLayout([ 'C' ]);
      const items = element.getSource().extend.items;
      expect(items.A.position).toEqual({ x: 16, y: 16 });
      expect(items.B.position).toEqual({ x: 160, y: 16 });
      expect(items.C.position).not.toEqual({ x: 16, y: 16 });
      await expect.poll(() => rectOf(element, 'C'))
        .toMatchObject(items.C.position);
      const c = rectOf(element, 'C');
      expect(overlaps(c, rectOf(element, 'A'))).toBe(false);
      expect(overlaps(c, rectOf(element, 'B'))).toBe(false);
    });

  it('id inconnu → UNKNOWN_ID et rien ne bouge ; readonly →'
    + ' READONLY', async () => {
    const element = mount();
    await ready(element);
    element.moveTo('A', { x: 16, y: 16 });
    const before = element.getSource();
    expect(codeOf(() => element.autoLayout([ 'A', 'Fantome' ])))
      .toBe('UNKNOWN_ID');
    expect(element.getSource()).toEqual(before);
    element.readonly = true;
    expect(codeOf(() => element.autoLayout())).toBe('READONLY');
    expect(element.getSource()).toEqual(before);
  });

  it('déterministe : deux diagrammes au même texte se rangent aux'
    + ' mêmes positions', async () => {
    const first = mount();
    await ready(first, { mermaid: MERMAID });
    first.autoLayout();
    const second = mount();
    await ready(second, { mermaid: MERMAID });
    second.autoLayout();
    expect(second.getSource().extend.items)
      .toEqual(first.getSource().extend.items);
  });

  it('bouton « Réorganiser » : tout le diagramme sans sélection, la'
    + ' sélection seule sinon ; inactif en readonly', async () => {
    const element = mount();
    await ready(element);
    element.moveTo('A', { x: 16, y: 16 });
    element.moveTo('B', { x: 160, y: 16 });
    element.moveTo('C', { x: 16, y: 16 });
    let changes = 0;
    element.addEventListener('urban-class-change', () => changes++);
    // sans sélection : tout est replacé
    reorgButton(element).click();
    expect(changes).toBe(1);
    const all = element.getSource().extend.items;
    // A et C étaient empilées : le rangement les sépare
    expect(all.C.position).not.toEqual(all.A.position);
    // avec sélection : seule la sélection bouge
    element.moveTo('A', { x: 16, y: 16 });
    element.moveTo('B', { x: 160, y: 16 });
    element.moveTo('C', { x: 16, y: 16 });
    element.select([ 'C' ]);
    reorgButton(element).click();
    const items = element.getSource().extend.items;
    expect(items.A.position).toEqual({ x: 16, y: 16 });
    expect(items.B.position).toEqual({ x: 160, y: 16 });
    expect(items.C.position).not.toEqual({ x: 16, y: 16 });
    // readonly : bouton inactif
    element.readonly = true;
    await expect.poll(() => reorgButton(element).disabled)
      .toBe(true);
  });
});
