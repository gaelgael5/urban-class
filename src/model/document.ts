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
  DiagramExtend,
  Entity,
  EntityAttribute,
  ExtendEntry,
  Item,
  Member,
  Note,
  Position,
  Relation
} from '../contract/types.ts';
import { UrbanClassError } from '../errors.ts';
import { cloneExtend, emptyExtend, mergeEntry } from './extend.ts';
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
import { decodeEntities, encodeText } from './text.ts';

/** Un membre analysé depuis son texte Mermaid. */
interface ParsedMember {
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
    this.#memoryPositions.set(id, { ...position });
  }

  /** L'entrée d'annexe d'un item (copie), vide si absente. */
  extendOf(id: string): ExtendEntry {
    const entry = this.#extend.items[id];
    return entry === undefined
      ? {}
      : JSON.parse(JSON.stringify(entry)) as ExtendEntry;
  }

  /** La position stockée dans l'annexe, sinon mémorisée, sinon null. */
  positionOf(id: string): Position | null {
    const entry = this.#extend.items[id];
    const stored = entry?.position;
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
      ? `["${ encodeText(node.label) }"]`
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
    const text = encodeText(node.text);
    return node.for !== null
      ? `${ node.indent }note for ${ node.for } "${ text }"`
      : `${ node.indent }note "${ text }"`;
  }

  #entityHeader(node: EntityNode): string {
    const label = node.label === null
      ? ''
      : node.labelBare
        ? `[${ node.label }]`
        : `["${ encodeText(node.label) }"]`;
    const open = node.hasBlock ? ' {' : '';
    return `${ node.indent }${ node.name }${ label }${ open }`;
  }

  #attributeLine(node: AttributeNode): string {
    const keys = node.keys.length > 0 ? ` ${ node.keys.join(', ') }` : '';
    const comment = node.comment !== null
      ? ` "${ encodeText(node.comment) }"`
      : '';
    return `${ node.indent }${ node.type } ${ node.name }${ keys }${
      comment }`;
  }

  #erRelationLine(node: ErRelationNode): string {
    const label = node.labelQuoted || /\s/.test(node.label)
      || node.label === ''
      ? `"${ encodeText(node.label) }"`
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
}
