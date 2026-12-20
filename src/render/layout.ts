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
 * - tracé orthogonal des relations, sans traverser les boîtes ; les
 *   extrémités qui partagent un côté de boîte y sont réparties, les
 *   couloirs confondus écartés, les libellés posés là où ils ne
 *   recouvrent rien ; une boucle réflexive a sa place réservée à côté
 *   de sa boîte.
 */

import type {
  ClassBox, ClassModel, Entity, Note, Position, Relation
} from '../contract/types.ts';
import { genericsToAngles } from '../model/generics.ts';
import { maxLineWidth, type Measure } from './measure.ts';
import { referenceOf } from './reference.ts';
import { parseLegend, type RelationStyle } from './style.ts';

export const FONT_SIZE = 13;
export const NAME_FONT_SIZE = 14;
export const SMALL_FONT_SIZE = 11;
export const LINE_H = 18;
export const NAME_LINE_H = 22;
export const ANNOTATION_LINE_H = 16;
export const PAD_X = 10;
export const PAD_Y = 6;
export const MIN_BOX_W = 110;
/** Marge de chaque côté de la première ligne d'en-tête d'une boîte
 * portant une référence : son pictogramme (render/svg.ts, centré à
 * 10 px du coin, rayon 6,5) tient à gauche sans que le texte centré
 * le recouvre. */
export const REFERENCE_PAD_X = 22;
/** Taille des libellés de relation. */
export const LABEL_FONT_SIZE = SMALL_FONT_SIZE + 1;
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
/** Légende (annexe, diagram.legende) : écart au contenu au-dessus,
 * marge intérieure, hauteur d'une ligne, longueur de l'échantillon de
 * trait et écart entre l'échantillon et son libellé. */
export const LEGEND_GAP = 24;
export const LEGEND_PAD = 8;
export const LEGEND_ROW_H = 18;
export const LEGEND_SAMPLE_W = 28;
export const LEGEND_SAMPLE_GAP = 8;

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

/** Place du libellé d'une relation. */
export interface LabelLayout {
  /** Ancre du texte (x selon `anchor`, y sur la ligne de base). */
  x: number;
  y: number;
  anchor: 'start' | 'middle' | 'end';
  /** Encombrement du texte. */
  rect: Rect;
}

export interface EdgeLayout {
  id: string;
  relation: Relation;
  /** Points du tracé orthogonal, du from vers le to. */
  points: Position[];
  /** Direction du tracé en quittant from / en arrivant sur to. */
  fromDir: Direction;
  toDir: Direction;
  /** Le libellé, posé sans recouvrir une boîte ni un autre libellé
   * quand c'est possible ; null sans libellé. */
  label: LabelLayout | null;
}

export interface NoteEdgeLayout {
  noteId: string;
  points: Position[];
}

/** Une ligne de la légende : `y` est le milieu de la ligne. */
export interface LegendRowLayout {
  libelle: string;
  style: RelationStyle;
  y: number;
}

/** La légende, encadrée sous le contenu, en bas à gauche. */
export interface LegendLayout {
  rect: Rect;
  rows: LegendRowLayout[];
}

export interface Layout {
  boxes: Map<string, BoxLayout>;
  edges: EdgeLayout[];
  noteEdges: NoteEdgeLayout[];
  /** null : pas de légende dans l'annexe. */
  legend: LegendLayout | null;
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
  const titleWidth = measure(title, fontOf(NAME_FONT_SIZE, family, true));
  const annotationWidth = annotation !== null
    ? measure(annotation, fontOf(SMALL_FONT_SIZE, family))
    : 0;
  let width = Math.max(titleWidth, annotationWidth);
  for (const line of [ ...attributes, ...methods ]) {
    width = Math.max(width, measure(line.text, fontOf(FONT_SIZE, monoFamily)));
  }
  width = Math.max(MIN_BOX_W, Math.ceil(width) + PAD_X * 2);
  if (referenceOf(box) !== undefined) {
    // la première ligne de l'en-tête est à hauteur du pictogramme
    const first = annotation !== null ? annotationWidth : titleWidth;
    width = Math.max(width, Math.ceil(first) + REFERENCE_PAD_X * 2);
  }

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
  // le titre est à hauteur du pictogramme de référence
  const titlePad = referenceOf(entity) !== undefined
    ? REFERENCE_PAD_X
    : PAD_X;
  const width = Math.max(
    MIN_BOX_W, Math.ceil(Math.max(titleWidth + titlePad * 2, tableWidth)));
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

  // boucles réflexives : leur côté, et la place qu'elles demandent
  // à côté de leur boîte (tracé et libellé)
  const loops = planLoops(model, measure, family);
  const room = loopRoom(loops);
  const roomOf = (id: string) => room.get(id) ?? { left: 0, right: 0 };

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

    // 4. placement : couches centrées sur la plus large ; l'écart
    //    entre deux boîtes laisse la place des boucles réflexives
    //    (le tracé et son libellé) qui en sortent de ce côté
    const gapBetween = (left: string, right: string) => Math.max(
      BOX_GAP, roomOf(left).right + roomOf(right).left);
    const rowWidths = layers.map((row) => row.reduce(
      (total, id, rank) => total + boxes.get(id)!.rect.width
        + (rank > 0 ? gapBetween(row[rank - 1], id) : 0), 0)
      + (row.length > 0
        ? roomOf(row[0]).left + roomOf(row[row.length - 1]).right
        : 0));
    const widest = Math.max(0, ...rowWidths);
    // l'écart sous chaque rangée : plus grand là où passe un faisceau
    // (a58bd4df), pour les couloirs et leurs libellés — en Z entre deux
    // rangées voisines, en U sous une rangée. Les couloirs d'un faisceau
    // côtoient ceux des autres relations qui passent par cet écart
    // (entre deux boîtes de la rangée, ou vers la rangée suivante) :
    // toutes comptent.
    const through = layers.map(() => 0);
    for (const relation of model.relations) {
      const layerA = layerOf.get(relation.from);
      const layerB = layerOf.get(relation.to);
      if (relation.from !== relation.to && layerA !== undefined
        && layerB !== undefined && Math.abs(layerA - layerB) <= 1) {
        through[Math.min(layerA, layerB)]++;
      }
    }
    const gapAfter = layers.map(() => LAYER_GAP);
    for (const { a, b } of bundlesOf(model)) {
      const layerA = layerOf.get(a);
      const layerB = layerOf.get(b);
      if (layerA === undefined || layerB === undefined) {
        continue;
      }
      const upper = Math.min(layerA, layerB);
      if (layerA === layerB) {
        gapAfter[upper] = Math.max(gapAfter[upper],
          bundleDepth(through[upper]));
      } else if (Math.abs(layerA - layerB) === 1) {
        gapAfter[upper] = Math.max(gapAfter[upper],
          bundleGap(through[upper]));
      }
    }
    let y = startY;
    for (let i = 0; i < layers.length; i++) {
      const row = layers[i];
      if (row.length === 0) {
        continue;
      }
      let x = MARGIN + Math.floor((widest - rowWidths[i]) / 2)
        + roomOf(row[0]).left;
      let rowHeight = 0;
      for (let rank = 0; rank < row.length; rank++) {
        const id = row[rank];
        const box = boxes.get(id)!;
        box.rect.x = x;
        box.rect.y = y;
        computed.set(id, { x, y });
        x += box.rect.width
          + (rank + 1 < row.length ? gapBetween(id, row[rank + 1]) : 0);
        rowHeight = Math.max(rowHeight, box.rect.height);
      }
      y += rowHeight + gapAfter[i];
    }
  }

  // tracés
  const rects = [ ...boxes.values() ].map((box) => box.rect);
  const edges = routeEdges(model, boxes, loops, measure, family);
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
    if (edge.label !== null) {
      // le pictogramme de référence se pose sous le libellé
      const below = referenceOf(edge.relation) !== undefined
        ? edge.label.y + 22
        : edge.label.rect.y + edge.label.rect.height;
      width = Math.max(width, edge.label.rect.x + edge.label.rect.width);
      height = Math.max(height, below);
    }
  }

  // légende : sous tout le reste, elle ne recouvre rien
  const legend = layoutLegend(model, measure, family,
    height === 0 ? MARGIN : height + LEGEND_GAP);
  if (legend !== null) {
    width = Math.max(width, legend.rect.x + legend.rect.width);
    height = legend.rect.y + legend.rect.height;
  }
  return {
    layout: {
      boxes,
      edges,
      noteEdges,
      legend,
      width: Math.ceil(width + MARGIN),
      height: Math.ceil(height + MARGIN)
    },
    computed
  };
}

