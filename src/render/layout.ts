/**
 * Mise en page du diagramme (les deux genres) :
 *
 * - mesure des boîtes (classes à trois compartiments, entités à
 *   table type | nom | clés, notes) ;
 * - placement automatique DÉTERMINISTE en couches des boîtes sans
 *   position (héritage et réalisation orientés vers le haut en genre
 *   class ; côté « un » au-dessus du côté « plusieurs » en genre er),
 *   sans chevauchement, et SANS DÉPLACER les boîtes qui ont déjà une
 *   position (contrat, formats.annexe.positions.stabilite) ;
 * - tracé orthogonal des relations, sans traverser les boîtes.
 */

import type {
  ClassBox, ClassModel, Entity, Note, Position, Relation
} from '../contract/types.ts';
import { genericsToAngles } from '../model/generics.ts';
import { maxLineWidth, type Measure } from './measure.ts';

export const FONT_SIZE = 13;
export const NAME_FONT_SIZE = 14;
export const SMALL_FONT_SIZE = 11;
export const LINE_H = 18;
export const NAME_LINE_H = 22;
export const ANNOTATION_LINE_H = 16;
export const PAD_X = 10;
export const PAD_Y = 6;
export const MIN_BOX_W = 110;
export const NOTE_MAX_W = 220;
/** Espace entre couches et entre boîtes d'une couche. */
export const LAYER_GAP = 56;
export const BOX_GAP = 44;
/** Marge du dessin. */
export const MARGIN = 16;
/** Écart minimal entre un tracé et une boîte qu'il contourne. */
export const ROUTE_CLEARANCE = 12;
/** Taille des marqueurs UML (triangle, losange, flèche). */
export const MARKER_SIZE = 12;

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Une ligne de texte mesurée d'une boîte de classe. */
export interface MemberLineBox {
  id: string;
  text: string;
  italic: boolean;
  underline: boolean;
}

/** Une ligne de la table d'une entité. */
export interface AttributeRow {
  id: string;
  type: string;
  name: string;
  keys: string;
  comment: string | null;
}

export interface BoxLayout {
  id: string;
  rect: Rect;
  kind: 'class' | 'entity' | 'note';
  /** Classe : annotation « interface »… affichée au-dessus du nom. */
  annotation: string | null;
  title: string;
  /** Classe : lignes des deux compartiments. */
  attributes: MemberLineBox[];
  methods: MemberLineBox[];
  /** Entité : lignes de la table, et largeurs de colonnes. */
  rows: AttributeRow[];
  columns: { type: number; name: number; keys: number } | null;
  /** Note : lignes du texte replié. */
  noteLines: string[];
  /** Hauteur de l'en-tête (annotation + titre). */
  headerHeight: number;
  /** true : position venue de l'annexe (jamais déplacée). */
  pinned: boolean;
}

export type Direction = 'up' | 'down' | 'left' | 'right';

export interface EdgeLayout {
  id: string;
  relation: Relation;
  /** Points du tracé orthogonal, du from vers le to. */
  points: Position[];
  /** Direction du tracé en quittant from / en arrivant sur to. */
  fromDir: Direction;
  toDir: Direction;
}

export interface NoteEdgeLayout {
  noteId: string;
  points: Position[];
}

export interface Layout {
  boxes: Map<string, BoxLayout>;
  edges: EdgeLayout[];
  noteEdges: NoteEdgeLayout[];
  width: number;
  height: number;
}

const BR_RE = /<br\s*\/?>/gi;

function fontOf(size: number, family: string, bold = false): string {
  return `${ bold ? '700 ' : '' }${ size }px ${ family }`;
}

/** Membres ou attributs visibles d'une boîte : l'annexe peut en
 * exclure par nom (`items.<id>.proprietes_exclues` — contrat,
 * formats.annexe). Le document les garde, le dessin les masque. */
function visibleOf<T extends { name: string }>(
  members: T[],
  extend: { proprietes_exclues?: unknown }
): T[] {
  const excluded = extend.proprietes_exclues;
  if (!Array.isArray(excluded) || excluded.length === 0) {
    return members;
  }
  const hidden = new Set(
    excluded.filter((name) => typeof name === 'string'));
  return members.filter((member) => !hidden.has(member.name));
}

