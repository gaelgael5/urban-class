/**
 * Rendu du genre class (ticket « Rendu SVG du diagramme de
 * classes ») : placement automatique déterministe sans
 * chevauchement, positions de l'annexe respectées au pixel,
 * stabilité des boîtes placées, routage sans traversée, marqueurs
 * des 8 types de relation, thème par variables.
 */

import { describe, expect, it } from 'vitest';

import { parseDiagram } from '../../src/model/parse.ts';
import { UrbanClassDocument } from '../../src/model/document.ts';
import { normalizeExtend } from '../../src/model/extend.ts';
import { layoutDiagram } from '../../src/render/layout.ts';
import { renderDiagram } from '../../src/render/svg.ts';
import { createMeasurer } from '../../src/render/measure.ts';
import { DEFAULTS, livePalette } from '../../src/render/palette.ts';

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

function overlaps(a, b) {
  return a.x < b.x + b.width && b.x < a.x + a.width
    && a.y < b.y + b.height && b.y < a.y + a.height;
}

function segmentHitsRect(a, b, rect) {
  const pad = 2;
  const x1 = Math.min(a.x, b.x);
  const x2 = Math.max(a.x, b.x);
  const y1 = Math.min(a.y, b.y);
  const y2 = Math.max(a.y, b.y);
  return x1 < rect.x + rect.width - pad
    && x2 > rect.x + pad
    && y1 < rect.y + rect.height - pad
    && y2 > rect.y + pad;
}

function thirtyClasses() {
  const lines = [ 'classDiagram' ];
  for (let i = 0; i < 30; i++) {
    lines.push(`  class C${ i } {`);
    lines.push(`    +String champ${ i }`);
    lines.push('  }');
  }
  for (let i = 1; i < 12; i++) {
    lines.push(`  C${ Math.floor((i - 1) / 2) } <|-- C${ i }`);
  }
  for (let i = 12; i < 24; i++) {
    lines.push(`  C${ i } --> C${ i - 12 }`);
  }
  return lines.join('\n') + '\n';
}

describe('placement automatique (genre class)', () => {
  it('30 classes sans annexe : aucun chevauchement, positions'
    + ' déterministes', () => {
    const text = thirtyClasses();
    const first = layoutOf(documentOf(text));
    const boxes = [ ...first.layout.boxes.values() ];
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        expect(
          overlaps(boxes[i].rect, boxes[j].rect),
          `${ boxes[i].id } chevauche ${ boxes[j].id }`
        ).toBe(false);
      }
    }
    const second = layoutOf(documentOf(text));
    for (const [ id, box ] of first.layout.boxes) {
      const other = second.layout.boxes.get(id);
      expect({ x: box.rect.x, y: box.rect.y }, id)
        .toEqual({ x: other.rect.x, y: other.rect.y });
    }
  });

  it("l'héritage est orienté vers le haut", () => {
    const { layout } = layoutOf(documentOf(`classDiagram
  Animal <|-- Chien
  Animal <|-- Chat
`));
    const animal = layout.boxes.get('Animal').rect;
    const chien = layout.boxes.get('Chien').rect;
    const chat = layout.boxes.get('Chat').rect;
    expect(animal.y).toBeLessThan(chien.y);
    expect(animal.y).toBeLessThan(chat.y);
  });

  it("les positions de l'annexe sont respectées au pixel près", () => {
    const document = documentOf(`classDiagram
  class A
  class B
  A --> B
`, `version: 1
items:
  A:
    position: { x: 37, y: 53 }
  B:
    position: { x: 341, y: 207 }
`);
    const { layout } = layoutOf(document);
    expect(layout.boxes.get('A').rect).toMatchObject({ x: 37, y: 53 });
    expect(layout.boxes.get('B').rect).toMatchObject({ x: 341, y: 207 });
  });

  it('ajouter une classe sans position ne déplace aucune boîte'
    + ' placée', () => {
    const extend = `version: 1
items:
  A:
    position: { x: 20, y: 20 }
  B:
    position: { x: 300, y: 20 }
`;
    const before = layoutOf(documentOf(`classDiagram
  class A
  class B
  A --> B
`, extend));
    const after = layoutOf(documentOf(`classDiagram
  class A
  class B
  class Nouvelle
  A --> B
`, extend));
    for (const id of [ 'A', 'B' ]) {
      expect(after.layout.boxes.get(id).rect)
        .toMatchObject({
          x: before.layout.boxes.get(id).rect.x,
          y: before.layout.boxes.get(id).rect.y
        });
    }
    const added = after.layout.boxes.get('Nouvelle').rect;
    for (const id of [ 'A', 'B' ]) {
      expect(overlaps(added, after.layout.boxes.get(id).rect)).toBe(false);
    }
  });

  it("les positions calculées ne sont écrites dans l'annexe qu'à la"
    + ' prochaine modification', () => {
    const document = documentOf('classDiagram\n  class A\n');
    const { computed } = layoutOf(document);
    for (const [ id, position ] of computed) {
      document.rememberPosition(id, position);
    }
    expect(document.getExtend().items).toEqual({});
    document.touch();
    expect(document.getExtend().items.A.position).toBeDefined();
  });
});