/** La légende de l'annexe, encadrée, son coin haut-gauche en
 * (MARGIN, top) ; null s'il n'y en a pas. */
function layoutLegend(
  model: ClassModel,
  measure: Measure,
  family: string,
  top: number
): LegendLayout | null {
  const entries = parseLegend(model.extend);
  if (entries.length === 0) {
    return null;
  }
  const font = fontOf(LABEL_FONT_SIZE, family);
  const textWidth = Math.max(...entries.map((entry) =>
    measure(entry.libelle, font)));
  const rows = entries.map((entry, index) => ({
    libelle: entry.libelle,
    style: entry.style,
    y: top + LEGEND_PAD + index * LEGEND_ROW_H + LEGEND_ROW_H / 2
  }));
  return {
    rect: {
      x: MARGIN,
      y: top,
      width: Math.ceil(LEGEND_PAD * 2 + LEGEND_SAMPLE_W + LEGEND_SAMPLE_GAP
        + textWidth),
      height: LEGEND_PAD * 2 + entries.length * LEGEND_ROW_H
    },
    rows
  };
}

// ---------------------------------------------------------------------
// Tracés des relations : boucles, points d'attache, couloirs, libellés
// ---------------------------------------------------------------------

/** Écart entre le bord d'une boîte et le tracé de sa boucle. */
const LOOP_OUT = 36;
/** Écart entre la boucle et son libellé. */
const LOOP_LABEL_GAP = 4;
/** Espace gardé entre le libellé d'une boucle et la boîte voisine. */
const LOOP_CLEARANCE = 8;
/** Pas vertical entre deux boucles d'un même côté de boîte. */
const LOOP_STEP = 28;
/** Pas entre deux points d'attache d'un même côté de boîte. */
const PORT_GAP = 16;
/** Pas entre deux couloirs parallèles. */
const LANE_GAP = 8;
/** En deçà, deux segments parallèles se confondent à l'œil. */
const LANE_MIN = 6;
/** Au-delà de ce nombre de segments confondus, le couloir est trop
 * chargé pour être réparti (et le calcul trop long pendant un
 * glisser) : ses tracés restent tels quels. */
const LANE_GROUP_MAX = 12;
/** Hauteur d'un libellé de relation, et sa part au-dessus de la
 * ligne de base. */
const LABEL_H = 14;
const LABEL_ASCENT = 11;

// Faisceaux (a58bd4df) : au moins BUNDLE_MIN relations entre les deux
// mêmes boîtes, dont l'une au moins a un libellé. Côte à côte à 16 px,
// leurs tracés ne laissent aucune place libre aux libellés du milieu :
// chaque tracé reçoit un couloir horizontal à lui, et deux couloirs
// voisins sont écartés de quoi poser un libellé entre eux.
/** Nombre de relations entre deux mêmes boîtes qui fait un faisceau.
 * À deux, chaque libellé se pose d'un côté du faisceau. */
const BUNDLE_MIN = 3;
/** Pas entre deux couloirs d'un faisceau : un libellé posé contre un
 * couloir ne touche pas le couloir voisin (halo compris). */
const BUNDLE_LANE_GAP = 20;
/** Entre une boîte et le couloir le plus proche d'un faisceau : le
 * marqueur d'extrémité, puis le libellé posé contre le couloir, qui
 * ne le recouvre pas. */
const BUNDLE_CLEAR = MARKER_SIZE + LABEL_H + 4;

/** L'écart vertical que demandent `count` couloirs, dont ceux d'un
 * faisceau en Z, entre une boîte et celle placée sous elle. */
function bundleGap(count: number): number {
  return 2 * BUNDLE_CLEAR + (count - 1) * BUNDLE_LANE_GAP;
}

/** La place que demandent, sous une rangée, `count` couloirs dont ceux
 * d'un faisceau en U entre deux boîtes de la rangée, leurs libellés
 * compris, avant la rangée suivante. */
function bundleDepth(count: number): number {
  return BUNDLE_CLEAR + LANE_GAP + (count - 1) * BUNDLE_LANE_GAP
    + LABEL_H + 4 + ROUTE_CLEARANCE;
}

/** Clé de la paire de boîtes d'une relation qui peut faire partie
 * d'un faisceau ; null pour une boucle ou une flèche d'héritage (elles
 * se rejoignent en un triangle commun). */
function bundleKeyOf(relation: Relation, genre: 'class' | 'er'): string | null {
  if (relation.from === relation.to) {
    return null;
  }
  if (genre === 'class' && (relation.type_class === 'inheritance'
    || relation.type_class === 'realization')) {
    return null;
  }
  return relation.from < relation.to
    ? `${ relation.from }\u0000${ relation.to }`
    : `${ relation.to }\u0000${ relation.from }`;
}

/** Les faisceaux d'un modèle : leurs deux boîtes. */
function bundlesOf(model: ClassModel): Array<{ a: string; b: string }> {
  const pairs = new Map<string, Relation[]>();
  for (const relation of model.relations) {
    const key = bundleKeyOf(relation, model.genre);
    if (key !== null) {
      const list = pairs.get(key);
      if (list === undefined) {
        pairs.set(key, [ relation ]);
      } else {
        list.push(relation);
      }
    }
  }
  return [ ...pairs.values() ]
    .filter((relations) => relations.length >= BUNDLE_MIN
      && relations.some((relation) => relation.label !== ''))
    .map((relations) => ({ a: relations[0].from, b: relations[0].to }));
}

/** Un faisceau parmi les tracés : ses tracés (indices) et la largeur
 * de son plus long libellé. */
interface Bundle {
  edges: number[];
  widest: number;
}

