/**
 * Rendu SVG maison (contrat, section rendu) : identité d'Ossie —
 * angles de 3 à 4 px, bordure d'un pixel, pas d'ombre ; types,
 * identifiants et clés en police à chasse fixe. Chaque élément porte
 * `data-item-id` (sélection et tests).
 *
 * Genre class : boîte à trois compartiments, marqueurs UML en bout
 * de lien, cardinalités près des extrémités. Genre er : boîte à
 * en-tête et table type | nom | clés, pattes de corbeau, trait plein
 * (identifiante) ou pointillé (non identifiante).
 */

import type { ClassModel, Position, Relation } from '../contract/types.ts';
import type {
  BoxLayout, Direction, EdgeLayout, Layout, LegendLayout
} from './layout.ts';
import {
  cardinalityPoint, FONT_SIZE, LABEL_FONT_SIZE, LEGEND_PAD,
  LEGEND_SAMPLE_GAP, LEGEND_SAMPLE_W, LINE_H, MARKER_SIZE,
  NAME_FONT_SIZE, PAD_X, PAD_Y, SMALL_FONT_SIZE
} from './layout.ts';
import type { Palette } from './palette.ts';
import { referenceOf } from './reference.ts';
import { parseRelationStyle, strokeOf } from './style.ts';

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

interface Pen {
  palette: Palette;
  parts: string[];
  /** Ids sélectionnés : leurs éléments portent data-selected. */
  selected: ReadonlySet<string>;
  /** id → info-bulle du marqueur de lien (annexe : reference). */
  hints: ReadonlyMap<string, string>;
  /** Zones de clic invisibles (dessin vivant seulement). */
  hitAreas: boolean;
  /** Épaisseur des marqueurs de la relation en cours (style). */
  strokeWidth: number;
}

/** Le pictogramme de lien (pastille à deux maillons, comme
 * urban-sequence), si l'élément porte une référence ; l'info-bulle
 * donne le nom de l'objet de l'hôte. */
function referenceMark(pen: Pen, id: string, cx: number, cy: number): void {
  const hint = pen.hints.get(id);
  if (hint === undefined) {
    return;
  }
  const { palette, parts } = pen;
  parts.push(`<g class="uc-reference"`
    + ` data-reference-for="${ escapeXml(id) }">`
    + `<title>${ escapeXml(hint) }</title>`
    + `<circle cx="${ cx }" cy="${ cy }" r="6.5"`
    + ` fill="${ palette.surface }" stroke="${ palette.accent }"`
    + ` stroke-width="1"/>`
    + `<g transform="rotate(-35 ${ cx } ${ cy })" fill="none"`
    + ` stroke="${ palette.accent }" stroke-width="1.2">`
    + `<rect x="${ cx - 4.5 }" y="${ cy - 2 }" width="5" height="4" rx="2"/>`
    + `<rect x="${ cx - 0.5 }" y="${ cy - 2 }" width="5" height="4" rx="2"/>`
    + '</g></g>');
}

/** L'attribut data-item-id, plus data-selected si l'id est
 * sélectionné (le surlignage est fait en CSS par l'élément). */
function itemAttrs(pen: Pen, id: string): string {
  const selected = pen.selected.has(id) ? ' data-selected="true"' : '';
  return `data-item-id="${ escapeXml(id) }"${ selected }`;
}

function vectorOf(direction: Direction): Position {
  switch (direction) {
    case 'up': return { x: 0, y: -1 };
    case 'down': return { x: 0, y: 1 };
    case 'left': return { x: -1, y: 0 };
    case 'right': return { x: 1, y: 0 };
  }
}

function perpendicularOf(direction: Direction): Position {
  const v = vectorOf(direction);
  return { x: -v.y, y: v.x };
}

function polyline(points: Position[]): string {
  return points.map((point) => `${ point.x },${ point.y }`).join(' ');
}

// ---------------------------------------------------------------------
// Boîtes
// ---------------------------------------------------------------------