describe('routage des relations', () => {
  it('aucune relation ne traverse une boîte (30 classes)', () => {
    const { layout } = layoutOf(documentOf(thirtyClasses()));
    const rects = [ ...layout.boxes.values() ].map((box) => box.rect);
    for (const edge of layout.edges) {
      const fromRect = layout.boxes.get(edge.relation.from).rect;
      const toRect = layout.boxes.get(edge.relation.to).rect;
      for (const rect of rects) {
        if (rect === fromRect || rect === toRect) {
          continue;
        }
        for (let i = 0; i < edge.points.length - 1; i++) {
          expect(
            segmentHitsRect(edge.points[i], edge.points[i + 1], rect),
            `relation ${ edge.id } traverse une boîte`
          ).toBe(false);
        }
      }
    }
  });

  it('une relation réflexive boucle sur le côté de la boîte', () => {
    const { layout } = layoutOf(documentOf(`classDiagram
  class Noeud
  Noeud --> Noeud : parent
`));
    const edge = layout.edges[0];
    const rect = layout.boxes.get('Noeud').rect;
    expect(edge.points.length).toBeGreaterThanOrEqual(4);
    for (const point of edge.points.slice(1, -1)) {
      expect(point.x).toBeGreaterThan(rect.x + rect.width);
    }
  });
});

describe('marqueurs et thème', () => {
  const svgFor = (text) => {
    const document = documentOf(text);
    const { layout } = layoutOf(document);
    return renderDiagram(document.getModel(), layout, DEFAULTS);
  };
  const groupOf = (svg, id) => {
    const start = svg.indexOf(`<g data-item-id="${ id }">`);
    expect(start, `groupe ${ id }`).toBeGreaterThanOrEqual(0);
    const end = svg.indexOf('</g>', start);
    return svg.slice(start, end);
  };

  it('les 8 types de relation ont chacun leur marqueur', () => {
    const svg = svgFor(`classDiagram
  %% @r-inh
  A <|-- B
  %% @r-com
  C *-- D
  %% @r-agg
  E o-- F
  %% @r-ass
  G --> H
  %% @r-dep
  I ..> J
  %% @r-rea
  K ..|> L
  %% @r-lnk
  M -- N
  %% @r-dsh
  O .. P
`);
    const inheritance = groupOf(svg, 'r-inh');
    expect(inheritance).toContain('<polygon');
    expect(inheritance).toContain(`fill="${ DEFAULTS.surface }"`);
    expect(inheritance).not.toContain('stroke-dasharray');

    const composition = groupOf(svg, 'r-com');
    expect(composition).toContain(`<polygon`);
    expect(composition).toContain(`fill="${ DEFAULTS.text }"`);

    const aggregation = groupOf(svg, 'r-agg');
    expect(aggregation).toContain('<polygon');
    expect(aggregation).toContain(`fill="${ DEFAULTS.surface }"`);

    const association = groupOf(svg, 'r-ass');
    expect(association).not.toContain('<polygon');
    expect(association.match(/<polyline/g).length).toBe(2);

    const dependency = groupOf(svg, 'r-dep');
    expect(dependency.match(/<polyline/g).length).toBe(2);
    expect(dependency).toContain('stroke-dasharray');

    const realization = groupOf(svg, 'r-rea');
    expect(realization).toContain('<polygon');
    expect(realization).toContain('stroke-dasharray');

    const link = groupOf(svg, 'r-lnk');
    expect(link).not.toContain('<polygon');
    expect(link.match(/<polyline/g).length).toBe(1);
    expect(link).not.toContain('stroke-dasharray');

    const dashed = groupOf(svg, 'r-dsh');
    expect(dashed).toContain('stroke-dasharray');
  });

  it('cardinalités près des extrémités et libellé au milieu', () => {
    const svg = svgFor(`classDiagram
  %% @r-1
  A "1" --> "0..*" B : possède
`);
    const group = groupOf(svg, 'r-1');
    expect(group).toContain('>1<');
    expect(group).toContain('>0..*<');
    expect(group).toContain('>possède<');
  });

  it('boîte à trois compartiments : statique souligné, abstrait en'
    + ' italique, compartiment vide masqué', () => {
    const svg = svgFor(`classDiagram
  class Compte {
    +String titulaire
    +instance()$ Compte
    -calculer()* Decimal
  }
  class Vide
`);
    expect(svg).toContain('text-decoration="underline"');
    expect(svg).toContain('font-style="italic"');
    const vide = groupOf(svg, 'Vide');
    expect(vide).not.toContain('<line');
  });

  it('les variables --urban-class-* pilotent le rendu à chaud'
    + ' (références var())', () => {
    const document = documentOf('classDiagram\n  class A\n');
    const { layout } = layoutOf(document);
    // le rendu « live » référence les variables, le rendu résolu non
    expect(renderDiagram(document.getModel(), layout, livePalette()))
      .toContain('var(--urban-class-text');
    expect(renderDiagram(document.getModel(), layout, DEFAULTS))
      .not.toContain('var(--urban-class-');
  });

  it('les lignes inconnues sont signalées par un repère discret',
    () => {
      const document = documentOf(`classDiagram
  class A
  classDef zz fill:#eee
`);
      const { layout } = layoutOf(document);
      const svg = renderDiagram(document.getModel(), layout, DEFAULTS, 1);
      expect(svg).toContain('data-unknown-lines="1"');
    });
});
