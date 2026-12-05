/**
 * Rendu du genre er (ticket « Rendu SVG du diagramme
 * entité-relation ») : pattes de corbeau des quatre cardinalités aux
 * deux extrémités, trait plein / pointillé selon l'identifiance,
 * entité sans attribut en en-tête seul, grande entité lisible, mêmes
 * règles de position que le genre class.
 */

import { describe, expect, it } from 'vitest';

import { parseDiagram } from '../../src/model/parse.ts';
import { UrbanClassDocument } from '../../src/model/document.ts';
import { normalizeExtend } from '../../src/model/extend.ts';
import { layoutDiagram, LINE_H } from '../../src/render/layout.ts';
import { renderDiagram } from '../../src/render/svg.ts';
import { createMeasurer } from '../../src/render/measure.ts';
import { DEFAULTS } from '../../src/render/palette.ts';

const measure = createMeasurer();
const FAMILY = 'Arial, sans-serif';
const MONO = 'monospace';

function documentOf(text, extendYaml = null) {
  const parsed = parseDiagram(text);
  expect(parsed.ok, JSON.stringify(parsed.error ?? '')).toBe(true);
  return new UrbanClassDocument(
    parsed, extendYaml === null ? null : normalizeExtend(extendYaml));
}

function layoutOf(document) {
  const model = document.getModel();
  const positions = new Map();
  for (const box of [ ...model.boxes, ...model.notes ]) {
    const position = document.positionOf(box.id);
    if (position !== null) {
      positions.set(box.id, position);
    }
  }
  return layoutDiagram(model, positions, measure, FAMILY, MONO);
}

function svgOf(document) {
  const { layout } = layoutOf(document);
  return renderDiagram(document.getModel(), layout, DEFAULTS);
}

function groupOf(svg, id) {
  const start = svg.indexOf(`<g data-item-id="${ id }">`);
  expect(start, `groupe ${ id }`).toBeGreaterThanOrEqual(0);
  const end = svg.indexOf('</g>', start);
  return svg.slice(start, end);
}

function count(text, token) {
  return text.split(token).length - 1;
}

function overlaps(a, b) {
  return a.x < b.x + b.width && b.x < a.x + a.width
    && a.y < b.y + b.height && b.y < a.y + a.height;
}

describe('pattes de corbeau', () => {
  // barre = un, patte = plusieurs (au plus près de la boîte) ;
  // barre = un, rond = zéro (symbole extérieur) — voir crowFoot.
  const CASES = [
    // [token, lignes attendues par extrémité, ronds par extrémité]
    [ '||--||', 2, 0 ],
    [ '|o--o|', 1, 1 ],
    [ '}o--o{', 3, 1 ],
    [ '}|--|{', 4, 0 ]
  ];

  it('les quatre cardinalités ont leur symbole, aux deux'
    + ' extrémités', () => {
    for (const [ token, lines, circles ] of CASES) {
      const svg = svgOf(documentOf(`erDiagram
  %% @r-test1
  A ${ token } B : lien
`));
      const group = groupOf(svg, 'r-test1');
      expect(count(group, '<line '), token).toBe(lines * 2);
      expect(count(group, '<circle '), token).toBe(circles * 2);
      // le tracé lui-même reste une seule polyline
      expect(count(group, '<polyline '), token).toBe(1);
    }
  });

  it('une relation asymétrique porte un symbole différent à chaque'
    + ' bout', () => {
    const svg = svgOf(documentOf(`erDiagram
  %% @r-passe
  Client ||--o{ Commande : passe
`));
    const group = groupOf(svg, 'r-passe');
    // exactly-one (2 barres) + zero-or-more (patte 3 lignes)
    expect(count(group, '<line ')).toBe(5);
    expect(count(group, '<circle ')).toBe(1);
  });

  it('relation identifiante en trait plein, non identifiante en'
    + ' pointillé', () => {
    const svg = svgOf(documentOf(`erDiagram
  %% @r-plein
  A ||--|| B : possede
  %% @r-tirets
  C ||..|| D : reference
`));
    expect(groupOf(svg, 'r-plein')).not.toContain('stroke-dasharray');
    expect(groupOf(svg, 'r-tirets')).toContain('stroke-dasharray');
  });

  it('le libellé de la relation est dessiné', () => {
    const svg = svgOf(documentOf(`erDiagram
  %% @r-passe
  Client ||--o{ Commande : passe
`));
    expect(groupOf(svg, 'r-passe')).toContain('>passe<');
  });
});