/** Texte affiché d'un membre de classe (syntaxe UML). */
export function memberDisplayText(member: {
  visibility: string | null;
  kind: string;
  name: string;
  type: string | null;
  parameters: string | null;
}): string {
  const visibility = member.visibility ?? '';
  // génériques à chevrons : List~T~ → List<T> (le texte garde ~T~)
  const type = member.type !== null
    ? ` : ${ genericsToAngles(member.type) }`
    : '';
  if (member.kind === 'method') {
    return `${ visibility }${ member.name }(${
      genericsToAngles(member.parameters ?? '') })${ type }`;
  }
  return `${ visibility }${ member.name }${ type }`;
}

/**
 * Le cadre d'une ligne de membre dans sa boîte (mêmes pas que le
 * dessin, render/svg.ts) — là où se pose le champ d'édition sur
 * place. `memberId` null : la ligne à ajouter, juste sous la boîte.
 * null si le membre n'est pas dessiné (masqué, ou boîte sans lui).
 */
export function memberLineRect(
  box: BoxLayout,
  memberId: string | null
): Rect | null {
  const { x, y, width, height } = box.rect;
  if (memberId === null) {
    return { x, y: y + height, width, height: LINE_H };
  }
  let top = y + box.headerHeight;
  if (box.kind === 'entity') {
    const rank = box.rows.findIndex((row) => row.id === memberId);
    return rank < 0 ? null : {
      x, y: top + PAD_Y / 2 + rank * LINE_H, width, height: LINE_H
    };
  }
  for (const lines of [ box.attributes, box.methods ]) {
    if (lines.length === 0) {
      continue;
    }
    const rank = lines.findIndex((line) => line.id === memberId);
    if (rank >= 0) {
      return { x, y: top + PAD_Y + rank * LINE_H, width, height: LINE_H };
    }
    top += PAD_Y + lines.length * LINE_H + PAD_Y;
  }
  return null;
}

/** Mesure une boîte de classe. */
function measureClassBox(
  box: ClassBox,
  measure: Measure,
  family: string,
  monoFamily: string
): BoxLayout {
  const title = box.generic !== null
    ? `${ box.label }<${ genericsToAngles(box.generic) }>`
    : box.label;
  const annotation = box.annotation !== null
    ? `«${ box.annotation }»`
    : null;
  const attributes: MemberLineBox[] = [];
  const methods: MemberLineBox[] = [];
  for (const member of visibleOf(box.members, box.extend)) {
    const line: MemberLineBox = {
      id: member.id,
      text: memberDisplayText(member),
      italic: member.classifier === 'abstract',
      underline: member.classifier === 'static'
    };
    if (member.kind === 'method') {
      methods.push(line);
    } else {
      attributes.push(line);
    }
  }
  let width = measure(title, fontOf(NAME_FONT_SIZE, family, true));
  if (annotation !== null) {
    width = Math.max(
      width, measure(annotation, fontOf(SMALL_FONT_SIZE, family)));
  }
  for (const line of [ ...attributes, ...methods ]) {
    width = Math.max(width, measure(line.text, fontOf(FONT_SIZE, monoFamily)));
  }
  width = Math.max(MIN_BOX_W, Math.ceil(width) + PAD_X * 2);

  const headerHeight = PAD_Y
    + (annotation !== null ? ANNOTATION_LINE_H : 0)
    + NAME_LINE_H + PAD_Y;
  let height = headerHeight;
  if (attributes.length > 0) {
    height += PAD_Y + attributes.length * LINE_H + PAD_Y;
  }
  if (methods.length > 0) {
    height += PAD_Y + methods.length * LINE_H + PAD_Y;
  }
  return {
    id: box.id,
    rect: { x: 0, y: 0, width, height },
    kind: 'class',
    annotation,
    title,
    attributes,
    methods,
    rows: [],
    columns: null,
    noteLines: [],
    headerHeight,
    pinned: false
  };
}