/** Le faisceau de chaque tracé (indice), undefined hors faisceau. */
function bundlesAmong(
  edges: EdgeLayout[],
  genre: 'class' | 'er',
  measure: Measure,
  family: string
): Array<Bundle | undefined> {
  const font = fontOf(LABEL_FONT_SIZE, family);
  const pairs = new Map<string, number[]>();
  edges.forEach((edge, index) => {
    const key = bundleKeyOf(edge.relation, genre);
    if (key !== null) {
      const list = pairs.get(key);
      if (list === undefined) {
        pairs.set(key, [ index ]);
      } else {
        list.push(index);
      }
    }
  });
  const of = new Array<Bundle | undefined>(edges.length).fill(undefined);
  for (const members of pairs.values()) {
    const labels = members.map((index) => edges[index].relation.label);
    if (members.length < BUNDLE_MIN || labels.every((text) => text === '')) {
      continue;
    }
    const bundle: Bundle = {
      edges: members,
      widest: Math.max(...labels.map((text) => text === ''
        ? 0
        : Math.ceil(measure(text, font))))
    };
    for (const index of members) {
      of[index] = bundle;
    }
  }
  return of;
}

interface LoopPlan {
  box: string;
  side: 'left' | 'right';
  slot: number;
  labelWidth: number;
}

/** Les boucles réflexives : la première à droite de sa boîte, la
 * suivante à gauche, puis empilées plus bas de chaque côté. */
function planLoops(
  model: ClassModel,
  measure: Measure,
  family: string
): Map<string, LoopPlan> {
  const plans = new Map<string, LoopPlan>();
  const count = new Map<string, number>();
  const font = fontOf(LABEL_FONT_SIZE, family);
  for (const relation of model.relations) {
    if (relation.from !== relation.to) {
      continue;
    }
    const rank = count.get(relation.from) ?? 0;
    count.set(relation.from, rank + 1);
    plans.set(relation.id, {
      box: relation.from,
      side: rank % 2 === 0 ? 'right' : 'left',
      slot: Math.floor(rank / 2),
      labelWidth: relation.label !== ''
        ? Math.ceil(measure(relation.label, font))
        : 0
    });
  }
  return plans;
}

/** La largeur qu'occupe une boucle à côté de sa boîte : le tracé,
 * son libellé, et un peu d'air avant la boîte voisine. */
function loopReach(plan: LoopPlan): number {
  return LOOP_OUT
    + (plan.labelWidth > 0 ? LOOP_LABEL_GAP + plan.labelWidth : 0)
    + LOOP_CLEARANCE;
}

/** La place à réserver à gauche et à droite de chaque boîte qui a
 * des boucles. */
function loopRoom(
  plans: Map<string, LoopPlan>
): Map<string, { left: number; right: number }> {
  const room = new Map<string, { left: number; right: number }>();
  for (const plan of plans.values()) {
    const entry = room.get(plan.box) ?? { left: 0, right: 0 };
    entry[plan.side] = Math.max(entry[plan.side], loopReach(plan));
    room.set(plan.box, entry);
  }
  return room;
}

/** La zone qu'occupe une boucle d'un côté de sa boîte. */
function loopRegion(rect: Rect, side: 'left' | 'right', plan: LoopPlan): Rect {
  const reach = loopReach(plan);
  return {
    x: side === 'right' ? rect.x + rect.width : rect.x - reach,
    y: rect.y,
    width: reach,
    height: rect.height
  };
}

/** Tracé d'une boucle réflexive sur un côté de sa boîte. */
function loopPoints(
  rect: Rect,
  side: 'left' | 'right',
  slot: number
): Position[] {
  const limit = rect.y + rect.height - 2;
  const startY = Math.min(
    rect.y + Math.min(24, rect.height / 3) + slot * LOOP_STEP, limit);
  const endY = Math.min(
    rect.y + Math.min(48, rect.height / 3 * 2) + slot * LOOP_STEP, limit);
  const edgeX = side === 'right' ? rect.x + rect.width : rect.x;
  const out = side === 'right' ? edgeX + LOOP_OUT : edgeX - LOOP_OUT;
  return [
    { x: edgeX, y: startY },
    { x: out, y: startY },
    { x: out, y: endY },
    { x: edgeX, y: endY }
  ];
}

/** Clé commune aux relations d'héritage (ou de réalisation) vers une
 * même boîte : leurs flèches se rejoignent en un seul triangle, comme
 * le veut l'usage UML ; null pour les autres relations. */
function treeKeyOf(edge: EdgeLayout, genre: 'class' | 'er'): string | null {
  const type = edge.relation.type_class;
  return genre === 'class'
    && (type === 'inheritance' || type === 'realization')
    ? `${ edge.relation.to }|${ type }`
    : null;
}

function unitOf(direction: Direction): Position {
  switch (direction) {
    case 'up': return { x: 0, y: -1 };
    case 'down': return { x: 0, y: 1 };
    case 'left': return { x: -1, y: 0 };
    case 'right': return { x: 1, y: 0 };
  }
}

// Cardinalités du genre class (ec74ab86) : centrées un peu le long du
// tracé et un peu de côté, du côté où tombe le point d'attache de rang
// précédent quand plusieurs tracés quittent un même côté de boîte
// (spreadPorts). L'écart entre deux points d'attache leur fait la
// place.
/** Centre d'une cardinalité : distance le long du tracé, et de côté. */
const CARD_ALONG = 14;
const CARD_SIDE = 10;
/** Hauteur du cadre d'une cardinalité (une ligne en SMALL_FONT_SIZE). */
const CARD_H = 14;
/** Air entre une cardinalité et le tracé voisin, halo compris. */
const CARD_CLEAR = 2;
/** Demi-largeur d'une flèche ou d'un losange d'extrémité (render/svg.ts).
 * Une cardinalité, centrée à CARD_ALONG du bout, est à hauteur du
 * marqueur du tracé voisin : elle doit aussi l'éviter. */
const MARKER_HALF = 7;

/**
 * Point d'ancrage (centre) d'une cardinalité du genre class, près de
 * l'extrémité `at` d'un tracé qui en part dans la direction `dir` :
 * un peu le long du tracé, un peu de côté.
 */
export function cardinalityPoint(at: Position, dir: Direction): Position {
  const v = unitOf(dir);
  return {
    x: at.x + v.x * CARD_ALONG - v.y * CARD_SIDE,
    y: at.y + v.y * CARD_ALONG + v.x * CARD_SIDE
  };
}

/**
 * Écart entre deux points d'attache voisins d'un même côté de boîte,
 * le long de l'axe `axis` du côté : `card` est la largeur de la
 * cardinalité du point de rang r (0 sans cardinalité), posée entre son
 * tracé et celui du rang r − 1, et `previous` celle du rang r − 1,
 * posée de l'autre côté de son tracé. Sans cardinalité, PORT_GAP.
 * Sinon, la cardinalité du rang r tient entre les deux tracés : elle
 * ne touche ni le tracé voisin ni son marqueur, ni la cardinalité
 * voisine, et elle reste plus près de son tracé que du voisin.
 */