describe('placement du genre er', () => {
  it("le côté « un » se place au-dessus du côté « plusieurs »", () => {
    const { layout } = layoutOf(documentOf(`erDiagram
  Client ||--o{ Commande : passe
  Commande ||--|{ Ligne : contient
`));
    const client = layout.boxes.get('Client').rect;
    const commande = layout.boxes.get('Commande').rect;
    const ligne = layout.boxes.get('Ligne').rect;
    expect(client.y).toBeLessThan(commande.y);
    expect(commande.y).toBeLessThan(ligne.y);
  });

  it("les positions de l'annexe sont respectées au pixel près et une"
    + ' nouvelle entité ne déplace rien', () => {
    const extend = `version: 1
items:
  Client:
    position: { x: 25, y: 41 }
  Commande:
    position: { x: 310, y: 150 }
`;
    const before = layoutOf(documentOf(`erDiagram
  Client ||--o{ Commande : passe
`, extend));
    expect(before.layout.boxes.get('Client').rect)
      .toMatchObject({ x: 25, y: 41 });
    expect(before.layout.boxes.get('Commande').rect)
      .toMatchObject({ x: 310, y: 150 });

    const after = layoutOf(documentOf(`erDiagram
  Client ||--o{ Commande : passe
  Facture ||--|| Commande : regle
`, extend));
    for (const id of [ 'Client', 'Commande' ]) {
      expect(after.layout.boxes.get(id).rect, id).toMatchObject({
        x: before.layout.boxes.get(id).rect.x,
        y: before.layout.boxes.get(id).rect.y
      });
    }
    const added = after.layout.boxes.get('Facture').rect;
    for (const id of [ 'Client', 'Commande' ]) {
      expect(overlaps(added, after.layout.boxes.get(id).rect), id)
        .toBe(false);
    }
  });
});

describe('boîtes entité', () => {
  it("une entité sans attribut se dessine en en-tête seul", () => {
    const svg = svgOf(documentOf(`erDiagram
  Client ||--o{ Commande : passe
`));
    const client = groupOf(svg, 'Client');
    expect(client).toContain('>Client<');
    expect(client).not.toContain('<line');
  });

  it('les colonnes type | nom | clés, le commentaire en infobulle',
    () => {
      const svg = svgOf(documentOf(`erDiagram
  Client {
    string id PK "identifiant unique"
    string nom
    int age FK
  }
`));
      const client = groupOf(svg, 'Client');
      expect(client).toContain('>string<');
      const row = groupOf(svg, 'Client#0');
      expect(row).toContain('>PK<');
      expect(row).toContain(`fill="${ DEFAULTS.accent }"`);
      expect(row).toContain('<title>identifiant unique</title>');
      expect(groupOf(svg, 'Client#2')).toContain('>FK<');
    });

  it('une entité de 40 attributs reste lisible (une ligne par'
    + ' attribut, colonnes alignées)', () => {
    const lines = [ 'erDiagram', '  Grande {' ];
    for (let i = 0; i < 40; i++) {
      lines.push(`    string champ${ i }`);
    }
    lines.push('  }');
    lines.push('  Grande ||--|| Autre : lien');
    const document = documentOf(lines.join('\n') + '\n');
    const { layout } = layoutOf(document);
    const grande = layout.boxes.get('Grande');
    expect(grande.rows.length).toBe(40);
    expect(grande.rect.height).toBeGreaterThan(40 * LINE_H);
    expect(overlaps(grande.rect, layout.boxes.get('Autre').rect))
      .toBe(false);

    const svg = renderDiagram(document.getModel(), layout, DEFAULTS);
    for (const i of [ 0, 20, 39 ]) {
      expect(groupOf(svg, `Grande#${ i }`))
        .toContain(`>champ${ i }<`);
    }
  });
});