/** Mesure une boîte d'entité (table type | nom | clés). */
function measureEntityBox(
  entity: Entity,
  measure: Measure,
  family: string,
  monoFamily: string
): BoxLayout {
  const mono = fontOf(FONT_SIZE, monoFamily);
  const rows: AttributeRow[] = visibleOf(
    entity.attributes, entity.extend).map((attribute) => ({
    id: attribute.id,
    type: attribute.type,
    name: attribute.name,
    keys: attribute.keys.join(', '),
    comment: attribute.comment
  }));
  const columns = {
    type: Math.max(0, ...rows.map((row) => measure(row.type, mono))),
    name: Math.max(0, ...rows.map((row) => measure(row.name, mono))),
    keys: Math.max(0, ...rows.map((row) => measure(row.keys, mono)))
  };
  const titleWidth = measure(
    entity.label, fontOf(NAME_FONT_SIZE, family, true));
  const tableWidth = rows.length > 0
    ? columns.type + columns.name + columns.keys + PAD_X * 4
    : 0;
  const width = Math.max(
    MIN_BOX_W, Math.ceil(Math.max(titleWidth + PAD_X * 2, tableWidth)));
  const headerHeight = PAD_Y + NAME_LINE_H + PAD_Y;
  const height = headerHeight
    + (rows.length > 0 ? rows.length * LINE_H + PAD_Y : 0);
  return {
    id: entity.id,
    rect: { x: 0, y: 0, width, height },
    kind: 'entity',
    annotation: null,
    title: entity.label,
    attributes: [],
    methods: [],
    rows,
    columns: {
      type: Math.ceil(columns.type),
      name: Math.ceil(columns.name),
      keys: Math.ceil(columns.keys)
    },
    noteLines: [],
    headerHeight,
    pinned: false
  };
}