function renderClassBox(pen: Pen, box: BoxLayout): void {
  const { palette, parts } = pen;
  const { x, y, width, height } = box.rect;
  parts.push(`<g ${ itemAttrs(pen, box.id) }>`);
  parts.push(`<rect x="${ x }" y="${ y }" width="${ width }"`
    + ` height="${ height }" rx="3" fill="${ palette.surface }"`
    + ` stroke="${ palette.border }" stroke-width="1"/>`);

  let cursor = y + PAD_Y;
  const centerX = x + width / 2;
  if (box.annotation !== null) {
    parts.push(`<text x="${ centerX }" y="${ cursor + 11 }"`
      + ` text-anchor="middle" font-size="${ SMALL_FONT_SIZE }"`
      + ` fill="${ palette.muted }">${ escapeXml(box.annotation) }</text>`);
    cursor += 16;
  }
  parts.push(`<text x="${ centerX }" y="${ cursor + 15 }"`
    + ` text-anchor="middle" font-size="${ NAME_FONT_SIZE }"`
    + ` font-weight="700" fill="${ palette.text }">${
      escapeXml(box.title) }</text>`);

  let top = y + box.headerHeight;
  const compartment = (lines: typeof box.attributes) => {
    if (lines.length === 0) {
      return;
    }
    parts.push(`<line x1="${ x }" y1="${ top }" x2="${ x + width }"`
      + ` y2="${ top }" stroke="${ palette.border }" stroke-width="1"/>`);
    let lineY = top + PAD_Y;
    for (const line of lines) {
      const decoration = line.underline
        ? ' text-decoration="underline"'
        : '';
      const style = line.italic ? ' font-style="italic"' : '';
      parts.push(`<text ${ itemAttrs(pen, line.id) }`
        + ` x="${ x + PAD_X }" y="${ lineY + 13 }"`
        + ` font-size="${ FONT_SIZE }"`
        + ` font-family="${ escapeXml(pen.palette.fontFamilyMono) }"`
        + `${ decoration }${ style } fill="${ palette.text }">${
          escapeXml(line.text) }</text>`);
      referenceMark(pen, line.id, x + width - 9, lineY + 8);
      lineY += LINE_H;
    }
    top = lineY + PAD_Y;
  };
  compartment(box.attributes);
  compartment(box.methods);
  referenceMark(pen, box.id, x + 10, y + 10);
  parts.push('</g>');
}

function renderEntityBox(pen: Pen, box: BoxLayout): void {
  const { palette, parts } = pen;
  const { x, y, width, height } = box.rect;
  parts.push(`<g ${ itemAttrs(pen, box.id) }>`);
  parts.push(`<rect x="${ x }" y="${ y }" width="${ width }"`
    + ` height="${ height }" rx="3" fill="${ palette.surface }"`
    + ` stroke="${ palette.border }" stroke-width="1"/>`);
  parts.push(`<text x="${ x + width / 2 }" y="${ y + PAD_Y + 15 }"`
    + ` text-anchor="middle" font-size="${ NAME_FONT_SIZE }"`
    + ` font-weight="700" fill="${ palette.text }">${
      escapeXml(box.title) }</text>`);
  referenceMark(pen, box.id, x + 10, y + 10);
  if (box.rows.length === 0) {
    parts.push('</g>');
    return;
  }
  const top = y + box.headerHeight;
  parts.push(`<line x1="${ x }" y1="${ top }" x2="${ x + width }"`
    + ` y2="${ top }" stroke="${ palette.border }" stroke-width="1"/>`);
  const columns = box.columns!;
  const typeX = x + PAD_X;
  const nameX = typeX + columns.type + PAD_X;
  const keysX = nameX + columns.name + PAD_X;
  let rowY = top + PAD_Y / 2;
  for (const row of box.rows) {
    const tooltip = row.comment !== null
      ? `<title>${ escapeXml(row.comment) }</title>`
      : '';
    // la ligne entière se désigne, colonnes et espaces compris
    const hit = pen.hitAreas
      ? `<rect x="${ x }" y="${ rowY }" width="${ width }"`
        + ` height="${ LINE_H }" fill="none" pointer-events="all"/>`
      : '';
    parts.push(`<g ${ itemAttrs(pen, row.id) }>${ tooltip }${ hit }`
      + `<text x="${ typeX }" y="${ rowY + 13 }"`
      + ` font-size="${ FONT_SIZE }" font-family="${
        escapeXml(palette.fontFamilyMono) }"`
      + ` fill="${ palette.muted }">${ escapeXml(row.type) }</text>`
      + `<text x="${ nameX }" y="${ rowY + 13 }"`
      + ` font-size="${ FONT_SIZE }" font-family="${
        escapeXml(palette.fontFamilyMono) }"`
      + ` fill="${ palette.text }">${ escapeXml(row.name) }</text>`
      + (row.keys !== ''
        ? `<text x="${ keysX }" y="${ rowY + 13 }"`
          + ` font-size="${ FONT_SIZE }" font-family="${
            escapeXml(palette.fontFamilyMono) }"`
          + ` font-weight="700" fill="${ palette.accent }">${
            escapeXml(row.keys) }</text>`
        : '')
      + '</g>');
    referenceMark(pen, row.id, x + width - 9, rowY + 8);
    rowY += LINE_H;
  }
  parts.push('</g>');
}