function portGap(axis: 'x' | 'y', card: number, previous: number): number {
  // étendue d'une cardinalité le long du côté
  const across = (width: number) => axis === 'x' ? width : CARD_H;
  // ce qui dépasse du tracé du rang r − 1 vers le rang r
  const spill = previous > 0
    ? Math.max(0, across(previous) / 2 - CARD_SIDE)
    : 0;
  let gap = Math.max(PORT_GAP,
    spill > 0 ? spill + CARD_CLEAR + MARKER_HALF : 0);
  if (card > 0) {
    // bords proche et lointain de la cardinalité, comptés depuis son
    // tracé vers le rang r − 1
    const near = CARD_SIDE - across(card) / 2;
    const far = CARD_SIDE + across(card) / 2;
    gap = Math.max(gap,
      far + CARD_CLEAR + MARKER_HALF,
      far + Math.max(0, near) + CARD_CLEAR,
      far + spill + CARD_CLEAR);
  }
  return Math.ceil(gap);
}

/** true si `point` est sur le côté `side` de `rect`. */
function onSide(point: Position, rect: Rect, side: Direction): boolean {
  const withinX = point.x >= rect.x && point.x <= rect.x + rect.width;
  const withinY = point.y >= rect.y && point.y <= rect.y + rect.height;
  switch (side) {
    case 'up': return point.y === rect.y && withinX;
    case 'down': return point.y === rect.y + rect.height && withinX;
    case 'left': return point.x === rect.x && withinY;
    case 'right': return point.x === rect.x + rect.width && withinY;
  }
}

function withAxis(point: Position, axis: 'x' | 'y', value: number): Position {
  return axis === 'x' ? { x: value, y: point.y } : { x: point.x, y: value };
}

/**
 * Tous les tracés des relations : boucles réflexives à côté de leur
 * boîte, puis tracés orthogonaux, points d'attache répartis sur les
 * côtés partagés, couloirs parallèles écartés, et libellés posés là
 * où ils ne recouvrent rien. Une relation seule sur ses côtés garde
 * le tracé de `routePoints`. Déterministe.
 */
function routeEdges(
  model: ClassModel,
  boxes: Map<string, BoxLayout>,
  loops: Map<string, LoopPlan>,
  measure: Measure,
  family: string
): EdgeLayout[] {
  const rects = [ ...boxes.values() ].map((box) => box.rect);
  const loopCount = new Map<string, number>();
  for (const plan of loops.values()) {
    loopCount.set(plan.box, (loopCount.get(plan.box) ?? 0) + 1);
  }
  const loopSides = new Map<string, 'left' | 'right'>();
  const edges: EdgeLayout[] = [];
  for (const relation of model.relations) {
    const from = boxes.get(relation.from);
    const to = boxes.get(relation.to);
    if (from === undefined || to === undefined) {
      continue;
    }
    const plan = loops.get(relation.id);
    if (plan !== undefined) {
      // boucle seule sur sa boîte : de l'autre côté si une boîte
      // placée (annexe) occupe déjà la place à droite
      let side = plan.side;
      const blocked = (candidate: 'left' | 'right') => {
        const region = loopRegion(from.rect, candidate, plan);
        return region.x < 0 || rects.some((rect) =>
          rect !== from.rect && intersects(region, rect, 0));
      };
      if (loopCount.get(plan.box) === 1 && blocked('right')
        && !blocked('left')) {
        side = 'left';
      }
      loopSides.set(relation.id, side);
      edges.push({
        id: relation.id,
        relation,
        points: loopPoints(from.rect, side, plan.slot),
        fromDir: side,
        toDir: side,
        label: null
      });
      continue;
    }
    edges.push({
      id: relation.id,
      relation,
      ...routePoints(from.rect, to.rect, rects),
      label: null
    });
  }
  const bundleOf = bundlesAmong(edges, model.genre, measure, family);
  const cardWidths = cardWidthsOf(edges, model.genre, measure, family);
  spreadPorts(edges, boxes, loopSides, model.genre,
    bundleOffsets(edges, boxes, loopSides, bundleOf, cardWidths),
    cardWidths);
  separateLanes(edges, rects, loopSides, model.genre, bundleOf);
  for (const edge of edges) {
    if (!loopSides.has(edge.id)) {
      edge.points = simplify(edge.points);
      if (edge.points.length >= 2) {
        edge.fromDir = directionOf(edge.points[0], edge.points[1]);
        edge.toDir = directionOf(
          edge.points[edge.points.length - 1],
          edge.points[edge.points.length - 2]);
      }
    }
  }
  placeLabels(edges, boxes, loopSides, measure, family, model.genre,
    bundleOf);
  return edges;
}

/** Largeur des cardinalités aux deux bouts d'un tracé (0 sans). */
type CardWidths = Record<'from' | 'to', number>;

/** Les largeurs des cardinalités de chaque tracé ; le genre er n'en
 * écrit pas (pattes de corbeau). */
function cardWidthsOf(
  edges: EdgeLayout[],
  genre: 'class' | 'er',
  measure: Measure,
  family: string
): CardWidths[] {
  const font = fontOf(SMALL_FONT_SIZE, family);
  const width = (text: string | null | undefined) =>
    genre === 'class' && text !== null && text !== undefined && text !== ''
      ? measure(text, font)
      : 0;
  return edges.map((edge) => ({
    from: width(edge.relation.cardinality_class?.from),
    to: width(edge.relation.cardinality_class?.to)
  }));
}

/**
 * Faisceau entre une boîte et une autre placée sous elle, assez loin
 * (bundleGap) : ses tracés tout droits ne laissent aucune place aux
 * libellés du milieu. Ses points d'attache sont décalés, vers la
 * droite sur une boîte et vers la gauche sur l'autre, pour que chaque
 * tracé fasse un Z dont le segment horizontal porte son libellé ;
 * separateLanes les met ensuite sur des couloirs distincts. Seulement
 * sur des côtés de boîte où n'arrive aucun autre tracé. Rend le
 * décalage du milieu de chaque côté concerné (clé « boîte|côté »).
 */