/** Mesure une note (texte replié à NOTE_MAX_W). */
function measureNoteBox(
  note: Note,
  measure: Measure,
  family: string
): BoxLayout {
  const font = fontOf(FONT_SIZE, family);
  const lines: string[] = [];
  for (const segment of note.text.split(BR_RE)) {
    const words = segment.split(/\s+/).filter((word) => word !== '');
    let line = '';
    for (const word of words) {
      const candidate = line === '' ? word : `${ line } ${ word }`;
      if (line !== '' && measure(candidate, font) > NOTE_MAX_W) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    lines.push(line);
  }
  const width = Math.max(
    60,
    Math.ceil(maxLineWidth(lines, font, measure)) + PAD_X * 2);
  const height = PAD_Y * 2 + lines.length * LINE_H;
  return {
    id: note.id,
    rect: { x: 0, y: 0, width, height },
    kind: 'note',
    annotation: null,
    title: '',
    attributes: [],
    methods: [],
    rows: [],
    columns: null,
    noteLines: lines,
    headerHeight: 0,
    pinned: false
  };
}

/**
 * Couches déterministes des boîtes sans position : les arêtes
 * « vers le haut » (héritage / réalisation en class, côté « un » en
 * er) poussent leur cible au-dessus ; le reste suit l'ordre de
 * déclaration.
 */
function assignLayers(
  ids: string[],
  upEdges: Array<{ below: string; above: string }>
): Map<string, number> {
  const layerOf = new Map<string, number>();
  for (const id of ids) {
    layerOf.set(id, 0);
  }
  // point fixe : la cible d'une arête « up » est au moins une couche
  // au-dessus (= indice plus petit n'existe pas : on pousse le bas
  // vers le bas). Borné pour couper les cycles.
  for (let pass = 0; pass < ids.length + 1; pass++) {
    let moved = false;
    for (const { below, above } of upEdges) {
      const aboveLayer = layerOf.get(above);
      const belowLayer = layerOf.get(below);
      if (aboveLayer === undefined || belowLayer === undefined) {
        continue;
      }
      if (belowLayer <= aboveLayer) {
        layerOf.set(below, aboveLayer + 1);
        moved = true;
      }
    }
    if (!moved) {
      break;
    }
  }
  return layerOf;
}

/** Les arêtes qui orientent les couches. */
function upEdgesOf(model: ClassModel): Array<{
  below: string; above: string;
}> {
  const edges: Array<{ below: string; above: string }> = [];
  for (const relation of model.relations) {
    if (relation.from === relation.to) {
      continue;
    }
    if (model.genre === 'class') {
      // héritage et réalisation orientés vers le haut
      if (relation.type_class === 'inheritance'
        || relation.type_class === 'realization') {
        edges.push({ below: relation.from, above: relation.to });
      } else if (relation.type_class === 'composition'
        || relation.type_class === 'aggregation') {
        // le tout au-dessus de la partie, quand c'est possible
        edges.push({ below: relation.to, above: relation.from });
      }
    } else {
      // er : côté « un » au-dessus du côté « plusieurs »
      const from = relation.cardinality_er?.from;
      const to = relation.cardinality_er?.to;
      const one = (card: string | undefined) =>
        card === 'exactly-one' || card === 'zero-or-one';
      const many = (card: string | undefined) =>
        card === 'zero-or-more' || card === 'one-or-more';
      if (one(from) && many(to)) {
        edges.push({ below: relation.to, above: relation.from });
      } else if (many(from) && one(to)) {
        edges.push({ below: relation.from, above: relation.to });
      }
    }
  }
  return edges;
}

function intersects(a: Rect, b: Rect, gap: number): boolean {
  return a.x < b.x + b.width + gap
    && b.x < a.x + a.width + gap
    && a.y < b.y + b.height + gap
    && b.y < a.y + a.height + gap;
}

/**
 * Mise en page complète. `positions` : les positions effectives
 * (annexe ou mémoire) ; une boîte absente de `positions` est placée
 * automatiquement, sans déplacer les autres. Rend aussi les
 * positions calculées, à mémoriser par l'appelant.
 */
export function layoutDiagram(
  model: ClassModel,
  positions: Map<string, Position>,
  measure: Measure,
  family: string,
  monoFamily: string
): { layout: Layout; computed: Map<string, Position> } {
  const boxes = new Map<string, BoxLayout>();
  for (const box of model.boxes) {
    boxes.set(box.id, box.kind === 'class'
      ? measureClassBox(box, measure, family, monoFamily)
      : measureEntityBox(box, measure, family, monoFamily));
  }
  for (const note of model.notes) {
    boxes.set(note.id, measureNoteBox(note, measure, family));
  }

  const computed = new Map<string, Position>();
  const placed: Rect[] = [];
  const unplaced: string[] = [];
  // une position négative reste telle quelle dans l'annexe ; comme le
  // viewBox part de 0,0, tout le dessin glisse d'autant du côté opposé
  // à l'affichage : pousser une boîte contre le bord haut ou gauche
  // pousse le reste du diagramme au lieu de bloquer
  let shiftX = 0;
  let shiftY = 0;
  for (const id of boxes.keys()) {
    const position = positions.get(id);
    if (position !== undefined) {
      shiftX = Math.max(shiftX, -position.x);
      shiftY = Math.max(shiftY, -position.y);
    }
  }
  for (const [ id, box ] of boxes) {
    const position = positions.get(id);
    if (position !== undefined) {
      box.rect.x = position.x + shiftX;
      box.rect.y = position.y + shiftY;
      box.pinned = true;
      placed.push(box.rect);
    } else {
      unplaced.push(id);
    }
  }

  if (unplaced.length > 0) {
    // 1. couches sur les boîtes à placer (les notes suivent leur
    //    cible, une note générale va en dernière couche)
    const noteTarget = new Map<string, string | null>();
    for (const note of model.notes) {
      noteTarget.set(note.id, note.for);
    }
    const boxIds = unplaced.filter((id) => !noteTarget.has(id));
    const layerOf = assignLayers(boxIds, upEdgesOf(model)
      .filter(({ below, above }) =>
        boxIds.includes(below) && boxIds.includes(above)));

    let maxLayer = 0;
    for (const layer of layerOf.values()) {
      maxLayer = Math.max(maxLayer, layer);
    }
    for (const id of unplaced) {
      const target = noteTarget.get(id);
      if (target === undefined) {
        continue; // une boîte, déjà en couche
      }
      // une note : couche de sa cible, sinon après la dernière
      const targetLayer = target !== null ? layerOf.get(target) : undefined;
      layerOf.set(id, targetLayer !== undefined
        ? targetLayer
        : maxLayer + 1);
    }

    // 2. rangées : ordre de déclaration dans chaque couche
    const layers: string[][] = [];
    for (const id of unplaced) {
      const layer = layerOf.get(id) ?? 0;
      while (layers.length <= layer) {
        layers.push([]);
      }
      layers[layer].push(id);
    }

    // 3. position de départ du groupe automatique : sous les boîtes
    //    déjà placées (jamais déplacées), sinon la marge
    let startY = MARGIN;
    if (placed.length > 0) {
      for (const rect of placed) {
        startY = Math.max(startY, rect.y + rect.height + LAYER_GAP);
      }
    }

    // 4. placement : couches centrées sur la plus large
    const rowWidths = layers.map((row) => row.reduce(
      (total, id) => total + boxes.get(id)!.rect.width, 0)
      + Math.max(0, row.length - 1) * BOX_GAP);
    const widest = Math.max(0, ...rowWidths);
    let y = startY;
    for (let i = 0; i < layers.length; i++) {
      const row = layers[i];
      if (row.length === 0) {
        continue;
      }
      let x = MARGIN + Math.floor((widest - rowWidths[i]) / 2);
      let rowHeight = 0;
      for (const id of row) {
        const box = boxes.get(id)!;
        box.rect.x = x;
        box.rect.y = y;
        computed.set(id, { x, y });
        x += box.rect.width + BOX_GAP;
        rowHeight = Math.max(rowHeight, box.rect.height);
      }
      y += rowHeight + LAYER_GAP;
    }
  }

  // tracés
  const rects = [ ...boxes.values() ].map((box) => box.rect);
  const edges: EdgeLayout[] = [];
  for (const relation of model.relations) {
    const from = boxes.get(relation.from);
    const to = boxes.get(relation.to);
    if (from === undefined || to === undefined) {
      continue;
    }
    edges.push({
      id: relation.id,
      relation,
      ...routePoints(from.rect, to.rect, rects)
    });
  }
  const noteEdges: NoteEdgeLayout[] = [];
  for (const note of model.notes) {
    if (note.for === null) {
      continue;
    }
    const from = boxes.get(note.id);
    const to = boxes.get(note.for);
    if (from === undefined || to === undefined) {
      continue;
    }
    noteEdges.push({
      noteId: note.id,
      points: routePoints(from.rect, to.rect, rects).points
    });
  }

  // encombrement
  let width = 0;
  let height = 0;
  for (const box of boxes.values()) {
    width = Math.max(width, box.rect.x + box.rect.width);
    height = Math.max(height, box.rect.y + box.rect.height);
  }
  for (const edge of edges) {
    for (const point of edge.points) {
      width = Math.max(width, point.x);
      height = Math.max(height, point.y);
    }
  }
  return {
    layout: {
      boxes,
      edges,
      noteEdges,
      width: Math.ceil(width + MARGIN),
      height: Math.ceil(height + MARGIN)
    },
    computed
  };
}

/** Centre d'un côté d'un rectangle. */
function sidePoint(rect: Rect, side: Direction): Position {
  switch (side) {
    case 'up':
      return { x: rect.x + rect.width / 2, y: rect.y };
    case 'down':
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height };
    case 'left':
      return { x: rect.x, y: rect.y + rect.height / 2 };
    case 'right':
      return { x: rect.x + rect.width, y: rect.y + rect.height / 2 };
  }
}