/** Poignée de tracé d'une relation, au bord droit de l'en-tête —
 * dessin vivant seulement (montrée par CSS au survol ou à la
 * sélection), jamais dans l'export (standaloneSvg ne la demande
 * pas). */
function renderHandle(pen: Pen, box: BoxLayout): void {
  const { palette, parts } = pen;
  const { x, y, width } = box.rect;
  parts.push(`<circle class="uc-handle"`
    + ` data-connect-from="${ escapeXml(box.id) }"`
    + ` cx="${ x + width }" cy="${ y + box.headerHeight / 2 }" r="6"`
    + ` fill="${ palette.surface }" stroke="${ palette.accent }"`
    + ` stroke-width="1.5"/>`);
}

/** Chevron des outils d'objet (proprietes.itemTools), au coin
 * haut-droit — dessin vivant seulement, jamais dans l'export. */
function renderToolsToggle(pen: Pen, box: BoxLayout): void {
  const { palette, parts } = pen;
  const { x, y, width } = box.rect;
  const cx = x + width;
  parts.push(`<g class="uc-tools-toggle"`
    + ` data-tools-for="${ escapeXml(box.id) }">`
    + `<circle cx="${ cx }" cy="${ y }" r="6"`
    + ` fill="${ palette.surface }" stroke="${ palette.accent }"`
    + ` stroke-width="1.5"/>`
    + `<path d="M ${ cx - 1.5 } ${ y - 2.5 } L ${ cx + 1.5 } ${ y }`
    + ` L ${ cx - 1.5 } ${ y + 2.5 }" fill="none"`
    + ` stroke="${ palette.accent }" stroke-width="1.5"`
    + ` stroke-linecap="round" stroke-linejoin="round"/></g>`);
}

/** Bouton « + » au milieu du bord bas d'une boîte : ajoute une ligne
 * de membre (contrat : comportements.membres) — dessin vivant
 * seulement, montré par CSS quand la boîte est sélectionnée. */
function renderAddMember(pen: Pen, box: BoxLayout): void {
  const { palette, parts } = pen;
  const { x, y, width, height } = box.rect;
  const cx = x + width / 2;
  const cy = y + height;
  parts.push(`<g class="uc-add-member"`
    + ` data-add-member-for="${ escapeXml(box.id) }">`
    + `<title>Ajouter un membre</title>`
    + `<circle cx="${ cx }" cy="${ cy }" r="7"`
    + ` fill="${ palette.surface }" stroke="${ palette.accent }"`
    + ` stroke-width="1.5"/>`
    + `<path d="M ${ cx - 3.5 } ${ cy } H ${ cx + 3.5 } M ${ cx }`
    + ` ${ cy - 3.5 } V ${ cy + 3.5 }" stroke="${ palette.accent }"`
    + ` stroke-width="1.5" stroke-linecap="round"/></g>`);
}

