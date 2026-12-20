/**
 * Style d'une relation porté par l'annexe (ticket 5d462997, demandé
 * pour Ossie-studio) : items.<id de relation>.style { couleur, trait,
 * epaisseur } et légende facultative diagram.legende
 * [{ libelle, style }]. Lus au dessin seulement : le Mermaid n'en
 * sait rien.
 */

import { beforeEach, describe, expect, it } from 'vitest';

import { toSvg } from '../../src/index.ts';

const frames = () => new Promise((resolve) => {
  requestAnimationFrame(() => requestAnimationFrame(resolve));
});

beforeEach(() => {
  document.body.innerHTML = '';
});

async function monter(mermaid, extend = null, { readonly = true } = {}) {
  const element = document.createElement('urban-class');
  element.style.display = 'block';
  element.style.width = '900px';
  element.style.height = '600px';
  document.body.appendChild(element);
  element.readonly = readonly;
  element.setSource({ mermaid, extend });
  element.zoom = 1;
  await expect.poll(() => element.shadowRoot
    .querySelector('[data-item-id]')).not.toBeNull();
  await frames();
  return element;
}

/** Le tracé d'une relation dessinée : la dernière polyligne de son
 * groupe (la flèche ouverte, dessinée avant, en est une aussi). */
const traceOf = (root, id) => [ ...root
  .querySelectorAll(`[data-item-id="${ id }"] polyline`) ].at(-1);

/** Ce que le dessin applique au tracé : couleur, épaisseur,
 * pointillé (null : trait plein). */
const traitOf = (root, id) => {
  const polyline = traceOf(root, id);
  return {
    stroke: polyline.getAttribute('stroke'),
    width: polyline.getAttribute('stroke-width'),
    dash: polyline.getAttribute('stroke-dasharray')
  };
};

const ER = `erDiagram
  CLIENT {
    string id PK
  }
  COMMANDE {
    string id PK
    string client_id FK
  }
  %% @r-fk
  CLIENT ||--o{ COMMANDE : passe
  %% @r-ref
  CLIENT ||--o{ COMMANDE : reference
  %% @r-lien
  CLIENT ||--o{ COMMANDE : lien
`;

const ER_STYLES = {
  version: 1,
  items: {
    'r-ref': { style: { trait: 'tirets' } },
    'r-lien': { style: { couleur: 'accent', trait: 'pointilles' } }
  }
};

const CLASS = `classDiagram
  class Animal
  class Chien
  class Os
  class Patte
  %% @r-herite
  Animal <|-- Chien
  %% @r-ronge
  Chien --> Os : ronge
  %% @r-patte
  Chien *-- Patte
`;

const CLASS_STYLES = {
  version: 1,
  items: {
    'r-herite': { style: { couleur: '#c0392b', epaisseur: 2 } },
    'r-ronge': { style: { couleur: 'accent', trait: 'pointilles' } },
    'r-patte': { style: { trait: 'tirets', epaisseur: 1.5 } }
  }
};

const LEGENDE = [
  { libelle: 'Relation (clé étrangère)' },
  { libelle: 'Référence d’objet', style: { trait: 'tirets' } },
  {
    libelle: 'Lien du diagramme',
    style: { couleur: 'accent', trait: 'pointilles' }
  }
];

describe('style de relation : genre er', () => {
  it('trois relations entre les mêmes boîtes : trois rendus distincts', async () => {
    const element = await monter(ER, ER_STYLES);
    const root = element.shadowRoot;
    const fk = traitOf(root, 'r-fk');
    const ref = traitOf(root, 'r-ref');
    const lien = traitOf(root, 'r-lien');

    // sans style : le trait par défaut du genre (identifiante : plein)
    expect(fk.dash).toBeNull();
    expect(fk.width).toBe('1');
    // tirets : ceux de « .. »
    expect(ref.dash).toBe('5 4');
    expect(ref.stroke).toBe(fk.stroke);
    // pointillés, couleur du thème
    expect(lien.dash).toBe('1 3');
    expect(lien.stroke).toContain('--urban-class-accent');
    expect(new Set([ fk, ref, lien ].map((trait) => JSON.stringify(trait)))
      .size).toBe(3);
  });

  it('sans style, rendu inchangé ; le style l\'emporte sur le trait du genre', async () => {
    const element = await monter(`erDiagram
  %% @r-a
  A ||--o{ B : identifiante
  %% @r-b
  A ||..o{ B : non_identifiante
`, { version: 1, items: { 'r-b': { style: { trait: 'plein' } } } });
    expect(traitOf(element.shadowRoot, 'r-a').dash).toBeNull();
    // « .. » dessiné plein : le style l'emporte
    expect(traitOf(element.shadowRoot, 'r-b').dash).toBeNull();

    const sans = await monter(`erDiagram
  %% @r-b
  A ||..o{ B : non_identifiante
`);
    expect(traitOf(sans.shadowRoot, 'r-b').dash).toBe('5 4');
  });

  it('les pattes de corbeau prennent la couleur et l\'épaisseur du trait', async () => {
    const element = await monter(ER, {
      version: 1,
      items: { 'r-lien': { style: { couleur: '#2255aa', epaisseur: 2 } } }
    });
    const group = element.shadowRoot
      .querySelector('[data-item-id="r-lien"]');
    const marks = [ ...group.querySelectorAll('line, path, circle') ]
      .filter((node) => node.getAttribute('stroke') !== null);
    expect(marks.length).toBeGreaterThan(0);
    for (const mark of marks) {
      expect(mark.getAttribute('stroke')).toBe('#2255aa');
      expect(mark.getAttribute('stroke-width')).toBe('2');
    }
  });
});