function bundleOffsets(
  edges: EdgeLayout[],
  boxes: Map<string, BoxLayout>,
  loopSides: Map<string, 'left' | 'right'>,
  bundleOf: Array<Bundle | undefined>,
  cardWidths: CardWidths[]
): Map<string, number> {
  const offsets = new Map<string, number>();
  // les tracés qui arrivent sur chaque côté de boîte
  const arriving = new Map<string, Set<number>>();
  edges.forEach((edge, index) => {
    if (loopSides.has(edge.id) || edge.points.length < 2) {
      return;
    }
    for (const key of [ `${ edge.relation.from }|${ edge.fromDir }`,
      `${ edge.relation.to }|${ edge.toDir }` ]) {
      const set = arriving.get(key);
      if (set === undefined) {
        arriving.set(key, new Set([ index ]));
      } else {
        set.add(index);
      }
    }
  });
  const exclusive = (key: string, bundle: Bundle) =>
    [ ...arriving.get(key) ?? [] ].every((index) => bundleOf[index] === bundle);

  for (const bundle of new Set(bundleOf)) {
    if (bundle === undefined) {
      continue;
    }
    // la boîte du haut (quittée par le bas) et celle du bas
    const first = edges[bundle.edges[0]];
    const sideAt = (edge: EdgeLayout, box: string) =>
      edge.relation.from === box ? edge.fromDir : edge.toDir;
    const ids = [ first.relation.from, first.relation.to ];
    const top = ids.find((id) => sideAt(first, id) === 'down');
    const bottom = ids.find((id) => sideAt(first, id) === 'up');
    if (top === undefined || bottom === undefined || top === bottom
      || bundle.edges.some((index) => sideAt(edges[index], top) !== 'down'
        || sideAt(edges[index], bottom) !== 'up')
      || !exclusive(`${ top }|down`, bundle)
      || !exclusive(`${ bottom }|up`, bundle)) {
      continue;
    }
    const upper = boxes.get(top)!.rect;
    const lower = boxes.get(bottom)!.rect;
    const count = bundle.edges.length;
    if (lower.y - (upper.y + upper.height) < bundleGap(count)) {
      continue; // trop près : les tracés restent droits
    }
    // mêmes bornes que spreadPorts ; la demi-étendue des points
    // d'attache majore la leur (cardinalités les plus larges partout),
    // le pas qui laisse la place aux libellés la minore (PORT_GAP)
    const span = (rect: Rect, box: string) => {
      const lo = rect.x + 8;
      const hi = rect.x + rect.width - 8;
      const step = Math.min(PORT_GAP, Math.max(0, (hi - lo) / (count - 1)));
      const card = Math.max(...bundle.edges.map((index) =>
        cardWidths[index][edges[index].relation.from === box ? 'from' : 'to']));
      const widest = portGap('x', card, card) * (count - 1);
      const half = Math.min(widest, Math.max(0, hi - lo)) / 2;
      return { lo, hi, centre: (lo + hi) / 2, half, step };
    };
    const a = span(upper, top);
    const b = span(lower, bottom);
    // le décalage qui laisse chaque libellé entre les tracés voisins
    const shift = Math.max(PORT_GAP,
      Math.ceil(bundle.widest - 2 * Math.min(a.step, b.step) + 8));
    const apart = a.centre - b.centre;
    const extra = Math.max(0, shift - Math.abs(apart));
    if (extra === 0) {
      continue;
    }
    const dir = apart >= 0 ? 1 : -1;
    const roomA = Math.max(0, dir > 0
      ? a.hi - (a.centre + a.half)
      : (a.centre - a.half) - a.lo);
    const roomB = Math.max(0, dir > 0
      ? (b.centre - b.half) - b.lo
      : b.hi - (b.centre + b.half));
    const moveA = Math.min(roomA, Math.max(extra / 2, extra - roomB));
    const moveB = Math.min(roomB, extra - moveA);
    if (Math.abs(apart) + moveA + moveB < PORT_GAP) {
      continue; // boîtes trop étroites : pas de Z lisible
    }
    offsets.set(`${ top }|down`, Math.round(dir * moveA));
    offsets.set(`${ bottom }|up`, Math.round(-dir * moveB));
  }
  return offsets;
}

/**
 * Répartit sur un même côté de boîte les extrémités qui y tombaient
 * toutes au centre. L'ordre suit la direction où part chaque tracé
 * (pour qu'ils ne se croisent pas au départ) ; une extrémité seule
 * sur son côté reste au centre, sauf à céder la place d'une boucle.
 * Deux extrémités voisines sont à PORT_GAP l'une de l'autre, plus si
 * une cardinalité doit tenir entre leurs tracés (portGap) ; un côté
 * trop court les resserre toutes ensemble.
 */
function spreadPorts(
  edges: EdgeLayout[],
  boxes: Map<string, BoxLayout>,
  loopSides: Map<string, 'left' | 'right'>,
  genre: 'class' | 'er',
  offsets: Map<string, number>,
  cardWidths: CardWidths[]
): void {
  interface Endpoint {
    edge: number;
    end: 'from' | 'to';
    phi: number;
    tie: number;
  }
  interface Group {
    box: string;
    side: Direction;
    slots: Map<string, Endpoint[]>;
  }
  const groups = new Map<string, Group>();
  edges.forEach((edge, index) => {
    if (loopSides.has(edge.id) || edge.points.length < 2) {
      return;
    }
    for (const end of [ 'from', 'to' ] as const) {
      const boxId = end === 'from' ? edge.relation.from : edge.relation.to;
      const other = end === 'from' ? edge.relation.to : edge.relation.from;
      const rect = boxes.get(boxId)!.rect;
      const side = end === 'from' ? edge.fromDir : edge.toDir;
      const seq = end === 'from' ? edge.points : [ ...edge.points ].reverse();
      if (!onSide(seq[0], rect, side)) {
        continue;
      }
      // direction du tracé vu de son premier coude : angle compté
      // depuis la normale du côté (U qui revient, Z qui continue)
      const ref = seq.length >= 3 ? seq[1] : seq[0];
      const far = seq[seq.length - 1];
      const n = unitOf(side);
      const dx = far.x - ref.x;
      const dy = far.y - ref.y;
      const phi = Math.atan2(n.x * dy - n.y * dx, n.x * dx + n.y * dy);
      // à égalité (relations parallèles), un ordre cohérent vu des
      // deux boîtes
      const tie = (boxId < other ? 1 : -1) * index;
      const tree = end === 'to' ? treeKeyOf(edge, genre) : null;
      const slotKey = tree !== null ? `tree:${ tree }` : `${ index }:${ end }`;
      const key = `${ boxId }|${ side }`;
      let group = groups.get(key);
      if (group === undefined) {
        group = { box: boxId, side, slots: new Map() };
        groups.set(key, group);
      }
      const slot = group.slots.get(slotKey) ?? [];
      slot.push({ edge: index, end, phi, tie });
      group.slots.set(slotKey, slot);
    }
  });

  // bandes occupées par les boucles, par côté de boîte
  const bands = new Map<string, [ number, number ]>();
  for (const edge of edges) {
    const side = loopSides.get(edge.id);
    if (side === undefined) {
      continue;
    }
    const key = `${ edge.relation.from }|${ side }`;
    const ys = edge.points.map((point) => point.y);
    const band = bands.get(key);
    bands.set(key, [
      Math.min(band?.[0] ?? Infinity, ...ys),
      Math.max(band?.[1] ?? -Infinity, ...ys)
    ]);
  }

  const moved = new Set<string>();
  for (const [ key, group ] of groups) {
    const band = bands.get(key);
    const slots = [ ...group.slots.values() ];
    if (slots.length < 2 && band === undefined) {
      continue;
    }
    const rect = boxes.get(group.box)!.rect;
    const axis: 'x' | 'y' =
      group.side === 'up' || group.side === 'down' ? 'x' : 'y';
    let lo = axis === 'x' ? rect.x : rect.y;
    let hi = lo + (axis === 'x' ? rect.width : rect.height);
    if (band !== undefined) {
      // la plus grande part du côté hors de la bande des boucles
      const below: [ number, number ] = [ band[1] + 10, hi - 4 ];
      const above: [ number, number ] = [ lo + 4, band[0] - 10 ];
      [ lo, hi ] = below[1] - below[0] >= above[1] - above[0]
        ? below : above;
      if (hi < lo) {
        lo = hi = (lo + hi) / 2;
      }
    } else {
      lo += 8;
      hi -= 8;
    }
    // un faisceau en Z a son milieu décalé (bundleOffsets)
    const centre = (lo + hi) / 2 + (offsets.get(key) ?? 0);
    // les rangs vont dans le sens de la tangente (n.y, -n.x) ; une
    // cardinalité se pose du côté du rang précédent (cardinalityPoint)
    const n = unitOf(group.side);
    const sign = axis === 'x' ? n.y : -n.x;
    const ordered = slots.map((endpoints) => ({
      endpoints,
      phi: endpoints.reduce((sum, ep) => sum + ep.phi, 0) / endpoints.length,
      tie: Math.min(...endpoints.map((ep) => ep.tie)),
      card: Math.max(...endpoints.map((ep) => cardWidths[ep.edge][ep.end]))
    })).sort((a, b) => b.phi - a.phi || a.tie - b.tie);
    // position de chaque rang depuis le premier, puis l'ensemble
    // centré, resserré si le côté est trop court
    const at: number[] = [];
    ordered.forEach((slot, rank) => {
      at.push(rank === 0
        ? 0
        : at[rank - 1] + portGap(axis, slot.card, ordered[rank - 1].card));
    });
    const total = at[at.length - 1];
    const scale = total > 0 ? Math.min(1, Math.max(0, hi - lo) / total) : 0;
    ordered.forEach((slot, rank) => {
      const value = centre + sign * (at[rank] - total / 2) * scale;
      for (const ep of slot.endpoints) {
        const points = edges[ep.edge].points;
        const i = ep.end === 'from' ? 0 : points.length - 1;
        const j = ep.end === 'from' ? 1 : points.length - 2;
        points[i] = withAxis(points[i], axis, value);
        if (points.length >= 3) {
          points[j] = withAxis(points[j], axis, value);
        }
        moved.add(`${ ep.edge }:${ ep.end }`);
      }
    });
  }

  // tracés droits (deux points) dont une extrémité a bougé : l'autre
  // la suit si elle est seule sur son côté, sinon un décroché
  edges.forEach((edge, index) => {
    if (loopSides.has(edge.id) || edge.points.length !== 2) {
      return;
    }
    const [ a, b ] = edge.points;
    const axis: 'x' | 'y' =
      edge.fromDir === 'up' || edge.fromDir === 'down' ? 'x' : 'y';
    if (a[axis] === b[axis]) {
      return;
    }
    const fromMoved = moved.has(`${ index }:from`);
    const toMoved = moved.has(`${ index }:to`);
    if (fromMoved !== toMoved) {
      const loneId = fromMoved ? edge.relation.to : edge.relation.from;
      const rect = boxes.get(loneId)!.rect;
      const target = fromMoved ? a[axis] : b[axis];
      const lo = (axis === 'x' ? rect.x : rect.y) + 8;
      const hi = (axis === 'x'
        ? rect.x + rect.width
        : rect.y + rect.height) - 8;
      if (target >= lo && target <= hi) {
        edge.points = fromMoved
          ? [ a, withAxis(b, axis, target) ]
          : [ withAxis(a, axis, target), b ];
        return;
      }
    }
    const other: 'x' | 'y' = axis === 'x' ? 'y' : 'x';
    const middle = Math.round((a[other] + b[other]) / 2);
    edge.points = [
      a,
      withAxis(withAxis(a, other, middle), axis, a[axis]),
      withAxis(withAxis(b, other, middle), axis, b[axis]),
      b
    ];
  });
}

