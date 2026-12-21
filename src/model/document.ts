/**
 * Document : le CST (parse.ts) + l'annexe (extend.ts), et dessus le
 * modèle du contrat (getModel) et la réécriture SANS PERTE
 * (getSource) — une ligne non modifiée est rendue telle quelle
 * (`raw`), seules les lignes touchées sont régénérées, et les
 * identifiants générés ne sont écrits qu'à la première modification.
 */

import type {
  AttributeKey,
  Box,
  ClassBox,
  ClassExtend,
  ClassModel,
  ClassRelationType,
  DiagramExtend,
  Entity,
  EntityAttribute,
  ErCardinality,
  ExtendEntry,
  Item,
  Member,
  Note,
  Position,
  Relation
} from '../contract/types.ts';
import { UrbanClassError } from '../errors.ts';
import { excerpt } from './excerpt.ts';
import { cloneExtend, emptyExtend, mergeEntry } from './extend.ts';
import { generateId } from './ids.ts';
import { NAME_PATTERNS } from './names.ts';
import type {
  AttributeNode,
  ClassCstNode,
  ClassDeclNode,
  ClassRelationNode,
  CstNode,
  EntityNode,
  ErCstNode,
  ErRelationNode,
  MemberLineNode,
  MemberNode,
  NoteNode,
  ParseSuccess
} from './parse.ts';
import { decodeEntities, encodeQuoted, encodeText } from './text.ts';

/** Un membre du texte et la liste de nœuds qui le contient (bloc
 * d'une déclaration, ou liste où se trouve la ligne `X : …`). */
interface MemberSlot {
  node: MemberNode | MemberLineNode | AttributeNode;
  list: unknown[];
}

/** Un membre analysé depuis son texte Mermaid. */
export interface ParsedMember {
  kind: 'attribute' | 'method';
  visibility: '+' | '-' | '#' | '~' | null;
  name: string;
  type: string | null;
  parameters: string | null;
  classifier: 'static' | 'abstract' | null;
}

/**
 * Analyse le texte d'un membre (« +String nom », « +total() Decimal »,
 * « -id : int » n'est pas du Mermaid classDiagram — non géré).
 * Méthode : `visibilité nom(paramètres) classificateur type-retour`.
 * Attribut : `visibilité type nom classificateur` (ou nom seul).
 */