function renderNoteBox(pen: Pen, box: BoxLayout): void {
  const { palette, parts } = pen;
  const { x, y, width, height } = box.rect;
  parts.push(`<g ${ itemAttrs(pen, box.id) }>`);
  parts.push(`<rect x="${ x }" y="${ y }" width="${ width }"`
    + ` height="${ height }" rx="3" fill="${ palette.noteFill }"`
    + ` stroke="${ palette.noteBorder }" stroke-width="1"/>`);
  let lineY = y + PAD_Y;
  for (const line of box.noteLines) {
    parts.push(`<text x="${ x + PAD_X }" y="${ lineY + 13 }"`
      + ` font-size="${ FONT_SIZE }" fill="${ palette.text }">${
        escapeXml(line) }</text>`);
    lineY += LINE_H;
  }
  parts.push('</g>');
}

// ---------------------------------------------------------------------
// Marqueurs
// ---------------------------------------------------------------------

/** Triangle creux (héritage, réalisation), pointe sur la boîte.
 * Rend le point où la ligne doit s'arrêter. */
function hollowTriangle(pen: Pen, at: Position, outward: Direction): Position {
  const v = vectorOf(outward);
  const p = perpendicularOf(outward);
  const size = MARKER_SIZE;
  const base = { x: at.x + v.x * size, y: at.y + v.y * size };
  const corner1 = {
    x: base.x + p.x * size * 0.7, y: base.y + p.y * size * 0.7
  };
  const corner2 = {
    x: base.x - p.x * size * 0.7, y: base.y - p.y * size * 0.7
  };
  pen.parts.push(`<polygon points="${
    polyline([ at, corner1, corner2 ]) }"`
    + ` fill="${ pen.palette.surface }"`
    + ` stroke="${ pen.palette.text }" stroke-width="${ pen.strokeWidth }"/>`);
  return base;
}

/** Losange (composition pleine, agrégation creuse), sur la boîte. */
function diamond(
  pen: Pen, at: Position, outward: Direction, filled: boolean
): Position {
  const v = vectorOf(outward);
  const p = perpendicularOf(outward);
  const half = MARKER_SIZE * 0.65;
  const mid = { x: at.x + v.x * half, y: at.y + v.y * half };
  const tip = { x: at.x + v.x * half * 2, y: at.y + v.y * half * 2 };
  const side1 = { x: mid.x + p.x * half * 0.7, y: mid.y + p.y * half * 0.7 };
  const side2 = { x: mid.x - p.x * half * 0.7, y: mid.y - p.y * half * 0.7 };
  pen.parts.push(`<polygon points="${
    polyline([ at, side1, tip, side2 ]) }"`
    + ` fill="${ filled ? pen.palette.text : pen.palette.surface }"`
    + ` stroke="${ pen.palette.text }" stroke-width="${ pen.strokeWidth }"/>`);
  return tip;
}

/** Flèche ouverte (association, dépendance). */
function openArrow(pen: Pen, at: Position, outward: Direction): Position {
  const v = vectorOf(outward);
  const p = perpendicularOf(outward);
  const size = MARKER_SIZE * 0.9;
  const base = { x: at.x + v.x * size, y: at.y + v.y * size };
  const wing1 = {
    x: base.x + p.x * size * 0.6, y: base.y + p.y * size * 0.6
  };
  const wing2 = {
    x: base.x - p.x * size * 0.6, y: base.y - p.y * size * 0.6
  };
  pen.parts.push(`<polyline points="${
    polyline([ wing1, at, wing2 ]) }" fill="none"`
    + ` stroke="${ pen.palette.text }" stroke-width="${ pen.strokeWidth }"/>`);
  return at;
}

/** Patte de corbeau (er) : symbole de cardinalité à une extrémité.
 * Le symbole le plus près de la boîte est le maximum (barre = un,
 * patte = plusieurs) ; le second est le minimum (barre = un, rond =
 * zéro). */
