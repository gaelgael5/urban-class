/**
 * Ticket « Sélection, propriétés et références » (suite) : lasso,
 * Maj+clic additif, petite fenêtre de propriétés intégrée (masquée
 * par preventDefault sur urban-class-select), délégué textEditor et
 * pictogramme de lien des éléments portant une reference d'annexe.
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

const ER = `erDiagram
  CLIENT ||--o{ COMMANDE : passe
  CLIENT {
    string nom PK
  }
`;

function mount() {
  const element = document.createElement('urban-class');
  element.style.width = '600px';
  element.style.height = '400px';
  document.body.appendChild(element);
  return element;
}

const scrollerOf = (element) =>
  element.shadowRoot.querySelector('.urban-class-scroll');

const ready = async (element, source, first = 'data-item-id="C') => {
  element.setSource(source);
  // l'attribut avec sa valeur : le CSS du composant cite déjà
  // [data-item-id] dans ses sélecteurs
  await expect.poll(() => element.shadowRoot.innerHTML)
    .toContain(first);
};

const clickOn = (element, id, init = {}) => {
  element.shadowRoot.querySelector(`[data-item-id="${ id }"]`)
    .dispatchEvent(new MouseEvent('click', { bubbles: true, ...init }));
};

const propsOf = (element) =>
  element.shadowRoot.querySelector('.urban-class-props');

/** Le champ (input/select/textarea) de la fenêtre dont le libellé
 * est `label`. */
const fieldOf = (element, label) => {
  const fields = [ ...element.shadowRoot
    .querySelectorAll('.urban-class-props .uc-field') ];
  const field = fields.find(
    (candidate) => candidate.querySelector('span')?.textContent === label);
  return field?.querySelector('input, select, textarea') ?? null;
};

/** Pose une valeur dans un champ React (setter natif + input). */
const setInput = (input, value) => {
  const proto = input instanceof HTMLTextAreaElement
    ? HTMLTextAreaElement.prototype
    : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
};

const setSelect = (select, value) => {
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')
    .set.call(select, value);
  select.dispatchEvent(new Event('change', { bubbles: true }));
};

const pointer = (type, target, init = {}) => {
  target.dispatchEvent(new PointerEvent(type, {
    bubbles: true, pointerId: 9, ...init
  }));
};

/** Tire un lasso du point `from` au point `to` (coordonnées contenu,
 * zoom 1), depuis le fond du dessin. */