export function parseMemberText(text: string): ParsedMember {
  let rest = text.trim();
  let visibility: ParsedMember['visibility'] = null;
  if (/^[+\-#~]/.test(rest)) {
    visibility = rest[0] as '+' | '-' | '#' | '~';
    rest = rest.slice(1).trim();
  }
  const paren = rest.indexOf('(');
  if (paren >= 0) {
    const close = rest.lastIndexOf(')');
    const name = rest.slice(0, paren).trim();
    const parameters = close > paren ? rest.slice(paren + 1, close) : '';
    let after = close >= 0 ? rest.slice(close + 1).trim() : '';
    let classifier: ParsedMember['classifier'] = null;
    if (after.startsWith('*')) {
      classifier = 'abstract';
      after = after.slice(1).trim();
    } else if (after.startsWith('$')) {
      classifier = 'static';
      after = after.slice(1).trim();
    } else if (after.endsWith('*')) {
      classifier = 'abstract';
      after = after.slice(0, -1).trim();
    } else if (after.endsWith('$')) {
      classifier = 'static';
      after = after.slice(0, -1).trim();
    }
    return {
      kind: 'method',
      visibility,
      name: decodeEntities(name),
      type: after === '' ? null : decodeEntities(after),
      parameters: decodeEntities(parameters),
      classifier
    };
  }
  let classifier: ParsedMember['classifier'] = null;
  if (rest.endsWith('$')) {
    classifier = 'static';
    rest = rest.slice(0, -1).trim();
  } else if (rest.endsWith('*')) {
    classifier = 'abstract';
    rest = rest.slice(0, -1).trim();
  }
  const space = rest.lastIndexOf(' ');
  if (space < 0) {
    return {
      kind: 'attribute',
      visibility,
      name: decodeEntities(rest),
      type: null,
      parameters: null,
      classifier
    };
  }
  return {
    kind: 'attribute',
    visibility,
    name: decodeEntities(rest.slice(space + 1)),
    type: decodeEntities(rest.slice(0, space).trim()),
    parameters: null,
    classifier
  };
}

/** Reconstruit le texte Mermaid d'un membre. */
/** Jeton canonique de chaque type de relation class, `from` à
 * gauche. */
const CLASS_ARROW_TOKENS: Record<ClassRelationType, string> = {
  inheritance: '--|>',
  realization: '..|>',
  composition: '*--',
  aggregation: 'o--',
  association: '-->',
  dependency: '..>',
  link: '--',
  'link-dashed': '..'
};

const ER_CARDINALITIES: ErCardinality[] = [
  'zero-or-one', 'exactly-one', 'zero-or-more', 'one-or-more'
];

export function memberTextOf(member: ParsedMember): string {
  const visibility = member.visibility ?? '';
  const classifier = member.classifier === 'static'
    ? '$'
    : member.classifier === 'abstract' ? '*' : '';
  if (member.kind === 'method') {
    const returnType = member.type === null
      ? ''
      : ` ${ encodeText(member.type) }`;
    return `${ visibility }${ encodeText(member.name) }(${
      encodeText(member.parameters ?? '') })${ classifier }${ returnType }`;
  }
  const type = member.type === null ? '' : `${ encodeText(member.type) } `;
  return `${ visibility }${ type }${ encodeText(member.name) }${ classifier }`;
}

/** Collecte des boîtes du genre class : fusion des déclarations
 * multiples (comme Mermaid), classes implicites des relations. */
interface ClassEntry {
  name: string;
  label: string | null;
  generic: string | null;
  namespace: string | null;
  annotation: string | null;
  /** Les membres dans l'ordre du texte, avec leur nœud d'origine. */
  members: Array<{
    node: MemberNode | MemberLineNode;
    parsed: ParsedMember;
  }>;
  declared: boolean;
}

export class UrbanClassDocument {
  #parsed: ParseSuccess;
  #extend: ClassExtend;
  /** Positions calculées en mémoire, écrites à la prochaine
   * modification seulement (contrat, formats.annexe.positions). */
  #memoryPositions = new Map<string, Position>();
  /** Positions provisoires : calculées pendant qu'un contenu par
   * référence est en attente, donc sur des tailles encore fausses.
   * Elles servent au dessin et à la lecture (positionOf), restent en
   * place jusqu'à l'arrivée du contenu, mais ne sont jamais écrites
   * dans l'annexe. */
  #provisionalPositions = new Map<string, Position>();
  /** true dès la première modification : les identifiants générés et
   * les positions mémorisées s'écrivent. */
  #touched = false;

  constructor(parsed: ParseSuccess, extend: ClassExtend | null) {
    this.#parsed = parsed;
    this.#extend = extend === null ? emptyExtend() : cloneExtend(extend);
  }

  get genre(): ParseSuccess['genre'] {
    return this.#parsed.genre;
  }

  get warnings(): ParseSuccess['warnings'] {
    return this.#parsed.warnings;
  }

  /** Ids des entrées d'annexe sans item correspondant (ORPHAN_ITEM). */
  orphanIds(): string[] {
    const known = new Set(this.getModelItems().map((item) => item.id));
    return Object.keys(this.#extend.items)
      .filter((id) => !known.has(id));
  }

  /** Position mémorisée (placement automatique) pour `id`. */
  rememberPosition(id: string, position: Position): void {
    this.#provisionalPositions.delete(id);
    this.#memoryPositions.set(id, { ...position });
  }

  /** Position provisoire (placement automatique en attendant un
   * contenu par référence) pour `id` : jamais écrite. */
  rememberProvisionalPosition(id: string, position: Position): void {
    this.#provisionalPositions.set(id, { ...position });
  }

  /** Oublie les positions provisoires : les boîtes concernées seront
   * replacées au prochain dessin. */
  forgetProvisionalPositions(): void {
    this.#provisionalPositions.clear();
  }

  /** Oublie les positions mémorisées tant qu'elles n'ont pas été
   * écrites (document non touché), sauf celles de `keep` : les boîtes
   * sans position dans l'annexe seront replacées au prochain dessin.
   * Sans effet une fois le document touché — elles sont alors parties
   * dans l'annexe. */
  forgetMemoryPositions(keep: ReadonlySet<string> = new Set()): void {
    if (this.#touched) {
      return;
    }
    for (const id of [ ...this.#memoryPositions.keys() ]) {
      if (!keep.has(id)) {
        this.#memoryPositions.delete(id);
      }
    }
  }

  /** L'entrée d'annexe d'un item (copie), vide si absente. */
  extendOf(id: string): ExtendEntry {
    const entry = this.#extend.items[id];
    return entry === undefined
      ? {}
      : JSON.parse(JSON.stringify(entry)) as ExtendEntry;
  }

  /** La position stockée dans l'annexe, sinon mémorisée, sinon
   * provisoire, sinon null. */
  positionOf(id: string): Position | null {
    const provisional = this.#provisionalPositions.get(id);
    return this.placedPositionOf(id)
      ?? (provisional === undefined ? null : { ...provisional });
  }

  /** La position stockée dans l'annexe, sinon mémorisée, sinon null —
   * jamais une position provisoire. */
  placedPositionOf(id: string): Position | null {
    const stored = this.#extend.items[id]?.position;
    if (stored !== undefined
      && typeof stored.x === 'number' && typeof stored.y === 'number') {
      return { x: stored.x, y: stored.y };
    }
    const memory = this.#memoryPositions.get(id);
    return memory === undefined ? null : { ...memory };
  }

  // -------------------------------------------------------------------
  // Modèle
  // -------------------------------------------------------------------

  /** Tous les items du modèle (boîtes, membres, relations, notes). */
  getModelItems(): Item[] {
    const model = this.getModel();
    const items: Item[] = [];
    for (const box of model.boxes) {
      items.push(box);
      if (box.kind === 'class') {
        items.push(...box.members);
      } else {
        items.push(...box.attributes);
      }
    }
    items.push(...model.relations, ...model.notes);
    return items;
  }

  getModel(): ClassModel {
    return this.#parsed.genre === 'class'
      ? this.#classModel()
      : this.#erModel();
  }

  #positionedBox(id: string): Position {
    return this.positionOf(id) ?? { x: 0, y: 0 };
  }

  #classModel(): ClassModel {
    const entries = new Map<string, ClassEntry>();
    const order: string[] = [];
    const relations: Relation[] = [];
    const notes: Note[] = [];

    const entryOf = (name: string, declared: boolean): ClassEntry => {
      let entry = entries.get(name);
      if (entry === undefined) {
        entry = {
          name,
          label: null,
          generic: null,
          namespace: null,
          annotation: null,
          members: [],
          declared
        };
        entries.set(name, entry);
        order.push(name);
      }
      return entry;
    };

    const walk = (nodes: ClassCstNode[], namespace: string | null): void => {
      for (const node of nodes) {
        switch (node.kind) {
          case 'namespace':
            walk(node.children, node.name);
            break;
          case 'class': {
            const entry = entryOf(node.name, true);
            entry.declared = true;
            if (node.label !== null) {
              entry.label = node.label;
            }
            if (node.generic !== null) {
              entry.generic = node.generic;
            }
            if (namespace !== null) {
              entry.namespace = namespace;
            }
            for (const child of node.children) {
              if (child.kind === 'annotation'
                && entry.annotation === null) {
                entry.annotation = child.value;
              } else if (child.kind === 'member') {
                entry.members.push({
                  node: child,
                  parsed: parseMemberText(child.text)
                });
              }
            }
            break;
          }
          case 'memberline': {
            const entry = entryOf(node.target, false);
            entry.members.push({
              node,
              parsed: parseMemberText(node.text)
            });
            break;
          }
          case 'annotationline': {
            const entry = entryOf(node.target, false);
            if (entry.annotation === null) {
              entry.annotation = node.value;
            }
            break;
          }
          case 'relation': {
            entryOf(node.left, false);
            entryOf(node.right, false);
            const cardFrom = node.from === node.left
              ? node.leftCard
              : node.rightCard;
            const cardTo = node.to === node.right
              ? node.rightCard
              : node.leftCard;
            relations.push({
              kind: 'relation',
              id: node.idTag.id,
              from: node.from,
              to: node.to,
              label: decodeEntities(node.label),
              type_class: node.type,
              cardinality_class: { from: cardFrom, to: cardTo },
              extend: this.extendOf(node.idTag.id)
            });
            break;
          }
          case 'note':
            notes.push({
              kind: 'note',
              id: node.idTag.id,
              for: node.for,
              text: decodeEntities(node.text),
              extend: this.extendOf(node.idTag.id),
              position: this.#positionedBox(node.idTag.id)
            });
            break;
          default:
            break;
        }
      }
    };
    walk(this.#parsed.nodes as ClassCstNode[], null);

    const boxes: Box[] = order.map((name) => {
      const entry = entries.get(name)!;
      const members: Member[] = entry.members.map((member, rank) => ({
        kind: member.parsed.kind,
        id: `${ name }#${ rank }`,
        visibility: member.parsed.visibility,
        name: member.parsed.name,
        type: member.parsed.type,
        parameters: member.parsed.parameters,
        classifier: member.parsed.classifier,
        extend: this.extendOf(`${ name }#${ rank }`)
      }));
      const box: ClassBox = {
        kind: 'class',
        id: name,
        label: entry.label !== null ? decodeEntities(entry.label) : name,
        annotation: entry.annotation,
        generic: entry.generic,
        namespace: entry.namespace,
        members,
        extend: this.extendOf(name),
        position: this.#positionedBox(name)
      };
      return box;
    });

    return {
      genre: 'class',
      direction: this.#parsed.direction,
      boxes,
      relations,
      notes,
      extend: this.#diagramExtend()
    };
  }

  #erModel(): ClassModel {
    const entries = new Map<string, {
      name: string;
      label: string | null;
      attributes: Array<{ node: AttributeNode }>;
    }>();
    const order: string[] = [];
    const relations: Relation[] = [];

    const entryOf = (name: string) => {
      let entry = entries.get(name);
      if (entry === undefined) {
        entry = { name, label: null, attributes: [] };
        entries.set(name, entry);
        order.push(name);
      }
      return entry;
    };

    for (const node of this.#parsed.nodes as ErCstNode[]) {
      if (node.kind === 'entity') {
        const entry = entryOf(node.name);
        if (node.label !== null) {
          entry.label = node.label;
        }
        for (const child of node.children) {
          if (child.kind === 'attribute') {
            entry.attributes.push({ node: child });
          }
        }
      } else if (node.kind === 'errelation') {
        entryOf(node.from);
        entryOf(node.to);
        relations.push({
          kind: 'relation',
          id: node.idTag.id,
          from: node.from,
          to: node.to,
          label: decodeEntities(node.label),
          cardinality_er: { from: node.fromCard, to: node.toCard },
          identifying: node.identifying,
          extend: this.extendOf(node.idTag.id)
        });
      }
    }

    const boxes: Box[] = order.map((name) => {
      const entry = entries.get(name)!;
      const attributes: EntityAttribute[] = entry.attributes
        .map((attribute, rank) => ({
          kind: 'attribute',
          id: `${ name }#${ rank }`,
          type: attribute.node.type,
          name: attribute.node.name,
          keys: attribute.node.keys as AttributeKey[],
          comment: attribute.node.comment !== null
            ? decodeEntities(attribute.node.comment)
            : null,
          extend: this.extendOf(`${ name }#${ rank }`)
        }));
      const entity: Entity = {
        kind: 'entity',
        id: name,
        label: entry.label !== null ? decodeEntities(entry.label) : name,
        attributes,
        extend: this.extendOf(name),
        position: this.#positionedBox(name)
      };
      return entity;
    });

    return {
      genre: 'er',
      direction: this.#parsed.direction,
      boxes,
      relations,
      notes: [],
      extend: this.#diagramExtend()
    };
  }

  #diagramExtend(): DiagramExtend {
    const diagram = this.#extend.diagram;
    return diagram === undefined
      ? {}
      : JSON.parse(JSON.stringify(diagram)) as DiagramExtend;
  }

  // -------------------------------------------------------------------
  // Réécriture
  // -------------------------------------------------------------------

  /** Le texte Mermaid, sans perte : seules les lignes modifiées
   * changent, plus les lignes d'identifiant des éléments modifiés. */
  getMermaid(): string {
    const lines: string[] = [ ...this.#parsed.leading ];
    lines.push(this.#parsed.headerRaw);
    this.#writeNodes(this.#parsed.nodes, lines);
    const text = lines.join('\n');
    return this.#parsed.trailingNewline || text === '' ? text + '\n' : text;
  }

  /** Le Mermaid pour un autre outil (contrat : exportMermaid) :
   * `withIds: false` retire les commentaires d'identifiants
   * `%% @…` ; le reste est le texte exact du document. */
  exportMermaid(withIds: boolean): string {
    const text = this.getMermaid();
    if (withIds) {
      return text;
    }
    const kept = text.split('\n')
      .filter((line) => !/^\s*%%\s*@/.test(line));
    return kept.join('\n');
  }

  /** L'annexe, positions mémorisées comprises une fois le document
   * touché (une copie). */
  getExtend(): ClassExtend {
    const extend = cloneExtend(this.#extend);
    if (this.#touched) {
      for (const [ id, position ] of this.#memoryPositions) {
        if (extend.items[id]?.position === undefined) {
          extend.items[id] = mergeEntry(
            extend.items[id], { position: { ...position } });
        }
      }
    }
    return extend;
  }

  getSource(): { mermaid: string; extend: ClassExtend } {
    return { mermaid: this.getMermaid(), extend: this.getExtend() };
  }

  #idLines(idTag: ClassRelationNode['idTag'], indent: string): string[] {
    if (idTag.raw !== null && !idTag.regenerated) {
      return [ idTag.raw ];
    }
    if (this.#touched) {
      return [ `${ indent }%% @${ idTag.id }` ];
    }
    return idTag.raw !== null ? [ idTag.raw ] : [];
  }

  #writeNodes(nodes: CstNode[], lines: string[]): void {
    for (const node of nodes) {
      switch (node.kind) {
        case 'raw':
        case 'direction':
        case 'annotationline':
          lines.push(node.raw);
          break;
        case 'class':
          lines.push(node.dirty ? this.#classHeader(node) : node.raw);
          for (const child of node.children) {
            if (child.kind === 'member') {
              lines.push(child.dirty
                ? `${ child.indent }${ child.text }`
                : child.raw);
            } else {
              lines.push(child.raw);
            }
          }
          if (node.closeRaw !== null) {
            lines.push(node.closeRaw);
          }
          break;
        case 'memberline':
          lines.push(node.dirty
            ? `${ node.indent }${ node.target } : ${ node.text }`
            : node.raw);
          break;
        case 'relation':
          lines.push(...this.#idLines(node.idTag, node.indent));
          lines.push(node.dirty ? this.#classRelationLine(node) : node.raw);
          break;
        case 'note':
          lines.push(...this.#idLines(node.idTag, node.indent));
          lines.push(node.dirty ? this.#noteLine(node) : node.raw);
          break;
        case 'namespace':
          lines.push(node.headerRaw);
          this.#writeNodes(node.children, lines);
          lines.push(node.closeRaw);
          break;
        case 'entity':
          lines.push(node.dirty ? this.#entityHeader(node) : node.raw);
          for (const child of node.children) {
            if (child.kind === 'attribute') {
              lines.push(child.dirty
                ? this.#attributeLine(child)
                : child.raw);
            } else {
              lines.push(child.raw);
            }
          }
          if (node.closeRaw !== null) {
            lines.push(node.closeRaw);
          }
          break;
        case 'errelation':
          lines.push(...this.#idLines(node.idTag, node.indent));
          lines.push(node.dirty ? this.#erRelationLine(node) : node.raw);
          break;
        default:
          break;
      }
    }
  }

  #classHeader(node: ClassDeclNode): string {
    const generic = node.generic !== null ? `~${ node.generic }~` : '';
    const label = node.label !== null
      ? `["${ encodeQuoted(node.label) }"]`
      : '';
    const open = node.hasBlock ? ' {' : '';
    return `${ node.indent }class ${ node.name }${ generic }${ label }${
      open }`;
  }

  #classRelationLine(node: ClassRelationNode): string {
    const leftCard = node.leftCard !== null ? ` "${ node.leftCard }"` : '';
    const rightCard = node.rightCard !== null
      ? `"${ node.rightCard }" `
      : '';
    const label = node.label !== ''
      ? ` : ${ encodeText(node.label) }`
      : '';
    return `${ node.indent }${ node.left }${ leftCard } ${ node.arrow } ${
      rightCard }${ node.right }${ label }`;
  }

  #noteLine(node: NoteNode): string {
    const text = encodeQuoted(node.text);
    return node.for !== null
      ? `${ node.indent }note for ${ node.for } "${ text }"`
      : `${ node.indent }note "${ text }"`;
  }

  #entityHeader(node: EntityNode): string {
    const label = node.label === null
      ? ''
      : node.labelBare
        ? `[${ node.label }]`
        : `["${ encodeQuoted(node.label) }"]`;
    const open = node.hasBlock ? ' {' : '';
    return `${ node.indent }${ node.name }${ label }${ open }`;
  }

  #attributeLine(node: AttributeNode): string {
    const keys = node.keys.length > 0 ? ` ${ node.keys.join(', ') }` : '';
    const comment = node.comment !== null
      ? ` "${ encodeQuoted(node.comment) }"`
      : '';
    return `${ node.indent }${ node.type } ${ node.name }${ keys }${
      comment }`;
  }

  #erRelationLine(node: ErRelationNode): string {
    const label = node.labelQuoted || /\s/.test(node.label)
      || node.label === ''
      ? `"${ encodeQuoted(node.label) }"`
      : encodeText(node.label);
    if (node.notation === 'text') {
      const CARD_TEXT: Record<string, string> = {
        'zero-or-one': 'zero or one',
        'exactly-one': 'only one',
        'zero-or-more': 'zero or more',
        'one-or-more': 'one or more'
      };
      const link = node.identifying ? 'to' : 'optionally to';
      return `${ node.indent }${ node.from } ${ CARD_TEXT[node.fromCard] } ${
        link } ${ CARD_TEXT[node.toCard] } ${ node.to } : ${ label }`;
    }
    const LEFT: Record<string, string> = {
      'zero-or-one': '|o',
      'exactly-one': '||',
      'zero-or-more': '}o',
      'one-or-more': '}|'
    };
    const RIGHT: Record<string, string> = {
      'zero-or-one': 'o|',
      'exactly-one': '||',
      'zero-or-more': 'o{',
      'one-or-more': '|{'
    };
    const line = node.identifying ? '--' : '..';
    return `${ node.indent }${ node.from } ${ LEFT[node.fromCard] }${
      line }${ RIGHT[node.toCard] } ${ node.to } : ${ label }`;
  }

  // -------------------------------------------------------------------
  // Modifications
  // -------------------------------------------------------------------

  /** Marque le document modifié : les identifiants générés et les
   * positions mémorisées s'écriront désormais (getSource). */
  touch(): void {
    this.#touched = true;
  }

  /** Écrit (ou remplace) l'entrée d'annexe d'un item. */
  patchExtend(id: string, patch: Record<string, unknown>): void {
    this.touch();
    const merged = mergeEntry(this.#extend.items[id], patch);
    if (Object.keys(merged).length === 0) {
      delete this.#extend.items[id];
    } else {
      this.#extend.items[id] = merged;
    }
  }

  /** Écrit l'entrée d'annexe du diagramme entier (updateDiagram). */
  patchDiagramExtend(patch: Record<string, unknown>): void {
    this.touch();
    const merged = mergeEntry(this.#extend.diagram ?? {}, patch);
    if (Object.keys(merged).length === 0) {
      delete this.#extend.diagram;
    } else {
      this.#extend.diagram = merged;
    }
  }

  /** Écrit la position d'une boîte ou d'une note (moveTo, autoLayout). */
  setPosition(id: string, position: Position): void {
    this.#memoryPositions.delete(id);
    this.#provisionalPositions.delete(id);
    this.patchExtend(id, { position: { x: position.x, y: position.y } });
  }

  /** Trouve la relation (class ou er) portant `id`. */
  #findRelation(
    id: string
  ): ClassRelationNode | ErRelationNode | null {
    let found: ClassRelationNode | ErRelationNode | null = null;
    const walk = (nodes: CstNode[]): void => {
      for (const node of nodes) {
        if (found !== null) {
          return;
        }
        if ((node.kind === 'relation' || node.kind === 'errelation')
          && node.idTag.id === id) {
          found = node;
        } else if (node.kind === 'namespace') {
          walk(node.children);
        }
      }
    };
    walk(this.#parsed.nodes);
    return found;
  }

  /** Modifie le libellé d'une relation (update(id, { label })). */
  setRelationLabel(id: string, label: string): void {
    const node = this.#findRelation(id);
    if (node === null) {
      throw new UrbanClassError(
        'UNKNOWN_ID', `relation inconnue : ${ id }`, { id });
    }
    this.touch();
    node.label = label;
    node.dirty = true;
  }

  /** Modifie le type et les cardinalités d'une relation
   * (update(id, { type, cardinality, identifying }), fenêtre de
   * propriétés). Genre class : un changement de type réécrit la
   * ligne en forme canonique `from ARROW to` ; sinon l'orientation
   * écrite est conservée. Genre er : cardinalités et trait
   * identifiant ; `type` n'y a pas de sens et est ignoré. */
  setRelationShape(id: string, patch: {
    type?: ClassRelationType;
    cardinality?: { from?: string | null; to?: string | null };
    identifying?: boolean;
  }): void {
    const node = this.#findRelation(id);
    if (node === null) {
      throw new UrbanClassError(
        'UNKNOWN_ID', `relation inconnue : ${ id }`, { id });
    }
    this.touch();
    if (node.kind === 'relation') {
      const type = patch.type ?? node.type;
      if (CLASS_ARROW_TOKENS[type] === undefined) {
        throw new UrbanClassError(
          'PARSE_ERROR', `type de relation inconnu : ${ patch.type }`);
      }
      const straight = node.left === node.from;
      const cardFrom = patch.cardinality !== undefined
        && 'from' in patch.cardinality
        ? patch.cardinality.from ?? null
        : straight ? node.leftCard : node.rightCard;
      const cardTo = patch.cardinality !== undefined
        && 'to' in patch.cardinality
        ? patch.cardinality.to ?? null
        : straight ? node.rightCard : node.leftCard;
      if (type !== node.type) {
        // forme canonique : from à gauche, jeton du type
        node.type = type;
        node.arrow = CLASS_ARROW_TOKENS[type];
        node.left = node.from;
        node.right = node.to;
        node.leftCard = cardFrom;
        node.rightCard = cardTo;
      } else {
        node.leftCard = straight ? cardFrom : cardTo;
        node.rightCard = straight ? cardTo : cardFrom;
      }
      node.dirty = true;
      return;
    }
    const fromCard = (patch.cardinality?.from ?? node.fromCard
    ) as ErCardinality;
    const toCard = (patch.cardinality?.to ?? node.toCard
    ) as ErCardinality;
    if (!ER_CARDINALITIES.includes(fromCard)
      || !ER_CARDINALITIES.includes(toCard)) {
      throw new UrbanClassError(
        'PARSE_ERROR', 'cardinalité er inconnue (zero-or-one,'
        + ' exactly-one, zero-or-more, one-or-more)');
    }
    node.fromCard = fromCard;
    node.toCard = toCard;
    if (patch.identifying !== undefined) {
      node.identifying = patch.identifying;
    }
    node.dirty = true;
  }

  /** Les membres de chaque boîte, dans l'ordre des rangs (celui du
   * modèle : ordre du texte, blocs `{ … }` et lignes `X : …` mêlés),
   * chacun avec la liste de nœuds qui le contient. */
  #memberSlots(): Map<string, MemberSlot[]> {
    const slots = new Map<string, MemberSlot[]>();
    const add = (box: string, node: MemberSlot['node'],
      list: unknown[]): void => {
      const found = slots.get(box);
      if (found === undefined) {
        slots.set(box, [ { node, list } ]);
      } else {
        found.push({ node, list });
      }
    };
    const walk = (nodes: CstNode[]): void => {
      for (const node of nodes) {
        if (node.kind === 'namespace') {
          walk(node.children);
        } else if (node.kind === 'class' || node.kind === 'entity') {
          for (const child of node.children) {
            if (child.kind === 'member' || child.kind === 'attribute') {
              add(node.name, child, node.children);
            }
          }
        } else if (node.kind === 'memberline') {
          add(node.target, node, nodes);
        }
      }
    };
    walk(this.#parsed.nodes);
    return slots;
  }

  /** Les nœuds de membres de chaque boîte, par rang. */
  #memberNodesByBox(): Map<string, object[]> {
    const nodes = new Map<string, object[]>();
    for (const [ box, slots ] of this.#memberSlots()) {
      nodes.set(box, slots.map((slot) => slot.node));
    }
    return nodes;
  }

  /** Après un ajout, un retrait ou un déplacement de membres, les
   * rangs ont pu changer : chaque entrée d'annexe `<boîte>#<rang>`
   * suit son membre (repéré par son nœud, `replaced` donnant le
   * nouveau nœud d'un membre converti) ; celle d'un membre retiré
   * part avec lui. Rend les ids qui changent (ancien → nouveau). */
  #remapMemberExtend(
    before: Map<string, object[]>,
    replaced = new Map<object, object>()
  ): Map<string, string> {
    const after = this.#memberNodesByBox();
    const renames = new Map<string, string>();
    for (const [ box, oldNodes ] of before) {
      const newRank = new Map<object, number>(
        (after.get(box) ?? []).map((node, rank) => [ node, rank ]));
      const moved: Array<[ number, ExtendEntry ]> = [];
      oldNodes.forEach((node, rank) => {
        const key = `${ box }#${ rank }`;
        const target = newRank.get(replaced.get(node) ?? node);
        if (target !== undefined && target !== rank) {
          renames.set(key, `${ box }#${ target }`);
        }
        const entry = this.#extend.items[key];
        if (entry !== undefined) {
          delete this.#extend.items[key];
          if (target !== undefined) {
            moved.push([ target, entry ]);
          }
        }
      });
      for (const [ target, entry ] of moved) {
        this.#extend.items[`${ box }#${ target }`] = entry;
      }
    }
    return renames;
  }

  /** Le nœud du membre de rang `rank` de la boîte `boxId` (même
   * ordre que le modèle), null s'il n'existe pas. */
  #memberNodeAt(
    boxId: string,
    rank: number
  ): MemberNode | MemberLineNode | AttributeNode | null {
    return this.#memberSlots().get(boxId)?.[rank]?.node ?? null;
  }

  /** Le texte Mermaid d'un membre (`+String nom`, `+total() Decimal`,
   * `string id PK "commentaire"`), tel que l'édition sur place le
   * montre ; null si l'id n'est pas un membre du texte. */
  memberSource(id: string): string | null {
    const sharp = id.lastIndexOf('#');
    const rank = Number(id.slice(sharp + 1));
    if (sharp < 0 || !Number.isInteger(rank)) {
      return null;
    }
    const node = this.#memberNodeAt(id.slice(0, sharp), rank);
    if (node === null) {
      return null;
    }
    if (node.kind !== 'attribute') {
      return decodeEntities(node.text);
    }
    const keys = node.keys.length > 0 ? ` ${ node.keys.join(', ') }` : '';
    const comment = node.comment !== null
      ? ` "${ decodeEntities(node.comment) }"`
      : '';
    return `${ node.type } ${ node.name }${ keys }${ comment }`;
  }

  /** Déplace le membre `id` au rang `index` de sa boîte (borné) : les
   * autres membres se décalent, leurs entrées d'annexe suivent. Le
   * membre garde sa forme (bloc ou ligne `X : …`) sauf s'il rejoint
   * des membres écrits dans l'autre forme. Rend les ids qui changent
   * (ancien → nouveau). */
  moveMember(id: string, index: number): Map<string, string> {
    const sharp = id.lastIndexOf('#');
    const box = sharp < 0 ? '' : id.slice(0, sharp);
    const rank = Number(id.slice(sharp + 1));
    const slots = this.#memberSlots().get(box) ?? [];
    if (sharp < 0 || !Number.isInteger(rank) || slots[rank] === undefined) {
      throw new UrbanClassError(
        'UNKNOWN_ID', `membre inconnu : ${ id }`, { id });
    }
    if (typeof index !== 'number' || !Number.isFinite(index)) {
      throw new TypeError('index doit être un nombre');
    }
    const target = Math.max(0, Math.min(slots.length - 1, Math.trunc(index)));
    if (target === rank) {
      return new Map();
    }
    this.touch();
    const before = this.#memberNodesByBox();
    const moving = slots[rank];
    moving.list.splice(moving.list.indexOf(moving.node), 1);
    const rest = slots.filter((_, at) => at !== rank);
    const after = target >= rest.length;
    const anchor = after ? rest[rest.length - 1] : rest[target];
    let node: MemberSlot['node'] = moving.node;
    const replaced = new Map<object, object>();
    if (node.kind === 'memberline' && anchor.node.kind === 'member') {
      node = {
        kind: 'member', raw: '', indent: anchor.node.indent,
        text: node.text, dirty: true
      };
      replaced.set(moving.node, node);
    } else if (node.kind === 'member' && anchor.node.kind === 'memberline') {
      node = {
        kind: 'memberline', raw: '', indent: anchor.node.indent,
        target: box, text: node.text, dirty: true
      };
      replaced.set(moving.node, node);
    }
    const at = anchor.list.indexOf(anchor.node);
    anchor.list.splice(after ? at + 1 : at, 0, node);
    return this.#remapMemberExtend(before, replaced);
  }

  /** Modifie un membre (class : visibilité, nom, type, paramètres,
   * classificateur) ou un attribut d'entité (er : type, nom, clés,
   * commentaire) — update(id, patch), fenêtre de propriétés. L'id
   * `<boîte>#<rang>` ne change pas : le rang est stable. */
  setMember(id: string, patch: {
    visibility?: Member['visibility'];
    name?: string;
    type?: string | null;
    parameters?: string | null;
    classifier?: Member['classifier'];
    keys?: string[];
    comment?: string | null;
  }): void {
    const hash = id.indexOf('#');
    const boxId = hash === -1 ? id : id.slice(0, hash);
    const rank = hash === -1 ? -1 : Number(id.slice(hash + 1));
    const node = Number.isInteger(rank) && rank >= 0
      ? this.#memberNodeAt(boxId, rank)
      : null;
    if (node === null) {
      throw new UrbanClassError(
        'UNKNOWN_ID', `membre inconnu : ${ id }`, { id });
    }
    if (patch.name !== undefined && patch.name.trim() === '') {
      throw new UrbanClassError(
        'PARSE_ERROR', 'membre sans nom', { id });
    }
    this.touch();
    if (node.kind === 'attribute') {
      if (patch.type !== undefined) {
        node.type = patch.type === null || patch.type === ''
          ? 'string'
          : patch.type;
      }
      if (patch.name !== undefined) {
        node.name = patch.name;
      }
      if (patch.keys !== undefined) {
        node.keys = patch.keys.filter((key) =>
          [ 'PK', 'FK', 'UK' ].includes(key));
      }
      if (patch.comment !== undefined) {
        node.comment = patch.comment === '' ? null : patch.comment;
      }
      node.dirty = true;
      return;
    }
    const current = parseMemberText(node.text);
    const merged: ParsedMember = {
      kind: current.kind,
      visibility: patch.visibility !== undefined
        ? patch.visibility
        : current.visibility,
      name: patch.name ?? current.name,
      type: patch.type !== undefined
        ? (patch.type === '' ? null : patch.type)
        : current.type,
      parameters: patch.parameters !== undefined
        ? patch.parameters
        : current.parameters,
      classifier: patch.classifier !== undefined
        ? patch.classifier
        : current.classifier
    };
    merged.kind = merged.parameters !== null ? 'method' : 'attribute';
    node.text = memberTextOf(merged);
    node.dirty = true;
  }

  /** Modifie le libellé d'une boîte (update(id, { label })) ; vide :
   * le libellé disparaît et la boîte affiche son nom. */
  setBoxLabel(id: string, label: string): void {
    if (!this.#boxIds().has(id)) {
      throw new UrbanClassError(
        'UNKNOWN_ID', `boîte inconnue : ${ id }`, { id });
    }
    const value = label === '' || label === id ? null : label;
    const decls: Array<ClassDeclNode | EntityNode> = [];
    const walk = (nodes: CstNode[]): void => {
      for (const node of nodes) {
        if ((node.kind === 'class' || node.kind === 'entity')
          && node.name === id) {
          decls.push(node);
        } else if (node.kind === 'namespace') {
          walk(node.children);
        }
      }
    };
    walk(this.#parsed.nodes);

    if (decls.length === 0) {
      // boîte implicite (extrémité de relation) : le libellé demande
      // une déclaration
      if (value === null) {
        return;
      }
      this.touch();
      if (this.#parsed.genre === 'class') {
        this.#parsed.nodes.push({
          kind: 'class', raw: '', indent: '  ', name: id, label: value,
          generic: null, hasBlock: false, children: [], closeRaw: null,
          dirty: true
        } satisfies ClassDeclNode);
      } else {
        (this.#parsed.nodes as ErCstNode[]).push({
          kind: 'entity', raw: '', indent: '  ', name: id, label: value,
          labelBare: false, hasBlock: false, children: [],
          closeRaw: null, dirty: true
        } satisfies EntityNode);
      }
      return;
    }

    this.touch();
    const labeled = decls.filter((decl) => decl.label !== null);
    if (value === null) {
      // retirer : partout où il est écrit
      for (const decl of labeled) {
        decl.label = null;
        decl.dirty = true;
      }
      return;
    }
    // le modèle retient le dernier libellé rencontré : écrire sur la
    // dernière déclaration qui en porte un, sinon sur la première
    const target = labeled.length > 0
      ? labeled[labeled.length - 1]
      : decls[0];
    target.label = value;
    if (target.kind === 'entity') {
      target.labelBare = false;
    }
    target.dirty = true;
  }

  /** Modifie le texte d'une note (update(id, { text })). */
  setNoteText(id: string, text: string): void {
    let found: NoteNode | null = null;
    const walk = (nodes: CstNode[]): void => {
      for (const node of nodes) {
        if (node.kind === 'note' && node.idTag.id === id) {
          found = node;
        } else if (node.kind === 'namespace') {
          walk(node.children);
        }
      }
    };
    walk(this.#parsed.nodes);
    if (found === null) {
      throw new UrbanClassError(
        'UNKNOWN_ID', `note inconnue : ${ id }`, { id });
    }
    this.touch();
    (found as NoteNode).text = text;
    (found as NoteNode).dirty = true;
  }

  // -------------------------------------------------------------------
  // Insertion et retrait (contrat, methodes insertBox / insertMember /
  // insertRelation / insertNote / remove)
  // -------------------------------------------------------------------

  /** Les ids des boîtes du modèle (déclarées ou implicites). */
  #boxIds(): Set<string> {
    return new Set(this.getModel().boxes.map((box) => box.id));
  }

  /** Première déclaration de la boîte `name` (class : namespaces
   * compris), ou null si la boîte n'existe qu'implicitement. */
  #findBoxDecl(name: string): ClassDeclNode | EntityNode | null {
    let found: ClassDeclNode | EntityNode | null = null;
    const walk = (nodes: CstNode[]): void => {
      for (const node of nodes) {
        if (found !== null) {
          return;
        }
        if ((node.kind === 'class' || node.kind === 'entity')
          && node.name === name) {
          found = node;
        } else if (node.kind === 'namespace') {
          walk(node.children);
        }
      }
    };
    walk(this.#parsed.nodes);
    return found;
  }

  /** Ajoute une boîte (classe ou entité) à la fin du texte. */
  insertBox(id: string, label: string | null): void {
    const nameRe = this.#parsed.genre === 'class'
      ? /^[A-Za-z0-9_.]+$/
      : /^[A-Za-z0-9_-]+$/;
    if (!nameRe.test(id)) {
      throw new UrbanClassError(
        'PARSE_ERROR', `nom de boîte invalide en Mermaid : ${ id }`,
        { id });
    }
    if (this.#boxIds().has(id)) {
      throw new UrbanClassError(
        'DUPLICATE_ID', `la boîte existe déjà : ${ id }`, { id });
    }
    this.touch();
    if (this.#parsed.genre === 'class') {
      const node: ClassDeclNode = {
        kind: 'class',
        raw: '',
        indent: '  ',
        name: id,
        label: label === id ? null : label,
        generic: null,
        hasBlock: false,
        children: [],
        closeRaw: null,
        dirty: true
      };
      this.#parsed.nodes.push(node);
    } else {
      const node: EntityNode = {
        kind: 'entity',
        raw: '',
        indent: '  ',
        name: id,
        label: label === id ? null : label,
        labelBare: false,
        hasBlock: false,
        children: [],
        closeRaw: null,
        dirty: true
      };
      (this.#parsed.nodes as ErCstNode[]).push(node);
    }
  }

  /** Rang (modèle) du membre porté par `node` dans la boîte `boxId` :
   * même ordre de parcours que la construction du modèle. */
  #memberRank(boxId: string, target: object): number {
    return (this.#memberSlots().get(boxId) ?? [])
      .findIndex((slot) => slot.node === target);
  }

  /** Ajoute un membre (class) ou un attribut (er) à une boîte, au rang
   * `index` de la boîte (fin par défaut). Le membre prend la forme de
   * ses voisins : dans le bloc `{ … }`, ou en ligne `X : …` si les
   * membres de la boîte sont écrits ainsi ; une boîte sans membre
   * reçoit un bloc. Les rangs suivants se décalent, leurs entrées
   * d'annexe suivent. Rend l'id du membre (`<boîte>#<rang>`). */
  insertMember(
    boxId: string,
    member: Partial<Member> & { name: string },
    index?: number
  ): string {
    if (!this.#boxIds().has(boxId)) {
      throw new UrbanClassError(
        'UNKNOWN_ID', `boîte inconnue : ${ boxId }`, { id: boxId });
    }
    if (typeof member.name !== 'string' || member.name.trim() === '') {
      throw new UrbanClassError(
        'PARSE_ERROR', 'membre sans nom', { id: boxId });
    }
    this.touch();
    const before = this.#memberNodesByBox();
    const text = this.#parsed.genre === 'class'
      ? memberTextOf({
        kind: member.kind === 'method' ? 'method' : 'attribute',
        visibility: member.visibility ?? null,
        name: member.name,
        type: member.type ?? null,
        parameters: member.parameters ?? null,
        classifier: member.classifier ?? null
      })
      : null;
    const attribute = (indent: string): AttributeNode => {
      const keys = (member as { keys?: string[] }).keys ?? [];
      return {
        kind: 'attribute',
        raw: '',
        indent,
        type: member.type ?? 'string',
        name: member.name,
        keys: keys.filter((key) => [ 'PK', 'FK', 'UK' ].includes(key)),
        comment: (member as { comment?: string | null }).comment ?? null,
        dirty: true
      };
    };
    const slots = this.#memberSlots().get(boxId) ?? [];
    let child: MemberSlot['node'];
    if (slots.length > 0) {
      // à côté du membre de rang `index` (avant lui), ou après le
      // dernier : même liste, même forme, même indentation
      const after = index === undefined || index >= slots.length;
      const anchor = after
        ? slots[slots.length - 1]
        : slots[Math.max(0, index)];
      const like = anchor.node;
      child = like.kind === 'attribute'
        ? attribute(like.indent)
        : like.kind === 'memberline'
          ? {
            kind: 'memberline', raw: '', indent: like.indent,
            target: boxId, text: text!, dirty: true
          }
          : {
            kind: 'member', raw: '', indent: like.indent,
            text: text!, dirty: true
          };
      const at = anchor.list.indexOf(like);
      anchor.list.splice(after ? at + 1 : at, 0, child);
    } else {
      let decl = this.#findBoxDecl(boxId);
      if (decl === null) {
        // boîte implicite (extrémité de relation) : on la déclare
        this.insertBox(boxId, null);
        decl = this.#findBoxDecl(boxId)!;
      }
      if (!decl.hasBlock) {
        decl.hasBlock = true;
        decl.dirty = true;
        if (decl.closeRaw === null) {
          decl.closeRaw = `${ decl.indent }}`;
        }
      }
      const childIndent = `${ decl.indent }  `;
      child = text !== null
        ? {
          kind: 'member', raw: '', indent: childIndent, text, dirty: true
        }
        : attribute(childIndent);
      (decl.children as unknown[]).push(child);
    }
    this.#remapMemberExtend(before);
    return `${ boxId }#${ this.#memberRank(boxId, child) }`;
  }

  /** Résout une extrémité de relation : nom de boîte, ou `{ cle }`
   * vers la boîte dont l'annexe porte `reference.cle` (unique). */
  #resolveEnd(end: string | { cle: string }, boxes: Set<string>): string {
    if (typeof end === 'string') {
      if (!boxes.has(end)) {
        throw new UrbanClassError(
          'UNKNOWN_ID', `boîte inconnue : ${ end }`, { id: end });
      }
      return end;
    }
    const cle = end.cle;
    const found = [ ...boxes ].filter((id) =>
      this.#extend.items[id]?.reference?.cle === cle);
    if (found.length === 0) {
      throw new UrbanClassError('UNKNOWN_ID',
        `aucune boîte ne porte la clef : ${ cle }`, { id: cle });
    }
    if (found.length > 1) {
      throw new UrbanClassError('DUPLICATE_ID',
        `plusieurs boîtes portent la clef : ${ cle }`, { id: cle });
    }
    return found[0];
  }

  /** Ajoute une relation entre deux boîtes existantes — nommées, ou
   * désignées par `{ cle }` (reference.cle d'annexe). Rend son id. */
  insertRelation(spec: {
    from: string | { cle: string };
    to: string | { cle: string };
    type?: ClassRelationType;
    label?: string;
    cardinality?: { from?: string | null; to?: string | null };
    identifying?: boolean;
  }): string {
    const boxes = this.#boxIds();
    const from = this.#resolveEnd(spec.from, boxes);
    const to = this.#resolveEnd(spec.to, boxes);
    if (this.#parsed.genre === 'class') {
      /** Jeton canonique de chaque type, `from` à gauche. */
      const type = spec.type ?? 'association';
      const arrow = CLASS_ARROW_TOKENS[type];
      if (arrow === undefined) {
        throw new UrbanClassError(
          'PARSE_ERROR', `type de relation inconnu : ${ spec.type }`);
      }
      this.touch();
      const id = generateId('relation', this.#parsed.seenIds,
        `insert:${ from } ${ arrow } ${ to }`);
      const node: ClassRelationNode = {
        kind: 'relation',
        raw: '',
        indent: '  ',
        idTag: { raw: null, id, regenerated: false },
        left: from,
        right: to,
        arrow,
        type,
        from,
        to,
        leftCard: spec.cardinality?.from ?? null,
        rightCard: spec.cardinality?.to ?? null,
        label: spec.label ?? '',
        dirty: true
      };
      this.#parsed.nodes.push(node);
      return id;
    }
    const CARDS = ER_CARDINALITIES;
    // défauts du contrat : exactly-one → zero-or-more
    const fromCard = (spec.cardinality?.from ?? 'exactly-one'
    ) as ErCardinality;
    const toCard = (spec.cardinality?.to ?? 'zero-or-more'
    ) as ErCardinality;
    if (!CARDS.includes(fromCard) || !CARDS.includes(toCard)) {
      throw new UrbanClassError(
        'PARSE_ERROR', 'cardinalité er inconnue (zero-or-one,'
        + ' exactly-one, zero-or-more, one-or-more)');
    }
    this.touch();
    const id = generateId('relation', this.#parsed.seenIds,
      `insert:${ from } -- ${ to }`);
    const node: ErRelationNode = {
      kind: 'errelation',
      raw: '',
      indent: '  ',
      idTag: { raw: null, id, regenerated: false },
      from,
      to,
      fromCard,
      toCard,
      identifying: spec.identifying ?? true,
      notation: 'symbolic',
      label: spec.label ?? '',
      labelQuoted: true,
      dirty: true
    };
    (this.#parsed.nodes as ErCstNode[]).push(node);
    return id;
  }

  /** Ajoute une note (genre class seulement). Rend son id. */
  insertNote(spec: { for?: string; text: string }): string {
    if (this.#parsed.genre !== 'class') {
      throw new UrbanClassError(
        'GENRE_MISMATCH', 'les notes sont propres au genre class');
    }
    if (spec.for !== undefined && !this.#boxIds().has(spec.for)) {
      throw new UrbanClassError(
        'UNKNOWN_ID', `boîte inconnue : ${ spec.for }`, { id: spec.for });
    }
    this.touch();
    const id = generateId('note', this.#parsed.seenIds,
      `insert:note:${ spec.for ?? '' }:${ spec.text }`);
    const node: NoteNode = {
      kind: 'note',
      raw: '',
      indent: '  ',
      idTag: { raw: null, id, regenerated: false },
      for: spec.for ?? null,
      text: spec.text,
      dirty: true
    };
    this.#parsed.nodes.push(node);
    return id;
  }

  /** Retire des items : boîtes (avec leurs relations et notes
   * rattachées), membres, relations, notes. Les entrées d'annexe des
   * ids retirés sont retirées aussi. */
  remove(ids: string[]): void {
    const known = new Set(this.getModelItems().map((item) => item.id));
    for (const id of ids) {
      if (!known.has(id)) {
        throw new UrbanClassError(
          'UNKNOWN_ID', `élément inconnu : ${ id }`, { id });
      }
    }
    this.touch();
    const before = this.#memberNodesByBox();
    const removed = new Set(ids);
    const boxIds = new Set(
      this.getModel().boxes.map((box) => box.id)
        .filter((id) => removed.has(id)));

    // membres à retirer : leur nœud, repéré par le rang du modèle
    const memberNodes = new Set<object>();
    const walkMembers = (nodes: CstNode[]): void => {
      const counts = new Map<string, number>();
      const next = (box: string): number => {
        const rank = counts.get(box) ?? 0;
        counts.set(box, rank + 1);
        return rank;
      };
      const visit = (list: CstNode[]): void => {
        for (const node of list) {
          if (node.kind === 'namespace') {
            visit(node.children);
          } else if (node.kind === 'class' || node.kind === 'entity') {
            for (const child of node.children) {
              if (child.kind === 'member' || child.kind === 'attribute') {
                if (removed.has(`${ node.name }#${ next(node.name) }`)) {
                  memberNodes.add(child);
                }
              }
            }
          } else if (node.kind === 'memberline') {
            if (removed.has(`${ node.target }#${ next(node.target) }`)) {
              memberNodes.add(node);
            }
          }
        }
      };
      visit(nodes);
    };
    walkMembers(this.#parsed.nodes);

    const keep = (node: CstNode): boolean => {
      switch (node.kind) {
        case 'class':
        case 'entity':
          return !boxIds.has(node.name);
        case 'memberline':
          return !boxIds.has(node.target) && !memberNodes.has(node);
        case 'annotationline':
          return !boxIds.has(node.target);
        case 'relation': {
          const kept = !removed.has(node.idTag.id)
            && !boxIds.has(node.left) && !boxIds.has(node.right);
          if (!kept) {
            removed.add(node.idTag.id);
          }
          return kept;
        }
        case 'errelation': {
          const kept = !removed.has(node.idTag.id)
            && !boxIds.has(node.from) && !boxIds.has(node.to);
          if (!kept) {
            removed.add(node.idTag.id);
          }
          return kept;
        }
        case 'note': {
          const kept = !removed.has(node.idTag.id)
            && (node.for === null || !boxIds.has(node.for));
          if (!kept) {
            removed.add(node.idTag.id);
          }
          return kept;
        }
        default:
          return true;
      }
    };
    const filter = (nodes: CstNode[]): void => {
      for (let at = nodes.length - 1; at >= 0; at--) {
        const node = nodes[at];
        if (!keep(node)) {
          nodes.splice(at, 1);
          continue;
        }
        if (node.kind === 'namespace') {
          filter(node.children);
        } else if (node.kind === 'class' || node.kind === 'entity') {
          for (let child = node.children.length - 1; child >= 0;
            child--) {
            if (memberNodes.has(node.children[child])) {
              node.children.splice(child, 1);
            }
          }
        }
      }
    };
    filter(this.#parsed.nodes);

    // l'annexe des ids retirés part avec eux (pas d'orphelins créés) ;
    // celle des membres suit leur nouveau rang
    for (const id of removed) {
      delete this.#extend.items[id];
      this.#memoryPositions.delete(id);
      this.#provisionalPositions.delete(id);
    }
    this.#remapMemberExtend(before);
  }

  /** Renomme une boîte : réécrit toutes les lignes qui la citent
   * (déclaration, membres sur une ligne, annotations, relations,
   * notes) et déplace ses entrées d'annexe — celle de la boîte et
   * celles de ses membres (`<nom>#<rang>`) — sous le nouveau nom.
   * Le nom est l'identifiant d'une boîte : sans cela, position et
   * référence seraient perdues. Nom invalide → INVALID_NAME ; nom
   * déjà pris → DUPLICATE_ID ; une ligne non comprise par le parseur
   * qui cite l'ancien nom → RENAME_BLOCKED (la réécriture sans perte
   * ne sait pas la corriger ; un commentaire `%%` ne bloque pas). */
  rename(oldId: string, newId: string): void {
    if (newId === oldId) {
      return;
    }
    const model = this.getModel();
    if (!model.boxes.some((box) => box.id === oldId)) {
      throw new UrbanClassError(
        'UNKNOWN_ID', `boîte inconnue : ${ oldId }`, { id: oldId });
    }
    if (!NAME_PATTERNS[this.genre].test(newId)) {
      throw new UrbanClassError(
        'INVALID_NAME',
        `nom invalide pour un ${ this.genre === 'class'
          ? 'classDiagram' : 'erDiagram' } : ${ newId }`,
        { id: oldId });
    }
    if (model.boxes.some((box) => box.id === newId)) {
      throw new UrbanClassError(
        'DUPLICATE_ID', `nom déjà pris : ${ newId }`, { id: newId });
    }

    // une ligne gardée telle quelle (non comprise) qui cite le nom
    // ne serait pas réécrite : refuser plutôt que casser le document
    const escaped = oldId.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');
    const cites = new RegExp(
      `(^|[^A-Za-z0-9_.-])${ escaped }([^A-Za-z0-9_.-]|$)`);
    const blocking = (raw: string): boolean =>
      !/^\s*%%/.test(raw) && cites.test(raw);
    const scan = (nodes: CstNode[]): string | null => {
      for (const node of nodes) {
        if (node.kind === 'raw' && blocking(node.raw)) {
          return node.raw;
        }
        if (node.kind === 'namespace') {
          const found = scan(node.children);
          if (found !== null) {
            return found;
          }
        }
        if (node.kind === 'class' || node.kind === 'entity') {
          for (const child of node.children) {
            if (child.kind === 'raw' && blocking(child.raw)) {
              return child.raw;
            }
          }
        }
      }
      return null;
    };
    const line = scan(this.#parsed.nodes);
    if (line !== null) {
      throw new UrbanClassError(
        'RENAME_BLOCKED',
        `une ligne non comprise cite ${ oldId } : « ${
          excerpt(line.trim()) } »`,
        { id: oldId });
    }

    this.touch();
    const swap = (value: string): string =>
      value === oldId ? newId : value;
    const walk = (nodes: CstNode[]): void => {
      for (const node of nodes) {
        switch (node.kind) {
          case 'class':
          case 'entity':
            if (node.name === oldId) {
              node.name = newId;
              node.dirty = true;
            }
            break;
          case 'memberline':
            if (node.target === oldId) {
              node.target = newId;
              node.dirty = true;
            }
            break;
          case 'annotationline':
            if (node.target === oldId) {
              // pas de writer dédié (toujours écrit tel quel) :
              // reconstruire la ligne ici
              const indent = /^\s*/.exec(node.raw)?.[0] ?? '';
              node.target = newId;
              node.raw = `${ indent }<<${ node.value }>> ${ newId }`;
            }
            break;
          case 'relation':
            if (node.left === oldId || node.right === oldId) {
              node.left = swap(node.left);
              node.right = swap(node.right);
              node.from = swap(node.from);
              node.to = swap(node.to);
              node.dirty = true;
            }
            break;
          case 'errelation':
            if (node.from === oldId || node.to === oldId) {
              node.from = swap(node.from);
              node.to = swap(node.to);
              node.dirty = true;
            }
            break;
          case 'note':
            if (node.for === oldId) {
              node.for = newId;
              node.dirty = true;
            }
            break;
          case 'namespace':
            walk(node.children);
            break;
          default:
            break;
        }
      }
    };
    walk(this.#parsed.nodes);

    // l'annexe et les positions en mémoire suivent le nouveau nom
    const moved = (id: string): string => id === oldId
      ? newId
      : id.startsWith(`${ oldId }#`)
        ? `${ newId }${ id.slice(oldId.length) }`
        : id;
    for (const id of Object.keys(this.#extend.items)) {
      const next = moved(id);
      if (next !== id) {
        this.#extend.items[next] = this.#extend.items[id];
        delete this.#extend.items[id];
      }
    }
    for (const positions of
      [ this.#memoryPositions, this.#provisionalPositions ]) {
      for (const [ id, position ] of [ ...positions ]) {
        const next = moved(id);
        if (next !== id) {
          positions.delete(id);
          positions.set(next, position);
        }
      }
    }
  }
}