/** Un segment d'un tracé (orthogonal). */
interface Segment {
  edge: number;
  index: number;
  horizontal: boolean;
  /** y d'un segment horizontal, x d'un vertical. */
  coord: number;
  lo: number;
  hi: number;
  /** Segment intérieur (ses deux bouts sont des coudes) : son couloir
   * peut glisser sans toucher aux points d'attache. */
  movable: boolean;
}

function segmentsOf(
  points: Position[],
  edge: number,
  fixed: boolean
): Segment[] {
  const out: Segment[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const horizontal = a.y === b.y;
    out.push({
      edge,
      index: i,
      horizontal,
      coord: horizontal ? a.y : a.x,
      lo: horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y),
      hi: horizontal ? Math.max(a.x, b.x) : Math.max(a.y, b.y),
      movable: !fixed && i >= 1 && i + 1 <= points.length - 2
    });
  }
  return out;
}

/** Deux segments parallèles trop proches, sur une longueur commune. */
function overlapping(s: Segment, t: Segment): boolean {
  return s.horizontal === t.horizontal
    && Math.abs(s.coord - t.coord) < LANE_MIN
    && Math.min(s.hi, t.hi) - Math.max(s.lo, t.lo) > 2;
}

/** Deux segments perpendiculaires qui se croisent (hors extrémités). */
function crossing(s: Segment, t: Segment): boolean {
  if (s.horizontal === t.horizontal) {
    return false;
  }
  const [ h, v ] = s.horizontal ? [ s, t ] : [ t, s ];
  return v.coord > h.lo && v.coord < h.hi
    && h.coord > v.lo && h.coord < v.hi;
}

/** Les ordres possibles de k éléments (rang de chacun), l'identité
 * d'abord. */
function permutations(k: number): number[][] {
  if (k <= 1) {
    return [ Array.from({ length: k }, (_, i) => i) ];
  }
  const out: number[][] = [];
  for (const rest of permutations(k - 1)) {
    for (let at = rest.length; at >= 0; at--) {
      out.push([ ...rest.slice(0, at), k - 1, ...rest.slice(at) ]);
    }
  }
  return out;
}

/**
 * Écarte les couloirs confondus : des segments intérieurs parallèles
 * de relations distinctes, sur une même ligne, sont répartis sur des
 * couloirs voisins, dans l'ordre qui croise le moins les autres tracés
 * et sans traverser de boîte. Les flèches d'héritage vers une même
 * boîte gardent leur tronc commun.
 */
