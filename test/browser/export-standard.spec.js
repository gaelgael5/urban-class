/**
 * Standard d'export urban-* (contrat : import_export.standard) :
 * capacités statiques annoncées avant tout chargement, exportDiagram
 * pour les quatre formats, indépendance de l'affichage (élément
 * jamais attaché, display:none, hors écran), erreurs à codes stables
 * (valeur inconnue refusée, jamais remplacée), déterminisme (deux
 * appels, mêmes octets), aucun effet de bord sur le document.
 */

import { beforeEach, describe, expect, it } from 'vitest';

import {
  exportCapabilities, exportDocument, toPlantUml, toSvg
} from '../../src/index.ts';

const CLASS_TEXT = `classDiagram
  class Client {
    +String nom
    +commander() Commande
  }
  class Commande
  %% @r-1
  Client "1" --> "0..*" Commande : passe
  note for Client "Paye ses commandes"
`;

const ER_TEXT = `erDiagram
  CLIENT ||--o{ COMMANDE : passe
`;

/** Élément jamais attaché à la page. */
function detached(text) {
  const element = document.createElement('urban-class');
  if (text !== undefined) {
    element.setSource({ mermaid: text });
  }
  return element;
}

function mounted(text) {
  const element = detached(text);
  element.style.width = '600px';
  element.style.height = '400px';
  document.body.appendChild(element);
  return element;
}

/** La promesse rejette avec une ExportError portant ce code. */
async function rejectsWith(promise, code) {
  const error = await promise.then(() => null, (raised) => raised);
  expect(error, 'la promesse devait être rejetée').not.toBeNull();
  expect(error.name).toBe('ExportError');
  expect(error.code).toBe(code);
  return error;
}