describe('style de relation : genre class', () => {
  it('le style s\'applique par-dessus le type de relation, marqueurs conservés', async () => {
    const element = await monter(CLASS, CLASS_STYLES);
    const root = element.shadowRoot;

    // héritage : rouge, épaisseur 2, triangle creux de la même couleur
    expect(traitOf(root, 'r-herite')).toEqual(
      { stroke: '#c0392b', width: '2', dash: null });
    const triangle = root.querySelector('[data-item-id="r-herite"] polygon');
    expect(triangle).not.toBeNull();
    expect(triangle.getAttribute('stroke')).toBe('#c0392b');
    expect(triangle.getAttribute('stroke-width')).toBe('2');

    // association : pointillés couleur du thème, flèche conservée
    const ronge = traitOf(root, 'r-ronge');
    expect(ronge.dash).toBe('1 3');
    expect(ronge.stroke).toContain('--urban-class-accent');
    const [ arrow ] = root
      .querySelectorAll('[data-item-id="r-ronge"] polyline');
    expect(arrow).not.toBe(traceOf(root, 'r-ronge'));
    expect(arrow.getAttribute('stroke')).toBe(ronge.stroke);
    // la flèche n'est pas pointillée
    expect(arrow.getAttribute('stroke-dasharray')).toBeNull();

    // composition : tirets allongés avec l'épaisseur, couleur du
    // texte, losange plein conservé
    const patte = traitOf(root, 'r-patte');
    expect(patte.width).toBe('1.5');
    expect(patte.dash).toBe('7.5 6');
    expect(patte.stroke).toContain('--urban-class-text');
    const diamond = root.querySelector('[data-item-id="r-patte"] polygon');
    expect(diamond).not.toBeNull();
    expect(diamond.getAttribute('fill')).toBe(patte.stroke);
  });

  it('une relation « .. » sans style garde ses tirets', async () => {
    const element = await monter(`classDiagram
  %% @r-d
  A ..> B
`);
    expect(traitOf(element.shadowRoot, 'r-d').dash).toBe('5 4');
  });
});

describe('style de relation : le Mermaid n\'en sait rien', () => {
  it('getSource() : Mermaid identique avec ou sans style, le style vit dans l\'annexe', async () => {
    const avec = await monter(ER, ER_STYLES);
    const sans = await monter(ER);
    expect(avec.getSource().mermaid).toBe(sans.getSource().mermaid);
    expect(avec.getSource().mermaid).not.toContain('tirets');
    expect(avec.getSource().extend.items['r-lien'].style)
      .toEqual({ couleur: 'accent', trait: 'pointilles' });
  });

  it('posé par l\'hôte (update, updateDiagram) : le dessin suit, annuler le retire', async () => {
    const element = await monter(ER, null, { readonly: false });
    const root = element.shadowRoot;
    const avant = element.getSource().mermaid;
    expect(traitOf(root, 'r-ref').dash).toBeNull();

    element.update('r-ref', { extend: { style: { trait: 'tirets' } } });
    await frames();
    expect(traitOf(root, 'r-ref').dash).toBe('5 4');
    expect(element.getSource().mermaid).toBe(avant);

    element.updateDiagram({ extend: { legende: LEGENDE } });
    await frames();
    expect(root.querySelector('.uc-legend')).not.toBeNull();

    element.undo();
    await frames();
    expect(root.querySelector('.uc-legend')).toBeNull();
    element.undo();
    await frames();
    expect(traitOf(root, 'r-ref').dash).toBeNull();
  });
});