const lassoDrag = (element, from, to, init = {}, { release = true } = {}) => {
  const scroller = scrollerOf(element);
  const rect = element.shadowRoot
    .querySelector('.urban-class-content').getBoundingClientRect();
  const fond = element.shadowRoot.querySelector('.urban-class-diagram');
  pointer('pointerdown', fond, {
    clientX: rect.left + from.x, clientY: rect.top + from.y, ...init
  });
  pointer('pointermove', scroller, {
    clientX: rect.left + to.x, clientY: rect.top + to.y, ...init
  });
  if (release) {
    pointer('pointerup', scroller, {
      clientX: rect.left + to.x, clientY: rect.top + to.y, ...init
    });
  }
};

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('lasso', () => {
  const placed = async (element) => {
    await ready(element, { mermaid: MERMAID });
    // coordonnées écran = coordonnées diagramme (le zoom par défaut
    // est fit-all)
    element.zoom = 1;
    element.moveTo('Client', { x: 20, y: 20 });
    element.moveTo('Commande', { x: 240, y: 20 });
  };

  it('sélectionne les éléments entièrement couverts (relation'
    + ' comprise), un seul urban-class-select, et le clic suiveur est'
    + ' consommé', async () => {
    const element = mount();
    await placed(element);
    const relation = element.getModel().relations[0].id;
    const emitted = [];
    element.addEventListener('urban-class-select', (event) => {
      event.preventDefault();
      emitted.push(event.detail.items.map((item) => item.id));
    });
    lassoDrag(element, { x: 5, y: 5 }, { x: 560, y: 380 });
    expect(emitted).toHaveLength(1);
    expect([ ...emitted[0] ].sort())
      .toEqual([ 'Client', 'Commande', relation ].sort());
    // membres jamais pris un à un : la boîte l'emporte
    expect(emitted[0]).not.toContain('Client#0');
    expect(element.shadowRoot.querySelector('.urban-class-lasso'))
      .toBeNull();
    // le clic qui suit le relâchement ne désélectionne pas
    element.shadowRoot.querySelector('.urban-class-diagram')
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(emitted).toHaveLength(1);
    // le clic suivant, lui, vide la sélection
    element.shadowRoot.querySelector('.urban-class-diagram')
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(emitted[emitted.length - 1]).toEqual([]);
  });

  it('le rectangle est affiché pendant le geste et un élément'
    + ' partiellement couvert reste dehors', async () => {
    const element = mount();
    await placed(element);
    lassoDrag(element, { x: 5, y: 5 }, { x: 200, y: 380 },
      {}, { release: false });
    await expect.poll(() =>
      element.shadowRoot.querySelector('.urban-class-lasso'))
      .not.toBeNull();
    const scroller = scrollerOf(element);
    const rect = scroller.getBoundingClientRect();
    pointer('pointerup', scroller, {
      clientX: rect.left + 200, clientY: rect.top + 380
    });
    // Commande (x 240+) et la relation dépassent : Client seul
    expect(element.getSelection().map((item) => item.id))
      .toEqual([ 'Client' ]);
  });

  it('Maj : le lasso ajoute à la sélection existante', async () => {
    const element = mount();
    await placed(element);
    element.select([ 'Commande' ]);
    lassoDrag(element, { x: 5, y: 5 }, { x: 200, y: 380 },
      { shiftKey: true });
    expect(element.getSelection().map((item) => item.id).sort())
      .toEqual([ 'Client', 'Commande' ]);
  });

  it("Échap annule le lasso en cours sans toucher la sélection",
    async () => {
      const element = mount();
      await placed(element);
      element.select([ 'Commande' ]);
      let emitted = 0;
      element.addEventListener('urban-class-select', () => emitted++);
      lassoDrag(element, { x: 5, y: 5 }, { x: 560, y: 380 },
        {}, { release: false });
      scrollerOf(element).dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Escape', bubbles: true
      }));
      const scroller = scrollerOf(element);
      const rect = scroller.getBoundingClientRect();
      pointer('pointerup', scroller, {
        clientX: rect.left + 560, clientY: rect.top + 380
      });
      expect(emitted).toBe(0);
      expect(element.getSelection().map((item) => item.id))
        .toEqual([ 'Commande' ]);
      expect(element.shadowRoot.querySelector('.urban-class-lasso'))
        .toBeNull();
    });

  it('readonly : la sélection au lasso reste libre', async () => {
    const element = mount();
    await placed(element);
    element.readonly = true;
    lassoDrag(element, { x: 5, y: 5 }, { x: 200, y: 380 });
    expect(element.getSelection().map((item) => item.id))
      .toEqual([ 'Client' ]);
  });
});

describe('Maj+clic', () => {
  it('ajoute et retire comme Ctrl', async () => {
    const element = mount();
    await ready(element, { mermaid: MERMAID });
    clickOn(element, 'Client');
    clickOn(element, 'Commande', { shiftKey: true });
    expect(element.getSelection().map((item) => item.id))
      .toEqual([ 'Client', 'Commande' ]);
    clickOn(element, 'Client', { shiftKey: true });
    expect(element.getSelection().map((item) => item.id))
      .toEqual([ 'Commande' ]);
  });
});