function crowFoot(
  pen: Pen,
  at: Position,
  outward: Direction,
  cardinality: 'zero-or-one' | 'exactly-one' | 'zero-or-more'
    | 'one-or-more'
): void {
  const v = vectorOf(outward);
  const p = perpendicularOf(outward);
  const stroke = `stroke="${ pen.palette.text }"`
    + ` stroke-width="${ pen.strokeWidth }"`;
  const bar = (distance: number) => {
    const center = {
      x: at.x + v.x * distance, y: at.y + v.y * distance
    };
    pen.parts.push(`<line x1="${ center.x + p.x * 6 }"`
      + ` y1="${ center.y + p.y * 6 }" x2="${ center.x - p.x * 6 }"`
      + ` y2="${ center.y - p.y * 6 }" ${ stroke }/>`);
  };
  const circle = (distance: number) => {
    const center = {
      x: at.x + v.x * distance, y: at.y + v.y * distance
    };
    pen.parts.push(`<circle cx="${ center.x }" cy="${ center.y }"`
      + ` r="4" fill="${ pen.palette.surface }" ${ stroke }/>`);
  };
  const foot = () => {
    const base = { x: at.x + v.x * 12, y: at.y + v.y * 12 };
    for (const side of [ 7, 0, -7 ]) {
      pen.parts.push(`<line x1="${ base.x }" y1="${ base.y }"`
        + ` x2="${ at.x + p.x * side }" y2="${ at.y + p.y * side }"`
        + ` ${ stroke }/>`);
    }
  };
  switch (cardinality) {
    case 'exactly-one':
      bar(8);
      bar(14);
      break;
    case 'zero-or-one':
      bar(8);
      circle(18);
      break;
    case 'zero-or-more':
      foot();
      circle(18);
      break;
    case 'one-or-more':
      foot();
      bar(16);
      break;
  }
}

// ---------------------------------------------------------------------
// Relations
// ---------------------------------------------------------------------

/** true si le genre trace la relation en tirets (er non
 * identifiante ; dépendance, réalisation, lien pointillé en class). */
function dashedOf(relation: Relation): boolean {
  if (relation.kind !== 'relation') {
    return false;
  }
  if (relation.identifying === false) {
    return true;
  }
  return relation.type_class === 'dependency'
    || relation.type_class === 'realization'
    || relation.type_class === 'link-dashed';
}