/** true si le segment orthogonal [a, b] traverse `rect` (gonflé). */
function segmentHits(a: Position, b: Position, rect: Rect): boolean {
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

/** Nombre de boîtes traversées par un tracé (extrémités exclues). */
function routeCost(
  points: Position[],
  rects: Rect[],
  fromRect: Rect,
  toRect: Rect
): number {
  let cost = 0;
  for (const rect of rects) {
    if (rect === fromRect || rect === toRect) {
      continue;
    }
    for (let i = 0; i < points.length - 1; i++) {
      if (segmentHits(points[i], points[i + 1], rect)) {
        cost++;
        break;
      }
    }
  }
  return cost;
}

/** Simplifie un tracé : points doublons et coudes plats retirés. */
function simplify(points: Position[]): Position[] {
  const out: Position[] = [];
  for (const point of points) {
    const last = out[out.length - 1];
    if (last !== undefined && last.x === point.x && last.y === point.y) {
      continue;
    }
    out.push({ x: point.x, y: point.y });
    while (out.length >= 3) {
      const [ a, b, c ] = out.slice(-3);
      const flat = (a.x === b.x && b.x === c.x)
        || (a.y === b.y && b.y === c.y);
      if (!flat) {
        break;
      }
      out.splice(out.length - 2, 1);
    }
  }
  return out;
}

function directionOf(a: Position, b: Position): Direction {
  if (a.x === b.x) {
    return b.y > a.y ? 'down' : 'up';
  }
  return b.x > a.x ? 'right' : 'left';
}

/**
 * Tracé orthogonal : essaie les gabarits V-H-V et H-V-H avec
 * plusieurs positions du segment médian et garde le premier sans
 * traversée de boîte (sinon celui qui en traverse le moins).
 * Déterministe. Un tracé réflexif boucle sur le côté droit de la
 * boîte. `fromDir` : direction de départ ; `toDir` : direction
 * SORTANTE à l'arrivée (du point d'arrivée vers le coude précédent),
 * celle qu'utilise le dessin des marqueurs.
 */
function routePoints(
  fromRect: Rect,
  toRect: Rect,
  rects: Rect[]
): { points: Position[]; fromDir: Direction; toDir: Direction } {
  if (fromRect === toRect) {
    const start = {
      x: fromRect.x + fromRect.width,
      y: fromRect.y + Math.min(24, fromRect.height / 3)
    };
    const end = {
      x: fromRect.x + fromRect.width,
      y: fromRect.y + Math.min(48, fromRect.height / 3 * 2)
    };
    const out = fromRect.x + fromRect.width + 36;
    return {
      points: [
        start,
        { x: out, y: start.y },
        { x: out, y: end.y },
        end
      ],
      fromDir: 'right',
      toDir: 'right'
    };
  }

  const candidates: Position[][] = [];

  const candidatesPush = (points: Position[]) => {
    candidates.push(points);
  };
  const addVHV = (midY: number) => {
    const fromSide: Direction =
      midY >= fromRect.y + fromRect.height ? 'down' : 'up';
    const toSide: Direction =
      midY >= toRect.y + toRect.height ? 'down' : 'up';
    const a = sidePoint(fromRect, fromSide);
    const b = sidePoint(toRect, toSide);
    candidatesPush(simplify([
      a, { x: a.x, y: midY }, { x: b.x, y: midY }, b
    ]));
  };
  const addHVH = (midX: number) => {
    const fromSide: Direction =
      midX >= fromRect.x + fromRect.width ? 'right' : 'left';
    const toSide: Direction =
      midX >= toRect.x + toRect.width ? 'right' : 'left';
    const a = sidePoint(fromRect, fromSide);
    const b = sidePoint(toRect, toSide);
    candidatesPush(simplify([
      a, { x: midX, y: a.y }, { x: midX, y: b.y }, b
    ]));
  };

  const fromBottom = fromRect.y + fromRect.height;
  const toBottom = toRect.y + toRect.height;
  const fromRightX = fromRect.x + fromRect.width;
  const toRightX = toRect.x + toRect.width;

  // V-H-V : entre les deux boîtes, puis en s'écartant pas à pas
  const vGapMid = fromBottom <= toRect.y
    ? (fromBottom + toRect.y) / 2
    : toBottom <= fromRect.y
      ? (toBottom + fromRect.y) / 2
      : Math.max(fromBottom, toBottom) + ROUTE_CLEARANCE * 2;
  addVHV(Math.round(vGapMid));
  for (let step = 1; step <= 6; step++) {
    addVHV(Math.round(vGapMid + step * LAYER_GAP / 2));
    addVHV(Math.round(vGapMid - step * LAYER_GAP / 2));
  }
  // H-V-H
  const hGapMid = fromRightX <= toRect.x
    ? (fromRightX + toRect.x) / 2
    : toRightX <= fromRect.x
      ? (toRightX + fromRect.x) / 2
      : Math.max(fromRightX, toRightX) + ROUTE_CLEARANCE * 2;
  addHVH(Math.round(hGapMid));
  for (let step = 1; step <= 6; step++) {
    addHVH(Math.round(hGapMid + step * BOX_GAP / 2));
    addHVH(Math.round(hGapMid - step * BOX_GAP / 2));
  }

  let best = candidates[0];
  let bestCost = Infinity;
  for (const candidate of candidates) {
    if (candidate.length < 2) {
      continue;
    }
    const cost = routeCost(candidate, rects, fromRect, toRect)
      // léger biais pour les tracés courts, à coût de traversée égal
      + pathLength(candidate) / 100000;
    if (cost < bestCost) {
      best = candidate;
      bestCost = cost;
    }
    if (cost < 1) {
      break;
    }
  }
  return {
    points: best,
    fromDir: directionOf(best[0], best[1]),
    toDir: directionOf(best[best.length - 1], best[best.length - 2])
  };
}

function pathLength(points: Position[]): number {
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    total += Math.abs(points[i + 1].x - points[i].x)
      + Math.abs(points[i + 1].y - points[i].y);
  }
  return total;
}

export { intersects };