/** Dimensions du PNG, lues dans son en-tête IHDR. */
function pngSize(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset,
    bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

/** Le pixel (x, y) du PNG : [r, g, b, a]. */
async function pixelAt(bytes, x, y) {
  const bitmap = await createImageBitmap(
    new Blob([ bytes ], { type: 'image/png' }));
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext('2d');
  context.drawImage(bitmap, 0, 0);
  return [ ...context.getImageData(x, y, 1, 1).data ];
}

const svgWidth = (svg) => Number(svg.match(/width="([\d.]+)"/)[1]);

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('getExportCapabilities', () => {
  it('répond avant tout chargement, sur un élément jamais attaché', async () => {
    const capabilities = await detached().getExportCapabilities();
    expect(capabilities.standard).toBe('1');
    expect(capabilities.component.name).toBe('urban-class');
    expect(capabilities.component.version).toMatch(/^\d+\.\d+\.\d+/);
    expect(capabilities.formats.map((format) => format.id))
      .toEqual([ 'svg', 'png', 'mermaid', 'plantuml' ]);
  });

  it('rend une copie : l’hôte peut la modifier sans effet', async () => {
    const element = detached();
    const first = await element.getExportCapabilities();
    first.formats.length = 0;
    const second = await element.getExportCapabilities();
    expect(second.formats.length).toBe(4);
    expect(second).toEqual(exportCapabilities(second.component.version));
  });
});

describe('exportDiagram : mermaid et plantuml', () => {
  it('mermaid : même contenu que exportMermaid, withIds false par'
    + ' défaut, counts par catégorie', async () => {
    const element = detached(CLASS_TEXT);
    const result = await element.exportDiagram({ format: 'mermaid' });
    expect(result.format).toBe('mermaid');
    expect(result.genre).toBe('classDiagram');
    expect(result.version).toBe('11');
    expect(result.mediaType).toBe('text/plain');
    expect(result.filename).toBe('class.mmd');
    expect(result.content).toBe(element.exportMermaid({ withIds: false }));
    expect(result.content).not.toContain('%% @');
    expect(result.counts.exported)
      .toEqual({ box: 2, member: 2, relation: 1, note: 1 });
    expect(result.counts.skipped).toEqual({});

    const withIds = await element.exportDiagram(
      { format: 'mermaid', options: { withIds: true } });
    expect(withIds.content).toBe(element.exportMermaid());
    expect(withIds.content).toContain('%% @r-1');
  });

  it('mermaid : le genre effectif est celui du document ; un genre'
    + ' différent est refusé', async () => {
    const element = detached(ER_TEXT);
    const result = await element.exportDiagram({ format: 'mermaid' });
    expect(result.genre).toBe('erDiagram');
    expect(result.filename).toBe('er.mmd');
    const error = await rejectsWith(
      element.exportDiagram({ format: 'mermaid', genre: 'classDiagram' }),
      'EXPORT_GENRE_UNKNOWN');
    expect(error.detail.accepted).toEqual([ 'erDiagram' ]);
  });

  it('plantuml : même contenu que exportPlantUml quand withIds: true ;'
    + ' défaut sans identifiants', async () => {
    const element = detached(CLASS_TEXT);
    const result = await element.exportDiagram({ format: 'plantuml' });
    expect(result.genre).toBe('class');
    expect(result.filename).toBe('class.puml');
    expect(result.content).toMatch(/^@startuml\n/);
    expect(result.content).toMatch(/@enduml\n$/);
    expect(result.content).not.toContain("' @");
    const withIds = await element.exportDiagram(
      { format: 'plantuml', options: { withIds: true } });
    expect(withIds.content).toBe(element.exportPlantUml());
    expect(withIds.content).toContain("' @r-1");
  });

  it('plantuml sur un erDiagram : EXPORT_GENRE_UNKNOWN (la méthode'
    + ' exportPlantUml lève UNSUPPORTED_DIAGRAM)', async () => {
    const element = detached(ER_TEXT);
    await rejectsWith(element.exportDiagram({ format: 'plantuml' }),
      'EXPORT_GENRE_UNKNOWN');
    expect(() => element.exportPlantUml()).toThrowError(
      expect.objectContaining({ code: 'UNSUPPORTED_DIAGRAM' }));
  });

  it('plantuml : les lignes non comprises sont gardées en commentaire,'
    + ' comptées et signalées', async () => {
    const element = detached('classDiagram\n  class A\n'
      + '  style A fill:#ccc\n');
    const result = await element.exportDiagram({ format: 'plantuml' });
    expect(result.content).toContain("' style A fill:#ccc");
    expect(result.counts.skipped.line).toBe(1);
    expect(result.warnings.map((warning) => warning.code))
      .toContain('EXPORT_LINE_SKIPPED');
  });
});

describe('exportDiagram : svg', () => {
  it('SVG autonome (standard, §5) : en-tête XML, version 1.1, aucun'
    + ' var(), polices génériques, pas d’artefacts d’édition', async () => {
    const element = detached(CLASS_TEXT);
    const result = await element.exportDiagram({ format: 'svg' });
    expect(result.mediaType).toBe('image/svg+xml');
    expect(result.filename).toBe('class.svg');
    expect(result.content)
      .toMatch(/^<\?xml version="1\.0" encoding="UTF-8"\?>\n<svg /);
    expect(result.content).toContain('version="1.1"');
    expect(result.content).not.toContain('var(');
    expect(result.content).toMatch(/sans-serif/);
    expect(result.content).not.toContain('uc-handle');
    expect(result.content).not.toContain('uc-tools-toggle');
    expect(result.content).not.toContain('data-selected');
    expect(result.content).toContain('data-item-id="Client"');
  });

  it('marge et fond : la marge change la taille, « transparent »'
    + ' retire le fond, couleur invalide refusée', async () => {
    const element = detached(CLASS_TEXT);
    const small = await element.exportDiagram(
      { format: 'svg', options: { margin: 0 } });
    const wide = await element.exportDiagram(
      { format: 'svg', options: { margin: 40, background: '#123456' } });
    expect(svgWidth(wide.content) - svgWidth(small.content))
      .toBeCloseTo(80, 6);
    expect(wide.content).toContain('fill="#123456"');
    const clear = await element.exportDiagram(
      { format: 'svg', options: { background: 'transparent' } });
    expect(clear.content).not.toContain('transparent');
    await rejectsWith(element.exportDiagram(
      { format: 'svg', options: { background: 'pas-une-couleur' } }),
    'EXPORT_OPTION_INVALID');
  });

  it('indépendant de l’affichage : jamais attaché, display:none et'
    + ' hors écran rendent le même fichier', async () => {
    const never = detached(CLASS_TEXT);
    const reference = await never.exportDiagram({ format: 'svg' });

    const hidden = mounted(CLASS_TEXT);
    hidden.style.display = 'none';
    const offscreen = mounted(CLASS_TEXT);
    offscreen.style.position = 'absolute';
    offscreen.style.left = '-10000px';
    for (const element of [ hidden, offscreen ]) {
      const result = await element.exportDiagram({ format: 'svg' });
      expect(result.content).toBe(reference.content);
    }
  });

  it('aucun effet de bord, et deux appels rendent le même fichier', async () => {
    const element = mounted(CLASS_TEXT);
    const before = element.getSource();
    const first = await element.exportDiagram({ format: 'svg' });
    const second = await element.exportDiagram({ format: 'svg' });
    expect(second.content).toBe(first.content);
    const after = element.getSource();
    expect(after.mermaid).toBe(before.mermaid);
    expect(after.extend).toEqual(before.extend);
  });

  it('document vide : fichier valide, avertissement EXPORT_EMPTY,'
    + ' compteurs à zéro', async () => {
    const element = detached('classDiagram\n');
    const result = await element.exportDiagram({ format: 'svg' });
    expect(result.content).toContain('Diagramme vide');
    expect(result.counts.exported).toEqual({});
    expect(result.warnings.map((warning) => warning.code))
      .toContain('EXPORT_EMPTY');
  });
});

describe('exportDiagram : png', () => {
  it('un vrai PNG aux dimensions du dessin × scale, mêmes octets'
    + ' d’un appel à l’autre', async () => {
    const element = detached(CLASS_TEXT);
    const svg = await element.exportDiagram({ format: 'svg' });
    const png = await element.exportDiagram({ format: 'png' });
    expect(png.mediaType).toBe('image/png');
    expect(png.filename).toBe('class.png');
    expect(png.content).toBeInstanceOf(Uint8Array);
    expect([ ...png.content.slice(0, 4) ])
      .toEqual([ 0x89, 0x50, 0x4e, 0x47 ]);
    // scale par défaut : 2
    expect(pngSize(png.content).width)
      .toBe(Math.round(svgWidth(svg.content) * 2));

    const again = await element.exportDiagram({ format: 'png' });
    expect([ ...again.content ]).toEqual([ ...png.content ]);
  });

  it('fond blanc par défaut ; « transparent » rend un pixel d’alpha'
    + ' nul', async () => {
    const element = detached(CLASS_TEXT);
    const white = await element.exportDiagram({ format: 'png' });
    expect(await pixelAt(white.content, 1, 1))
      .toEqual([ 255, 255, 255, 255 ]);
    const clear = await element.exportDiagram(
      { format: 'png', options: { background: 'transparent' } });
    expect((await pixelAt(clear.content, 1, 1))[3]).toBe(0);
  });

  it('scale hors bornes : EXPORT_OPTION_INVALID, jamais un repli', async () => {
    const element = detached(CLASS_TEXT);
    await rejectsWith(element.exportDiagram(
      { format: 'png', options: { scale: 5 } }), 'EXPORT_OPTION_INVALID');
    await rejectsWith(element.exportDiagram(
      { format: 'png', options: { scale: 0.5 } }), 'EXPORT_OPTION_INVALID');
  });
});

describe('exportDiagram : rejets', () => {
  it('format, version, option et vue inconnus sont refusés avec le'
    + ' code du standard', async () => {
    const element = detached(CLASS_TEXT);
    const unknown = await rejectsWith(
      element.exportDiagram({ format: 'pdf' }), 'EXPORT_FORMAT_UNKNOWN');
    expect(unknown.detail.accepted)
      .toEqual([ 'svg', 'png', 'mermaid', 'plantuml' ]);
    await rejectsWith(
      element.exportDiagram({ format: 'mermaid', version: '10' }),
      'EXPORT_VERSION_UNKNOWN');
    await rejectsWith(
      element.exportDiagram({ format: 'svg', genre: 'sequence' }),
      'EXPORT_GENRE_UNKNOWN');
    await rejectsWith(
      element.exportDiagram({ format: 'svg', options: { pretty: true } }),
      'EXPORT_OPTION_INVALID');
    await rejectsWith(
      element.exportDiagram({ format: 'svg', options: { margin: '20' } }),
      'EXPORT_OPTION_INVALID');
  });

  it('sans document : EXPORT_NO_DOCUMENT ; document illisible :'
    + ' EXPORT_FAILED', async () => {
    await rejectsWith(detached().exportDiagram({ format: 'svg' }),
      'EXPORT_NO_DOCUMENT');
    const broken = detached('pas un diagramme');
    await rejectsWith(broken.exportDiagram({ format: 'svg' }),
      'EXPORT_FAILED');
  });
});

describe('fonctions pures (sans élément)', () => {
  it('exportDocument : mêmes résultats que l’élément', async () => {
    const element = detached(CLASS_TEXT);
    const fromElement = await element.exportDiagram({ format: 'mermaid' });
    const pure = await exportDocument(
      { mermaid: CLASS_TEXT }, { format: 'mermaid' });
    expect(pure.content).toBe(fromElement.content);
    expect(pure.counts).toEqual(fromElement.counts);

    await rejectsWith(exportDocument({}, { format: 'svg' }),
      'EXPORT_NO_DOCUMENT');
    await rejectsWith(
      exportDocument({ mermaid: 'rien' }, { format: 'svg' }),
      'EXPORT_FAILED');
  });

  it('toSvg(mermaid, extend) : SVG autonome, positions de l’annexe'
    + ' respectées', () => {
    const extend = {
      version: 1,
      items: { Client: { position: { x: 200, y: 120 } } }
    };
    const svg = toSvg(CLASS_TEXT, extend);
    expect(svg).toMatch(/^<svg /);
    expect(svg).toContain('data-item-id="Client"');
    expect(svg).toContain('x="200" y="120"');
    expect(() => toSvg('pas un diagramme')).toThrowError(
      expect.objectContaining({ code: 'UNSUPPORTED_DIAGRAM' }));
  });

  it('toPlantUml : flèches et cardinalités de classDiagram ; genre er'
    + ' refusé', () => {
    const text = toPlantUml(`classDiagram
  class Forme {
    <<interface>>
    +aire() float
  }
  Forme <|-- Carre
  Client "1" o-- "0..*" Panier : tient
`);
    expect(text).toContain('interface Forme');
    expect(text).toContain('+aire() : float');
    // from à gauche, flèche canonique : Carre hérite de Forme
    expect(text).toContain('Carre --|> Forme');
    expect(text).toContain('Client "1" o-- "0..*" Panier : tient');
    expect(() => toPlantUml(ER_TEXT)).toThrowError(
      expect.objectContaining({ code: 'UNSUPPORTED_DIAGRAM' }));
  });
});