describe('style de relation : lecture seule', () => {
  it('le style est respecté en lecture seule comme en édition', async () => {
    const lecture = await monter(CLASS, CLASS_STYLES, { readonly: true });
    const edition = await monter(CLASS, CLASS_STYLES, { readonly: false });
    for (const id of [ 'r-herite', 'r-ronge', 'r-patte' ]) {
      expect(traitOf(lecture.shadowRoot, id))
        .toEqual(traitOf(edition.shadowRoot, id));
    }
    expect(traitOf(lecture.shadowRoot, 'r-herite').stroke).toBe('#c0392b');
  });
});

/** Les pixels du PNG proches de (r, g, b). */
async function pixelsNear(bytes, [ r, g, b ]) {
  const bitmap = await createImageBitmap(
    new Blob([ bytes ], { type: 'image/png' }));
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext('2d');
  context.drawImage(bitmap, 0, 0);
  const data = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
  let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (Math.abs(data[i] - r) < 24 && Math.abs(data[i + 1] - g) < 24
      && Math.abs(data[i + 2] - b) < 24 && data[i + 3] > 200) {
      count += 1;
    }
  }
  return count;
}

describe('style de relation : export', () => {
  it('SVG : le style et la légende sont rendus', async () => {
    const element = await monter(CLASS, {
      ...CLASS_STYLES, diagram: { legende: LEGENDE }
    });
    const { content } = await element.exportDiagram({ format: 'svg' });
    expect(content).toContain('stroke="#c0392b" stroke-width="2"');
    expect(content).toContain('stroke-dasharray="7.5 6"');
    // couleur du thème résolue : pas de var() dans un fichier autonome
    expect(content).not.toContain('var(');
    expect(content).toContain('Lien du diagramme');
    expect(content).toContain('class="uc-legend"');
  });

  it('PNG : le style est rendu', async () => {
    const avec = await monter(CLASS, CLASS_STYLES);
    const sans = await monter(CLASS);
    const red = [ 0xc0, 0x39, 0x2b ];
    const styled = await avec.exportDiagram({ format: 'png' });
    const plain = await sans.exportDiagram({ format: 'png' });
    expect(await pixelsNear(styled.content, red)).toBeGreaterThan(50);
    expect(await pixelsNear(plain.content, red)).toBe(0);
  });

  it('toSvg(mermaid, extend) : le style est rendu sans élément', () => {
    const svg = toSvg(CLASS, CLASS_STYLES);
    expect(svg).toContain('stroke="#c0392b"');
  });
});

describe('style de relation : thème', () => {
  it('les jetons suivent les variables --urban-class-* (thème sombre)', async () => {
    const element = await monter(ER, ER_STYLES);
    element.style.setProperty('--urban-class-accent', 'rgb(200, 30, 40)');
    element.style.setProperty('--urban-class-text', 'rgb(230, 230, 230)');
    await frames();
    const root = element.shadowRoot;
    expect(getComputedStyle(traceOf(root, 'r-lien')).stroke)
      .toBe('rgb(200, 30, 40)');
    expect(getComputedStyle(traceOf(root, 'r-fk')).stroke)
      .toBe('rgb(230, 230, 230)');

    const current = await element.exportDiagram(
      { format: 'svg', options: { theme: 'current' } });
    expect(current.content).toContain('stroke="rgb(200, 30, 40)"');
    const light = await element.exportDiagram(
      { format: 'svg', options: { theme: 'light' } });
    expect(light.content).not.toContain('rgb(200, 30, 40)');
  });

  it('« --urban-class-accent » et « var(--urban-class-accent) » valent le jeton accent', async () => {
    const element = await monter(`erDiagram
  %% @r-a
  A ||--o{ B : un
  %% @r-b
  A ||--o{ B : deux
`, { version: 1, items: {
      'r-a': { style: { couleur: '--urban-class-accent' } },
      'r-b': { style: { couleur: 'var(--urban-class-accent)' } }
    } });
    const root = element.shadowRoot;
    expect(traitOf(root, 'r-a').stroke).toContain('--urban-class-accent');
    expect(traitOf(root, 'r-b').stroke).toBe(traitOf(root, 'r-a').stroke);
  });
});