function separateLanes(
  edges: EdgeLayout[],
  rects: Rect[],
  loopSides: Map<string, 'left' | 'right'>,
  genre: 'class' | 'er',
  bundleOf: Array<Bundle | undefined>
): void {
  const trees = edges.map((edge) => treeKeyOf(edge, genre));
  const related = (i: number, j: number) =>
    i === j || (trees[i] !== null && trees[i] === trees[j]);
  const fixedOf = (index: number) => loopSides.has(edges[index].id);
  const segmentsNow = () => edges.map((edge, index) =>
    segmentsOf(edge.points, index, fixedOf(index)));

  // groupes de segments intérieurs confondus
  const all = segmentsNow().flat();
  const keyOf = (s: Segment) => `${ s.edge }:${ s.index }`;
  const parent = new Map<string, string>();
  const find = (key: string): string => {
    let root = key;
    while (parent.get(root) !== root) {
      root = parent.get(root)!;
    }
    // chemin raccourci : les recherches suivantes vont droit au but
    for (let node = key; node !== root;) {
      const next = parent.get(node)!;
      parent.set(node, root);
      node = next;
    }
    return root;
  };
  const movable = all.filter((s) => s.movable);
  for (const s of movable) {
    parent.set(keyOf(s), keyOf(s));
  }
  const flagged = new Set<string>();
  for (const s of movable) {
    for (const t of all) {
      if (related(s.edge, t.edge) || !overlapping(s, t)) {
        continue;
      }
      if (t.movable) {
        parent.set(find(keyOf(s)), find(keyOf(t)));
      } else {
        flagged.add(keyOf(s));
      }
    }
  }
  const groups = new Map<string, Segment[]>();
  for (const s of movable) {
    const root = find(keyOf(s));
    const members = groups.get(root);
    if (members === undefined) {
      groups.set(root, [ s ]);
    } else {
      members.push(s);
    }
  }
  const todo = [ ...groups.values() ].filter((members) =>
    members.length <= LANE_GROUP_MAX
    && (members.length >= 2 || members.some((s) => flagged.has(keyOf(s)))));

  for (const members of todo) {
    const affected = [ ...new Set(members.map((s) => s.edge)) ];
    const current = segmentsNow();
    const live = members.map((s) => current[s.edge][s.index]);
    const coords = live.map((s) => s.coord);
    const base = Math.round(coords.reduce((a, b) => a + b, 0) / coords.length);
    // des couloirs horizontaux où passe un faisceau (a58bd4df), qu'ils
    // partagent ou non avec d'autres tracés : écartés de quoi poser un
    // libellé entre deux, et assez loin des boîtes pour que les
    // marqueurs d'extrémité tiennent avant le coude
    const labelled = members.every((s) => s.horizontal)
      && members.some((s) => bundleOf[s.edge] !== undefined);
    const pitch = labelled ? BUNDLE_LANE_GAP : LANE_GAP;

    // seuls comptent les boîtes et les traits proches : les couloirs
    // ne bougent que de quelques pas autour des tracés concernés
    const reach = (4 + members.length) * pitch;
    const area = boundsOf(affected.flatMap((index) => edges[index].points));
    const near = (lo: Position, hi: Position) =>
      lo.x <= area.x + area.width + reach && hi.x >= area.x - reach
      && lo.y <= area.y + area.height + reach && hi.y >= area.y - reach;
    const nearRects = rects.filter((rect) => near(
      rect, { x: rect.x + rect.width, y: rect.y + rect.height }));
    const others = current.flatMap((segments, index) =>
      affected.includes(index) ? [] : segments.filter((t) => near(
        t.horizontal ? { x: t.lo, y: t.coord } : { x: t.coord, y: t.lo },
        t.horizontal ? { x: t.hi, y: t.coord } : { x: t.coord, y: t.hi })));

    // pistes : deux segments qui se chevauchent n'ont jamais la même ;
    // ceux qui ne se touchent pas la partagent (moins de couloirs)
    const trackOf = new Array<number>(members.length);
    const trackEnds: number[] = [];
    [ ...live.keys() ]
      .sort((a, b) => live[a].lo - live[b].lo || a - b)
      .forEach((m) => {
        let track = trackEnds.findIndex((end) => end + 2 < live[m].lo);
        if (track < 0) {
          track = trackEnds.length;
          trackEnds.push(-Infinity);
        }
        trackEnds[track] = live[m].hi;
        trackOf[m] = track;
      });
    const tracks = trackEnds.length;

    /** Le coût d'une disposition : boîtes traversées, segments encore
     * confondus, croisements, (faisceau) marqueurs sans place avant le
     * coude, puis le moins de déplacement. */
    const costOf = (paths: Map<number, Position[]>, movement: number) => {
      let hits = 0;
      let overlaps = 0;
      let crossings = 0;
      let cramped = 0;
      const mine = affected.map((index) =>
        segmentsOf(paths.get(index)!, index, false));
      if (labelled) {
        for (const segments of mine) {
          for (const end of [ segments[0], segments[segments.length - 1] ]) {
            if (end.hi - end.lo < BUNDLE_CLEAR) {
              cramped++;
            }
          }
        }
      }
      for (const segments of mine) {
        for (const rect of nearRects) {
          if (segments.some((s) => segmentHits(
            s.horizontal ? { x: s.lo, y: s.coord } : { x: s.coord, y: s.lo },
            s.horizontal ? { x: s.hi, y: s.coord } : { x: s.coord, y: s.hi },
            rect))) {
            hits++;
          }
        }
      }
      const count = (s: Segment, t: Segment) => {
        if (related(s.edge, t.edge)) {
          return;
        }
        if (overlapping(s, t)) {
          overlaps++;
        } else if (crossing(s, t)) {
          crossings++;
        }
      };
      for (let a = 0; a < mine.length; a++) {
        for (const s of mine[a]) {
          for (const t of others) {
            count(s, t);
          }
          for (let b = a + 1; b < mine.length; b++) {
            for (const t of mine[b]) {
              count(s, t);
            }
          }
        }
      }
      return hits * 1000 + overlaps * 100 + crossings * 10 + cramped * 5
        + movement / 1000;
    };

    // la disposition d'origine reste possible : mieux vaut deux
    // couloirs confondus qu'un couloir à travers une boîte
    const original = new Map<number, Position[]>(affected.map((index) =>
      [ index, edges[index].points.map((p) => ({ ...p })) ]));
    let best = original;
    let bestCost = costOf(original, 0);
    const identity = Array.from({ length: tracks }, (_, i) => i);
    const orders = tracks <= 4
      ? permutations(tracks)
      : labelled
        // un faisceau en Z ne se croise pas dans l'un des deux sens
        ? [ identity, identity.map((rank) => tracks - 1 - rank) ]
        : [ identity ];
    // un faisceau en U s'éloigne des boîtes de plusieurs pas
    const shifts = labelled
      ? [ 0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6 ]
      : [ 0, 1, -1, 2, -2, 3, -3 ];
    for (const ranks of orders) {
      for (const shift of shifts) {
        const paths = new Map<number, Position[]>(affected.map((index) =>
          [ index, edges[index].points.map((p) => ({ ...p })) ]));
        let movement = 0;
        members.forEach((s, m) => {
          const value = base + shift * LANE_GAP
            + (ranks[trackOf[m]] - (tracks - 1) / 2) * pitch;
          movement += Math.abs(value - coords[m]);
          const points = paths.get(s.edge)!;
          const axis = s.horizontal ? 'y' : 'x';
          points[s.index] = withAxis(points[s.index], axis, value);
          points[s.index + 1] = withAxis(points[s.index + 1], axis, value);
        });
        const cost = costOf(paths, movement);
        if (cost < bestCost) {
          best = paths;
          bestCost = cost;
        }
      }
    }
    for (const [ index, points ] of best) {
      edges[index].points = points;
    }
  }
}

/**
 * Pose les libellés : celui d'une boucle à côté de son tracé, les
 * autres au milieu du tracé quand la place est libre, sinon au plus
 * près du milieu là où ils ne recouvrent ni un autre libellé, ni une
 * boîte, ni une cardinalité, et croisent le moins de tracés.
 */