function renderEdge(
  basePen: Pen,
  edge: EdgeLayout,
  genre: 'class' | 'er'
): void {
  const { relation } = edge;
  // le style d'annexe colore et épaissit le tracé et ses marqueurs ;
  // libellé et cardinalités gardent les couleurs du texte
  const stroke = strokeOf(parseRelationStyle(relation.extend['style']),
    basePen.palette, dashedOf(relation));
  const pen: Pen = {
    ...basePen,
    palette: { ...basePen.palette, text: stroke.colour },
    strokeWidth: stroke.width
  };
  const { parts } = pen;
  const palette = basePen.palette;
  const points = edge.points.map((point) => ({ ...point }));
  const start = points[0];
  const end = points[points.length - 1];

  parts.push(`<g ${ itemAttrs(pen, edge.id) }>`);
  if (genre === 'class') {
    // marqueur : triangle / flèche côté to (fin), losange côté from
    // (début) pour composition et agrégation
    const type = relation.type_class;
    if (type === 'inheritance' || type === 'realization') {
      const stop = hollowTriangle(pen, end, edge.toDir);
      points[points.length - 1] = stop;
    } else if (type === 'association' || type === 'dependency') {
      openArrow(pen, end, edge.toDir);
    } else if (type === 'composition' || type === 'aggregation') {
      const stop = diamond(pen, start, edge.fromDir,
        type === 'composition');
      points[0] = stop;
    }
  } else {
    const cardinality = relation.cardinality_er;
    if (cardinality !== undefined) {
      crowFoot(pen, start, edge.fromDir, cardinality.from);
      crowFoot(pen, end, edge.toDir, cardinality.to);
    }
  }
  parts.push(`<polyline points="${ polyline(points) }" fill="none"`
    + ` stroke="${ escapeXml(stroke.colour) }"`
    + ` stroke-width="${ stroke.width }"${ stroke.dash }/>`);

  // libellé à la place que lui a trouvée la mise en page
  const label = relation.label !== '' ? edge.label : null;
  if (label !== null) {
    parts.push(`<text x="${ label.x }" y="${ label.y }"`
      + ` text-anchor="${ label.anchor }" font-size="${ LABEL_FONT_SIZE }"`
      + ` fill="${ palette.text }" paint-order="stroke"`
      + ` stroke="${ palette.surface }" stroke-width="3">${
        escapeXml(relation.label) }</text>`);
  }
  if (pen.hints.has(edge.id)) {
    // sous le libellé, ou au milieu du tracé sans libellé
    if (label !== null) {
      referenceMark(pen, edge.id,
        label.rect.x + label.rect.width / 2, label.y + 15);
    } else {
      const middle = middleOf(points);
      referenceMark(pen, edge.id, middle.x, middle.y + 11);
    }
  }

  // cardinalités du genre class, près des extrémités
  if (genre === 'class' && relation.cardinality_class !== undefined) {
    const { from, to } = relation.cardinality_class;
    const place = (text: string | null, at: Position, dir: Direction) => {
      if (text === null || text === '') {
        return;
      }
      const { x, y } = cardinalityPoint(at, dir);
      parts.push(`<text x="${ x }" y="${ y + 4 }" text-anchor="middle"`
        + ` font-size="${ SMALL_FONT_SIZE }" fill="${ palette.muted }"`
        + ` paint-order="stroke" stroke="${ palette.surface }"`
        + ` stroke-width="3">${ escapeXml(text) }</text>`);
    };
    place(from, start, edge.fromDir);
    place(to, end, edge.toDir);
  }
  parts.push('</g>');
}

/** Point au milieu du tracé (moitié de sa longueur). */
function middleOf(points: Position[]): Position {
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    total += Math.abs(points[i + 1].x - points[i].x)
      + Math.abs(points[i + 1].y - points[i].y);
  }
  let remaining = total / 2;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    if (length >= remaining && length > 0) {
      const ratio = remaining / length;
      return {
        x: a.x + (b.x - a.x) * ratio,
        y: a.y + (b.y - a.y) * ratio
      };
    }
    remaining -= length;
  }
  return points[0];
}

// ---------------------------------------------------------------------
// Dessin complet
// ---------------------------------------------------------------------

export interface RenderResult {
  svg: string;
  width: number;
  height: number;
}

/** Options du dessin vivant (l'export n'en passe aucune). */
export interface LiveOptions {
  /** Ids dont les éléments portent data-selected (surlignage CSS
   * côté élément). */
  selected?: ReadonlySet<string>;
  /** Poignées de tracé et bouton « + » d'ajout de membre. */
  handles?: boolean;
  /** Bouton du panneau d'outils des éléments. */
  tools?: boolean;
  /** Zones de clic invisibles (ligne d'entité entière) : le dessin
   * vivant, jamais l'export. */
  hitAreas?: boolean;
}

/**
 * Le contenu SVG du diagramme (sans l'élément <svg> enveloppant).
 * `unknownCount` : nombre de lignes non interprétées, signalées par
 * un repère discret.
 */
/** La légende : un échantillon du trait, puis son libellé. Rien
 * n'y est sélectionnable. */
function renderLegend(pen: Pen, legend: LegendLayout): void {
  const { palette, parts } = pen;
  const { x, y, width, height } = legend.rect;
  parts.push(`<g class="uc-legend" data-legend="">`);
  parts.push(`<rect x="${ x }" y="${ y }" width="${ width }"`
    + ` height="${ height }" rx="3" fill="${ palette.surface }"`
    + ` stroke="${ palette.border }" stroke-width="1"/>`);
  const x1 = x + LEGEND_PAD;
  const x2 = x1 + LEGEND_SAMPLE_W;
  for (const row of legend.rows) {
    const stroke = strokeOf(row.style, palette, false);
    parts.push(`<line x1="${ x1 }" y1="${ row.y }" x2="${ x2 }"`
      + ` y2="${ row.y }" stroke="${ escapeXml(stroke.colour) }"`
      + ` stroke-width="${ stroke.width }"${ stroke.dash }/>`);
    parts.push(`<text x="${ x2 + LEGEND_SAMPLE_GAP }" y="${ row.y + 4 }"`
      + ` font-size="${ LABEL_FONT_SIZE }" fill="${ palette.text }">`
      + `${ escapeXml(row.libelle) }</text>`);
  }
  parts.push('</g>');
}

