/**
 * Ticket « Le dessin affiche les génériques Mermaid `~T~` tels quels
 * au lieu de `<T>` » (0296c310) : le dessin et l'export PlantUML
 * montrent les chevrons, le texte stocké garde les tildes.
 */

import { beforeEach, describe, expect, it } from 'vitest';

import '../../src/index.ts';
import { genericsToAngles } from '../../src/model/generics.ts';

const TEXTE = `classDiagram
  class Repository~T~ {
    +List~T~ items
    +find(id) T
  }
`;

async function monter(mermaid) {
  const element = document.createElement('urban-class');
  element.style.display = 'block';
  element.style.width = '800px';
  element.style.height = '500px';
  document.body.appendChild(element);
  element.readonly = true;
  element.setSource({ mermaid, extend: null });
  await expect.poll(() => element.shadowRoot
    .querySelector('[data-item-id]')).not.toBeNull();
  return element;
}

/** Les textes dessinés d'une boîte (titre puis membres). */
const textes = (element, id) => [ ...element.shadowRoot
  .querySelectorAll(`[data-item-id="${ id }"] text, [data-item-id^="${
    id }#"] text`) ].map((node) => node.textContent);

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('genericsToAngles', () => {
  it.each([
    [ 'List~T~', 'List<T>' ],
    [ 'List~List~int~~', 'List<List<int>>' ],
    [ 'Map~K, List~V~~', 'Map<K, List<V>>' ],
    [ 'Map~K,V~', 'Map<K,V>' ],
    [ 'Pair~A, B~ paire, List~C~ liste', 'Pair<A, B> paire, List<C> liste' ],
    [ 'List~int~[]', 'List<int>[]' ],
    [ 'List~?~', 'List<?>' ],
    [ 'Liste~Élément~', 'Liste<Élément>' ]
  ])('%s → %s', (text, expected) => {
    expect(genericsToAngles(text)).toBe(expected);
  });

  it.each([
    'String', 'id', '', 'x ~ y', '~T', 'List~T', 'A~B~C~D', 'T~'
  ])('%j sans générique équilibré : rendu tel quel', (text) => {
    expect(genericsToAngles(text)).toBe(text);
  });
});

describe('dessin des génériques (0296c310)', () => {
  it('reproduction du ticket : Repository<T>, List<T>, rien de'
    + ' changé dans le texte', async () => {
    const element = await monter(TEXTE);
    const dessines = textes(element, 'Repository');
    expect(dessines).toContain('Repository<T>');
    expect(dessines).toContain('+items : List<T>');
    expect(dessines).toContain('+find(id) : T');
    expect(dessines.some((text) => text.includes('~'))).toBe(false);
    expect(element.getSource().mermaid).toBe(TEXTE);
  });

  it('imbriqués et multiples, dans les types et les paramètres',
    async () => {
      const element = await monter(`classDiagram
  class Cache~K, V~ {
    -Map~K, List~V~~ entrees
    +put(K cle, List~V~ valeurs) Map~K, V~
  }
`);
      const dessines = textes(element, 'Cache');
      expect(dessines).toEqual(expect.arrayContaining([
        'Cache<K, V>',
        '-entrees : Map<K, List<V>>',
        '+put(K cle, List<V> valeurs) : Map<K, V>'
      ]));
    });

  it('la boîte s\'élargit au texte dessiné', async () => {
    const element = await monter(`classDiagram
  class Depot~UnTypeAuNomTresLongPourElargirLaBoite~
`);
    const rect = element.shadowRoot
      .querySelector('[data-item-id="Depot"] rect');
    const titre = element.shadowRoot
      .querySelector('[data-item-id="Depot"] text');
    expect(titre.textContent)
      .toBe('Depot<UnTypeAuNomTresLongPourElargirLaBoite>');
    expect(Number(rect.getAttribute('width')))
      .toBeGreaterThan(titre.getComputedTextLength());
  });

  it('sans tilde : dessin inchangé', async () => {
    const element = await monter(`classDiagram
  class Client {
    +String nom
    +payer(int montant) bool
  }
`);
    expect(textes(element, 'Client')).toEqual(expect.arrayContaining([
      'Client', '+nom : String', '+payer(int montant) : bool'
    ]));
  });

  it('export PlantUML : génériques imbriqués à chevrons', async () => {
    const element = await monter(`classDiagram
  class Cache~K, V~ {
    -Map~K, List~V~~ entrees
  }
`);
    const plantuml = element.exportPlantUml();
    expect(plantuml).toContain('class Cache<K, V>');
    expect(plantuml).toContain('-entrees : Map<K, List<V>>');
  });
});