describe('style de relation : valeurs invalides ignorées', () => {
  it('une valeur inconnue laisse le trait par défaut', async () => {
    const element = await monter(`erDiagram
  %% @r-ok
  A ||--o{ B : ok
  %% @r-1
  A ||--o{ B : un
  %% @r-2
  A ||--o{ B : deux
  %% @r-3
  A ||--o{ B : trois
`, { version: 1, items: {
      'r-1': { style: { couleur: 'pas-une-couleur', trait: 'zigzag',
        epaisseur: 99 } },
      'r-2': { style: { couleur: 'red" onload="alert(1)', epaisseur: -1 } },
      'r-3': { style: { couleur: 'toString', trait: 3,
        epaisseur: '2' } }
    } });
    const root = element.shadowRoot;
    const reference = traitOf(root, 'r-ok');
    for (const id of [ 'r-1', 'r-2', 'r-3' ]) {
      expect(traitOf(root, id)).toEqual(reference);
    }
    expect(root.innerHTML).not.toContain('onload');
  });

  it('une valeur var() étrangère au thème est refusée (le fichier exporté ne la résoudrait pas)', async () => {
    const element = await monter(`erDiagram
  %% @r-ok
  A ||--o{ B : ok
  %% @r-v
  A ||--o{ B : v
`, { version: 1, items: {
      'r-v': { style: { couleur: 'var(--ma-couleur)', trait: 'tirets' } }
    } });
    const root = element.shadowRoot;
    expect(traitOf(root, 'r-v').stroke).toBe(traitOf(root, 'r-ok').stroke);
    // le reste du style reste lu
    expect(traitOf(root, 'r-v').dash).toBe('5 4');
  });

  it('les autres valeurs CSS de couleur sont admises', async () => {
    const element = await monter(`erDiagram
  %% @r-a
  A ||--o{ B : a
  %% @r-b
  A ||--o{ B : b
  %% @r-c
  A ||--o{ B : c
`, { version: 1, items: {
      'r-a': { style: { couleur: 'rebeccapurple' } },
      'r-b': { style: { couleur: 'hsl(120 60% 40%)' } },
      'r-c': { style: { couleur: '#abc' } }
    } });
    const root = element.shadowRoot;
    expect(traitOf(root, 'r-a').stroke).toBe('rebeccapurple');
    expect(traitOf(root, 'r-b').stroke).toBe('hsl(120 60% 40%)');
    expect(traitOf(root, 'r-c').stroke).toBe('#abc');
  });
});

describe('légende', () => {
  /** Cadre (x, y, largeur, hauteur) d'un rect. */
  const frameOf = (rect) => [ 'x', 'y', 'width', 'height' ]
    .map((name) => Number(rect.getAttribute(name)));

  it('une ligne par entrée, échantillon du trait et libellé, sous le contenu', async () => {
    const element = await monter(ER, {
      ...ER_STYLES, diagram: { legende: LEGENDE }
    });
    const root = element.shadowRoot;
    const legend = root.querySelector('.uc-legend');
    expect(legend).not.toBeNull();
    expect([ ...legend.querySelectorAll('text') ]
      .map((text) => text.textContent))
      .toEqual(LEGENDE.map((entry) => entry.libelle));

    const samples = [ ...legend.querySelectorAll('line') ];
    expect(samples.map((line) => line.getAttribute('stroke-dasharray')))
      .toEqual([ null, '5 4', '1 3' ]);
    expect(samples[2].getAttribute('stroke'))
      .toContain('--urban-class-accent');

    // sous toutes les boîtes, et dans le dessin
    const [ , top, , height ] = frameOf(legend.querySelector('rect'));
    for (const box of root.querySelectorAll('[data-item-id] > rect')) {
      const [ , y, , h ] = frameOf(box);
      expect(top).toBeGreaterThan(y + h);
    }
    const viewBox = root.querySelector('svg').getAttribute('viewBox')
      .split(/\s+/).map(Number);
    expect(top + height).toBeLessThanOrEqual(viewBox[1] + viewBox[3]);

    // rien de sélectionnable
    expect(legend.closest('[data-item-id]')).toBeNull();
    expect(legend.querySelector('[data-item-id]')).toBeNull();
  });

  it('facultative : sans légende, ou sans libellé, rien n\'est dessiné', async () => {
    const sans = await monter(ER, ER_STYLES);
    expect(sans.shadowRoot.querySelector('.uc-legend')).toBeNull();

    const vide = await monter(ER, { version: 1, items: {}, diagram: {
      legende: [ { style: { trait: 'tirets' } }, { libelle: '  ' }, 'texte' ]
    } });
    expect(vide.shadowRoot.querySelector('.uc-legend')).toBeNull();
  });
});