describe('fenêtre de propriétés intégrée', () => {
  it("s'ouvre au clic sur une boîte : nom, libellé, description",
    async () => {
      const element = mount();
      await ready(element, { mermaid: MERMAID });
      clickOn(element, 'Client');
      await expect.poll(() => propsOf(element)).not.toBeNull();
      expect(propsOf(element).querySelector('header').textContent)
        .toContain('Client');
      expect(fieldOf(element, 'Nom').value).toBe('Client');
      expect(fieldOf(element, 'Libellé')).not.toBeNull();
      await expect.poll(() => element.shadowRoot
        .querySelector('.uc-description-area')).not.toBeNull();
    });

  it('preventDefault sur urban-class-select la masque', async () => {
    const element = mount();
    await ready(element, { mermaid: MERMAID });
    element.addEventListener('urban-class-select',
      (event) => event.preventDefault());
    clickOn(element, 'Client');
    expect(element.getSelection().map((item) => item.id))
      .toEqual([ 'Client' ]);
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(propsOf(element)).toBeNull();
  });

  it("le libellé s'applique à la frappe", async () => {
    const element = mount();
    await ready(element, { mermaid: MERMAID });
    clickOn(element, 'Client');
    await expect.poll(() => fieldOf(element, 'Libellé')).not.toBeNull();
    setInput(fieldOf(element, 'Libellé'), 'Le client');
    expect(element.getSource().mermaid)
      .toContain('class Client["Le client"]');
  });

  it('renommer par le champ Nom (Entrée) : la fenêtre suit',
    async () => {
      const element = mount();
      await ready(element, { mermaid: MERMAID });
      clickOn(element, 'Client');
      await expect.poll(() => fieldOf(element, 'Nom')).not.toBeNull();
      const name = fieldOf(element, 'Nom');
      setInput(name, 'Acheteur');
      name.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Enter', bubbles: true
      }));
      expect(element.getSource().mermaid).toContain('class Acheteur');
      await expect.poll(() =>
        propsOf(element)?.querySelector('header')?.textContent)
        .toContain('Acheteur');
      expect(element.getSelection().map((item) => item.id))
        .toEqual([ 'Acheteur' ]);
    });

  it('nom déjà pris : urban-class-error DUPLICATE_ID, document'
    + ' intact', async () => {
    const element = mount();
    await ready(element, { mermaid: MERMAID });
    const errors = [];
    element.addEventListener('urban-class-error',
      (event) => errors.push(event.detail));
    clickOn(element, 'Client');
    await expect.poll(() => fieldOf(element, 'Nom')).not.toBeNull();
    const name = fieldOf(element, 'Nom');
    setInput(name, 'Commande');
    name.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Enter', bubbles: true
    }));
    expect(errors.some((detail) => detail.code === 'DUPLICATE_ID'))
      .toBe(true);
    expect(element.getSource().mermaid).toBe(MERMAID);
  });

  it('relation class : type et cardinalités réécrivent la flèche',
    async () => {
      const element = mount();
      await ready(element, { mermaid: MERMAID });
      const relation = element.getModel().relations[0].id;
      clickOn(element, relation);
      await expect.poll(() => fieldOf(element, 'Type')).not.toBeNull();
      setSelect(fieldOf(element, 'Type'), 'inheritance');
      expect(element.getSource().mermaid)
        .toContain('Client --|> Commande : passe');
      setInput(fieldOf(element, 'Cardinalité (Client)'), '1');
      setInput(fieldOf(element, 'Cardinalité (Commande)'), '0..*');
      expect(element.getSource().mermaid)
        .toContain('Client "1" --|> "0..*" Commande : passe');
    });

  it('relation er : cardinalités et relation identifiante',
    async () => {
      const element = mount();
      await ready(element, { mermaid: ER });
      const relation = element.getModel().relations[0].id;
      clickOn(element, relation);
      await expect.poll(() =>
        fieldOf(element, 'Cardinalité (CLIENT)')).not.toBeNull();
      setSelect(fieldOf(element, 'Cardinalité (CLIENT)'), 'zero-or-one');
      expect(element.getSource().mermaid)
        .toContain('CLIENT |o--o{ COMMANDE : passe');
      const identifying = fieldOf(element,
        'Relation identifiante (trait plein)');
      identifying.click();
      expect(element.getSource().mermaid)
        .toContain('CLIENT |o..o{ COMMANDE : passe');
    });

  it('membre class : visibilité, nom, type, classificateur,'
    + ' paramètres', async () => {
    const element = mount();
    await ready(element, {
      mermaid: 'classDiagram\n  class Client {\n    +String nom\n'
        + '    +run(int n) bool\n  }\n'
    });
    clickOn(element, 'Client#0');
    await expect.poll(() => fieldOf(element, 'Visibilité')).not.toBeNull();
    setSelect(fieldOf(element, 'Visibilité'), '-');
    expect(element.getSource().mermaid).toContain('-String nom');
    setInput(fieldOf(element, 'Type'), 'Texte');
    expect(element.getSource().mermaid).toContain('-Texte nom');
    const name = fieldOf(element, 'Nom');
    setInput(name, 'prenom');
    name.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Enter', bubbles: true
    }));
    expect(element.getSource().mermaid).toContain('-Texte prenom');
    setSelect(fieldOf(element, 'Classificateur'), 'static');
    expect(element.getSource().mermaid).toContain('-Texte prenom$');

    clickOn(element, 'Client#1');
    await expect.poll(() => fieldOf(element, 'Paramètres')).not.toBeNull();
    setInput(fieldOf(element, 'Paramètres'), 'int n, bool strict');
    expect(element.getSource().mermaid)
      .toContain('+run(int n, bool strict) bool');
  });

  it('attribut er : type, nom, clés, commentaire', async () => {
    const element = mount();
    await ready(element, { mermaid: ER });
    clickOn(element, 'CLIENT#0');
    await expect.poll(() => fieldOf(element, 'Type')).not.toBeNull();
    setInput(fieldOf(element, 'Type'), 'uuid');
    expect(element.getSource().mermaid).toContain('uuid nom PK');
    const fk = [ ...element.shadowRoot
      .querySelectorAll('.urban-class-props .uc-keys label') ]
      .find((label) => label.textContent.trim() === 'FK')
      .querySelector('input');
    fk.click();
    expect(element.getSource().mermaid).toContain('uuid nom PK, FK');
    setInput(fieldOf(element, 'Commentaire'), 'identité');
    expect(element.getSource().mermaid)
      .toContain('uuid nom PK, FK "identité"');
  });

  it('note : le texte', async () => {
    const element = mount();
    await ready(element, {
      mermaid: MERMAID + '  note for Client "attention"\n'
    });
    const note = element.getModel().notes[0].id;
    clickOn(element, note);
    await expect.poll(() => fieldOf(element, 'Texte')).not.toBeNull();
    setInput(fieldOf(element, 'Texte'), 'corrigée');
    expect(element.getSource().mermaid)
      .toContain('note for Client "corrigée"');
  });

  it('description : la zone par défaut écrit extend.description'
    + ' (vide → effacée)', async () => {
    const element = mount();
    await ready(element, { mermaid: MERMAID });
    clickOn(element, 'Client');
    await expect.poll(() => element.shadowRoot
      .querySelector('.uc-description-area')).not.toBeNull();
    const area = element.shadowRoot
      .querySelector('.uc-description-area');
    setInput(area, 'La **racine** du modèle');
    expect(element.getSource().extend.items.Client.description)
      .toBe('La **racine** du modèle');
    setInput(area, '  ');
    expect(element.getSource().extend.items?.Client?.description)
      .toBeUndefined();
  });

  it('délégué textEditor : monté avec value et item, onChange écrit,'
    + ' dispose à la fermeture', async () => {
    const element = mount();
    await ready(element, { mermaid: MERMAID });
    element.update('Client', { extend: { description: 'déjà là' } });
    const calls = [];
    let disposed = 0;
    element.textEditor = (container, options) => {
      calls.push(options);
      const mark = document.createElement('div');
      mark.className = 'mon-editeur';
      container.appendChild(mark);
      return () => disposed++;
    };
    clickOn(element, 'Client');
    await expect.poll(() => element.shadowRoot
      .querySelector('.mon-editeur')).not.toBeNull();
    expect(element.shadowRoot.querySelector('.uc-description-area'))
      .toBeNull();
    expect(calls).toHaveLength(1);
    expect(calls[0].value).toBe('déjà là');
    expect(calls[0].item.id).toBe('Client');
    calls[0].onChange('**gras**');
    expect(element.getSource().extend.items.Client.description)
      .toBe('**gras**');
    propsOf(element).querySelector('.uc-close')
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await expect.poll(() => propsOf(element)).toBeNull();
    expect(disposed).toBe(1);
    // fermer ne touche pas la sélection
    expect(element.getSelection().map((item) => item.id))
      .toEqual([ 'Client' ]);
  });

  it('fermée en multi-sélection et au clic dans le vide', async () => {
    const element = mount();
    await ready(element, { mermaid: MERMAID });
    clickOn(element, 'Client');
    await expect.poll(() => propsOf(element)).not.toBeNull();
    clickOn(element, 'Commande', { ctrlKey: true });
    await expect.poll(() => propsOf(element)).toBeNull();
    clickOn(element, 'Client');
    await expect.poll(() => propsOf(element)).not.toBeNull();
    element.shadowRoot.querySelector('.urban-class-diagram')
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await expect.poll(() => propsOf(element)).toBeNull();
    expect(element.getSelection()).toEqual([]);
  });

  it('readonly : champs figés et description statique', async () => {
    const element = mount();
    await ready(element, { mermaid: MERMAID });
    element.update('Client', { extend: { description: 'figée' } });
    element.readonly = true;
    clickOn(element, 'Client');
    await expect.poll(() => propsOf(element)).not.toBeNull();
    expect(propsOf(element).textContent).toContain('Lecture seule.');
    expect(fieldOf(element, 'Nom').readOnly).toBe(true);
    expect(element.shadowRoot.querySelector('.uc-description-area'))
      .toBeNull();
    expect(element.shadowRoot
      .querySelector('.uc-description-static').textContent)
      .toBe('figée');
    const before = element.getSource().mermaid;
    setInput(fieldOf(element, 'Libellé'), 'interdit');
    expect(element.getSource().mermaid).toBe(before);
  });
});