function placeLabels(
  edges: EdgeLayout[],
  boxes: Map<string, BoxLayout>,
  loopSides: Map<string, 'left' | 'right'>,
  measure: Measure,
  family: string,
  genre: 'class' | 'er',
  bundleOf: Array<Bundle | undefined>
): void {
  const font = fontOf(LABEL_FONT_SIZE, family);
  const cardFont = fontOf(SMALL_FONT_SIZE, family);
  const make = (
    x: number, y: number, anchor: LabelLayout['anchor'], width: number
  ): LabelLayout => ({
    x,
    y,
    anchor,
    rect: {
      x: anchor === 'middle'
        ? x - width / 2
        : anchor === 'start' ? x : x - width,
      y: y - LABEL_ASCENT,
      width,
      height: LABEL_H
    }
  });

  const cards: Rect[] = [];
  if (genre === 'class') {
    for (const edge of edges) {
      const cardinality = edge.relation.cardinality_class;
      if (cardinality === undefined || edge.points.length < 2) {
        continue;
      }
      const ends: Array<[ string | null, Position, Direction ]> = [
        [ cardinality.from, edge.points[0], edge.fromDir ],
        [ cardinality.to, edge.points[edge.points.length - 1], edge.toDir ]
      ];
      for (const [ text, at, dir ] of ends) {
        if (text === null || text === '') {
          continue;
        }
        const centre = cardinalityPoint(at, dir);
        const width = measure(text, cardFont);
        cards.push({
          x: centre.x - width / 2, y: centre.y - 5, width, height: 12
        });
      }
    }
  }

  const segments = edges.map((edge, index) =>
    segmentsOf(edge.points, index, true));
  // un trait qui frôle le libellé compte aussi : le halo du texte
  // le couperait
  const crosses = (s: Segment, rect: Rect) => s.horizontal
    ? s.coord > rect.y - 2 && s.coord < rect.y + rect.height + 2
      && s.lo < rect.x + rect.width && s.hi > rect.x
    : s.coord > rect.x - 2 && s.coord < rect.x + rect.width + 2
      && s.lo < rect.y + rect.height && s.hi > rect.y;

  const placed: Rect[] = [];
  // les boucles d'abord : leur libellé n'a qu'une place
  const order = edges.map((_, index) => index).sort((a, b) =>
    Number(loopSides.has(edges[b].id)) - Number(loopSides.has(edges[a].id))
    || a - b);
  for (const index of order) {
    const edge = edges[index];
    const text = edge.relation.label;
    if (text === '' || edge.points.length < 2) {
      continue;
    }
    const width = Math.ceil(measure(text, font));
    // le pictogramme de référence d'une relation se pose sous son
    // libellé (render/svg.ts : 15 px sous la ligne de base, rayon
    // 6,5) : il compte dans l'encombrement
    const marked = referenceOf(edge.relation) !== undefined;
    const footprint = (label: LabelLayout): Rect => marked
      ? { ...label.rect, height: LABEL_ASCENT + 22 }
      : label.rect;
    const side = loopSides.get(edge.id);
    let choice: LabelLayout;
    if (side !== undefined) {
      const out = edge.points[1].x;
      const baseline = (edge.points[1].y + edge.points[2].y) / 2 + 4;
      choice = side === 'right'
        ? make(out + LOOP_LABEL_GAP, baseline, 'start', width)
        : make(out - LOOP_LABEL_GAP, baseline, 'end', width);
    } else {
      const total = pathLength(edge.points);
      const candidates: LabelLayout[] = [];
      // dans un faisceau, la place du libellé est contre le couloir de
      // son tracé (son segment horizontal intérieur), au milieu
      const lane = bundleOf[index] !== undefined
        ? laneOf(edge.points)
        : null;
      if (lane !== null) {
        candidates.push(
          make(lane.x, lane.y - 4, 'middle', width),
          make(lane.x, lane.y + 4 + LABEL_ASCENT, 'middle', width));
      }
      for (const fraction of [ 0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8 ]) {
        const { point, horizontal } = pointAlong(edge.points, total * fraction);
        candidates.push(make(point.x, point.y - 4, 'middle', width));
        if (horizontal) {
          candidates.push(make(
            point.x, point.y + 4 + LABEL_ASCENT, 'middle', width));
        } else {
          candidates.push(make(point.x + 6, point.y + 4, 'start', width));
          candidates.push(make(point.x - 6, point.y + 4, 'end', width));
        }
      }
      // les obstacles à portée des places candidates, triés une fois
      const area = footprintsBounds(candidates.map(footprint));
      const nearPlaced = placed.filter((rect) => intersects(area, rect, 1));
      const nearBoxes = [ ...boxes ].filter(([ , box ]) =>
        intersects(area, box.rect, 1));
      const nearCards = cards.filter((rect) => intersects(area, rect, 1));
      const nearSegments = segments.flatMap((list, other) =>
        other === index ? [] : list.filter((s) => crosses(s, area)));
      let bestCost = Infinity;
      choice = candidates[0];
      candidates.forEach((candidate, rank) => {
        const rect = footprint(candidate);
        let cost = rank;
        for (const other of nearPlaced) {
          if (intersects(rect, other, 1)) {
            cost += 1000;
          }
        }
        for (const [ id, box ] of nearBoxes) {
          if (intersects(rect, box.rect, 1)) {
            cost += id === edge.relation.from || id === edge.relation.to
              ? 300 : 1000;
          }
        }
        for (const card of nearCards) {
          if (intersects(rect, card, 1)) {
            cost += 300;
          }
        }
        for (const s of nearSegments) {
          if (crosses(s, rect)) {
            cost += 20;
          }
        }
        if (cost < bestCost) {
          bestCost = cost;
          choice = candidate;
        }
      });
    }
    edge.label = choice;
    placed.push(footprint(choice));
  }
}

/** Le milieu du plus long segment horizontal intérieur d'un tracé (ses
 * deux bouts sont des coudes) ; null s'il n'y en a pas. */
function laneOf(points: Position[]): Position | null {
  let best: Position | null = null;
  let longest = 0;
  for (let i = 1; i + 2 < points.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    const length = Math.abs(b.x - a.x);
    if (a.y === b.y && length > longest) {
      longest = length;
      best = { x: (a.x + b.x) / 2, y: a.y };
    }
  }
  return best;
}

/** Le point à `distance` le long d'un tracé, et l'orientation du
 * segment qui le porte (même calcul que le milieu d'avant). */
function pointAlong(
  points: Position[],
  distance: number
): { point: Position; horizontal: boolean } {
  let remaining = distance;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    if (length >= remaining && length > 0) {
      const ratio = remaining / length;
      return {
        point: { x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio },
        horizontal: a.y === b.y
      };
    }
    remaining -= length;
  }
  return {
    point: points[0],
    horizontal: points.length >= 2 && points[0].y === points[1].y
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
 * Déterministe ; entre deux boîtes distinctes (les boucles
 * réflexives : `loopPoints`). `fromDir` : direction de départ ;
 * `toDir` : direction SORTANTE à l'arrivée (du point d'arrivée vers
 * le coude précédent), celle qu'utilise le dessin des marqueurs.
 */
function routePoints(
  fromRect: Rect,
  toRect: Rect,
  rects: Rect[]
): { points: Position[]; fromDir: Direction; toDir: Direction } {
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

/** Le rectangle qui contient tous les rectangles. */
function footprintsBounds(rects: Rect[]): Rect {
  return boundsOf(rects.flatMap((rect) => [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.width, y: rect.y + rect.height }
  ]));
}

/** Le rectangle qui contient tous les points. */
function boundsOf(points: Position[]): Rect {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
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