export function renderDiagram(
  model: ClassModel,
  layout: Layout,
  palette: Palette,
  unknownCount = 0,
  {
    selected = new Set(), handles = false, tools = false,
    hitAreas = false
  }: LiveOptions = {}
): string {
  // marqueur de lien : boîtes, membres et relations portant une
  // reference d'annexe (contrat, annexe.items)
  const hints = new Map<string, string>();
  const collect = (item: { id: string; extend: Record<string, unknown> }) => {
    const hint = referenceOf(item);
    if (hint !== undefined) {
      hints.set(item.id, hint);
    }
  };
  for (const box of model.boxes) {
    collect(box);
    for (const member of box.kind === 'class'
      ? box.members : box.attributes) {
      collect(member);
    }
  }
  for (const relation of model.relations) {
    collect(relation);
  }

  // boîtes dont le contenu appartient au schéma référencé : pas
  // d'ajout de membre (REFERENCE_LOCKED)
  const locked = new Set(model.boxes
    .filter((box) => box.extend.contenu === 'reference')
    .map((box) => box.id));

  const pen: Pen = {
    palette, parts: [], selected, hints, hitAreas, strokeWidth: 1
  };
  pen.parts.push(`<g font-family="${ escapeXml(palette.fontFamily) }">`);

  for (const noteEdge of layout.noteEdges) {
    pen.parts.push(`<polyline points="${ polyline(noteEdge.points) }"`
      + ` fill="none" stroke="${ palette.noteBorder }"`
      + ` stroke-width="1" stroke-dasharray="3 3"/>`);
  }
  for (const edge of layout.edges) {
    renderEdge(pen, edge, model.genre);
  }
  for (const box of layout.boxes.values()) {
    if (box.kind === 'class') {
      renderClassBox(pen, box);
    } else if (box.kind === 'entity') {
      renderEntityBox(pen, box);
    } else {
      renderNoteBox(pen, box);
      continue;
    }
    if (handles || tools) {
      // montrées par CSS au survol de la boîte qui précède, ou quand
      // elle est sélectionnée (sélecteur frère adjacent)
      pen.parts.push('<g class="uc-affordances">');
      if (handles) {
        renderHandle(pen, box);
      }
      if (tools) {
        renderToolsToggle(pen, box);
      }
      if (handles && !locked.has(box.id)) {
        renderAddMember(pen, box);
      }
      pen.parts.push('</g>');
    }
  }
  if (layout.legend !== null) {
    renderLegend(pen, layout.legend);
  }
  if (unknownCount > 0) {
    pen.parts.push(`<text x="4" y="${ layout.height - 4 }"`
      + ` font-size="${ SMALL_FONT_SIZE }" fill="${ palette.muted }"`
      + ` data-unknown-lines="${ unknownCount }">⋯ ${ unknownCount }`
      + ` ligne(s) non interprétée(s), conservée(s)</text>`);
  }
  pen.parts.push('</g>');
  return pen.parts.join('');
}

/** Un SVG complet et autonome (export, vignette). */
export function standaloneSvg(
  model: ClassModel,
  layout: Layout,
  palette: Palette,
  unknownCount = 0
): string {
  const inner = renderDiagram(model, layout, palette, unknownCount);
  return `<svg xmlns="http://www.w3.org/2000/svg"`
    + ` viewBox="0 0 ${ layout.width } ${ layout.height }"`
    + ` width="${ layout.width }" height="${ layout.height }">${
      inner }</svg>`;
}