describe('search et select par identifiant (contrat : search, select)',
  () => {
    it('search retrouve boîtes, membres, relations et notes par id ou'
      + ' libellé, sans toucher au document', async () => {
      const element = mount();
      await ready(element, {
        mermaid: MERMAID + '  note for Client "à vérifier"\n'
      });
      const before = element.getSource().mermaid;

      // l'identifiant du membre (Client#0) contient aussi « Client »
      expect(element.search('client')).toEqual([
        { id: 'Client', label: 'Client' },
        { id: 'Client#0', label: 'nom' }
      ]);
      // membre par son nom
      expect(element.search('nom'))
        .toEqual([ { id: 'Client#0', label: 'nom' } ]);
      // relation par son libellé
      const relation = element.getModel().relations[0].id;
      expect(element.search('passe'))
        .toEqual([ { id: relation, label: 'passe' } ]);
      // note par son texte, accents ignorés
      const note = element.getModel().notes[0].id;
      expect(element.search('verifier'))
        .toEqual([ { id: note, label: 'à vérifier' } ]);
      // libellé d'alias
      element.update('Commande', { label: 'Bon de commande' });
      expect(element.search('bon de'))
        .toEqual([ { id: 'Commande', label: 'Bon de commande' } ]);
      // vide ou introuvable
      expect(element.search('')).toEqual([]);
      expect(element.search('   ')).toEqual([]);
      expect(element.search('zzz')).toEqual([]);
      expect(element.getSource().mermaid)
        .toContain('class Commande["Bon de commande"]');
      expect(before).toBe(MERMAID + '  note for Client "à vérifier"\n');
      // search ne touche pas la sélection
      expect(element.getSelection()).toEqual([]);
    });

    it('relation sans libellé : « from → to »', async () => {
      const element = mount();
      await ready(element, {
        mermaid: 'classDiagram\n  class A\n  class B\n  A --> B\n',
        }, 'data-item-id="A"');
      const relation = element.getModel().relations[0].id;
      expect(element.search('A →'))
        .toEqual([ { id: relation, label: 'A → B' } ]);
    });

    it("select('id') (identifiant seul) surligne sans émettre ;"
      + ' inconnu → UNKNOWN_ID', async () => {
      const element = mount();
      await ready(element, { mermaid: MERMAID });
      let emitted = 0;
      element.addEventListener('urban-class-select', () => emitted++);
      element.select('Commande');
      expect(element.getSelection().map((item) => item.id))
        .toEqual([ 'Commande' ]);
      expect(emitted).toBe(0);
      await expect.poll(() => element.shadowRoot.innerHTML)
        .toContain('data-selected');
      try {
        element.select('Inconnue');
        expect.unreachable('select aurait dû refuser');
      } catch (error) {
        expect(error.code).toBe('UNKNOWN_ID');
      }
    });
  });

describe('pictogramme de lien (reference)', () => {
  it('boîte, membre et relation portant reference affichent la'
    + ' pastille, info-bulle nom (type)', async () => {
    const element = mount();
    await ready(element, { mermaid: MERMAID });
    const relation = element.getModel().relations[0].id;
    element.update('Client', { extend: { reference: {
      cle: 'c-1', type: 'entite', nom: 'Le client'
    } } });
    element.update('Client#0', { extend: { reference: { cle: 'c-2' } } });
    element.update(relation, { extend: { reference: { cle: 'c-3' } } });
    await expect.poll(() => element.shadowRoot
      .querySelectorAll('.uc-reference').length).toBe(3);
    const onBox = element.shadowRoot
      .querySelector('[data-reference-for="Client"]');
    expect(onBox).not.toBeNull();
    expect(onBox.querySelector('title').textContent)
      .toBe('Le client (entite)');
    expect(element.shadowRoot
      .querySelector('[data-reference-for="Client#0"]')).not.toBeNull();
    expect(element.shadowRoot.querySelector(
      `[data-reference-for="${ relation }"]`)).not.toBeNull();
  });

  it('genre er : entité et attribut ; sans reference, pas de'
    + ' pastille', async () => {
    const element = mount();
    await ready(element, { mermaid: ER });
    expect(element.shadowRoot.querySelectorAll('.uc-reference').length)
      .toBe(0);
    element.update('CLIENT', { extend: { reference: { cle: 'e-1' } } });
    element.update('CLIENT#0', { extend: { reference: { cle: 'e-2' } } });
    await expect.poll(() => element.shadowRoot
      .querySelectorAll('.uc-reference').length).toBe(2);
    // l'export autonome le porte aussi (information du diagramme)
    const exported = await element.exportDiagram({ format: 'svg' });
    expect(exported.content).toContain('uc-reference');
  });
});
