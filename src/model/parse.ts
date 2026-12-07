/**
 * Parseur Mermaid `classDiagram` / `erDiagram` → CST (arbre de
 * syntaxe concret).
 *
 * Le CST garde CHAQUE ligne d'origine telle quelle (`raw`) : la
 * réécriture sans modification rend exactement le texte d'entrée
 * (document.ts). Les constructions non prévues (`click`, `link`,
 * `callback`, `style`, `classDef`, `cssClass`…) deviennent des
 * lignes « inconnues », conservées à leur place, jamais supprimées.
 *
 * Identifiants (contrat, formats.diagramme.identifiants) : une boîte
 * est identifiée par son nom Mermaid ; un commentaire « %% @<id> »
 * sur la ligne JUSTE avant une relation ou une note appartient à cet
 * élément ; un membre est désigné par « <boîte>#<rang> ». Un élément
 * sans identifiant en reçoit un ici, en mémoire ; il n'est écrit
 * qu'à la première modification (document.ts).
 */

import { generateId, ID_COMMENT_RE } from './ids.ts';
import type { ErCardinality, Genre } from '../contract/types.ts';

/** Identifiant d'un élément : la ligne d'origine si elle existe. */
export interface IdTag {
  /** Ligne « %% @id » d'origine, ou null si l'id a été généré. */
  raw: string | null;
  id: string;
  /** true : id en doublon dans le texte, régénéré (avertissement). */
  regenerated: boolean;
}

/** Ligne conservée telle quelle (blanc, commentaire, inconnue…). */
export interface RawNode {
  kind: 'raw';
  raw: string;
}

/** `direction TB|BT|LR|RL`. */
export interface DirectionNode {
  kind: 'direction';
  raw: string;
  value: string;
}

/** Un membre dans un bloc `class X { … }` (une ligne). */
export interface MemberNode {
  kind: 'member';
  raw: string;
  indent: string;
  /** Texte du membre, tel quel (ex. « +String nom »). */
  text: string;
  dirty: boolean;
}

/** Ligne d'annotation dans un bloc : `<<interface>>`. */
export interface AnnotationNode {
  kind: 'annotation';
  raw: string;
  value: string;
}

export type ClassChildNode = MemberNode | AnnotationNode | RawNode;

/** Déclaration `class X`, avec ou sans bloc `{ … }`. */
export interface ClassDeclNode {
  kind: 'class';
  /** Ligne d'en-tête (`class X {` ou `class X`). */
  raw: string;
  indent: string;
  name: string;
  /** Libellé `class X["Libellé"]`, null sans libellé. */
  label: string | null;
  /** Générique `class X~T~`, null sans générique. */
  generic: string | null;
  hasBlock: boolean;
  children: ClassChildNode[];
  /** Ligne `}` du bloc, telle quelle. */
  closeRaw: string | null;
  dirty: boolean;
}

/** Membre déclaré sur une ligne : `X : +String nom`. */
export interface MemberLineNode {
  kind: 'memberline';
  raw: string;
  indent: string;
  target: string;
  /** Texte du membre après le « : ». */
  text: string;
  dirty: boolean;
}

/** Annotation sur une ligne à part : `<<interface>> X`. */
export interface AnnotationLineNode {
  kind: 'annotationline';
  raw: string;
  value: string;
  target: string;
}

/** Les 8 relations du contrat (genre class). */
export type ClassArrow =
  | 'inheritance' | 'composition' | 'aggregation' | 'association'
  | 'dependency' | 'realization' | 'link' | 'link-dashed';

/** Relation genre class : `A "1" *-- "0..*" B : contient`. */
export interface ClassRelationNode {
  kind: 'relation';
  raw: string;
  indent: string;
  idTag: IdTag;
  /** Extrémités telles qu'écrites (gauche, droite). */
  left: string;
  right: string;
  /** Token de flèche tel qu'écrit (ex. `<|--`, `*--`, `-->`). */
  arrow: string;
  /** Type canonique, et sens : `from` → `to` (marqueur côté to). */
  type: ClassArrow;
  from: string;
  to: string;
  /** Cardinalités telles qu'écrites, avec leurs guillemets. */
  leftCard: string | null;
  rightCard: string | null;
  label: string;
  dirty: boolean;
  /** true : champs structurels modifiés — réécrire toute la ligne. */
  full?: boolean;
}

/** Note genre class : `note "…"` ou `note for X "…"`. */
export interface NoteNode {
  kind: 'note';
  raw: string;
  indent: string;
  idTag: IdTag;
  for: string | null;
  text: string;
  dirty: boolean;
}

/** Bloc `namespace N { … }`. */
export interface NamespaceNode {
  kind: 'namespace';
  headerRaw: string;
  indent: string;
  name: string;
  children: ClassCstNode[];
  closeRaw: string;
}

export type ClassCstNode =
  | RawNode
  | DirectionNode
  | ClassDeclNode
  | MemberLineNode
  | AnnotationLineNode
  | ClassRelationNode
  | NoteNode
  | NamespaceNode;

/** Attribut d'entité : `type nom PK, FK "commentaire"`. */
export interface AttributeNode {
  kind: 'attribute';
  raw: string;
  indent: string;
  type: string;
  name: string;
  keys: string[];
  comment: string | null;
  dirty: boolean;
}

export type EntityChildNode = AttributeNode | RawNode;

/** Entité : `CLIENT { … }`, `CLIENT`, ou `c["Client"]`. */
export interface EntityNode {
  kind: 'entity';
  raw: string;
  indent: string;
  name: string;
  /** Alias `ENTITE["Libellé"]`, null sans alias. */
  label: string | null;
  /** true : alias écrit sans guillemets (`p[Person]`). */
  labelBare: boolean;
  hasBlock: boolean;
  children: EntityChildNode[];
  closeRaw: string | null;
  dirty: boolean;
}

/** Relation genre er, notation symbolique ou textuelle. */
export interface ErRelationNode {
  kind: 'errelation';
  raw: string;
  indent: string;
  idTag: IdTag;
  from: string;
  to: string;
  fromCard: ErCardinality;
  toCard: ErCardinality;
  identifying: boolean;
  /** Notation d'origine, conservée à la réécriture. */
  notation: 'symbolic' | 'text';
  label: string;
  /** true : libellé écrit entre guillemets. */
  labelQuoted: boolean;
  dirty: boolean;
  full?: boolean;
}

export type ErCstNode =
  | RawNode
  | DirectionNode
  | EntityNode
  | ErRelationNode;

export type CstNode = ClassCstNode | ErCstNode;

export interface ParseWarning {
  code: 'DUPLICATE_ID';
  message: string;
  id: string;
  line: number;
}

export interface ParseFailure {
  code: 'PARSE_ERROR' | 'UNSUPPORTED_DIAGRAM';
  message: string;
  line?: number;
}

export interface ParseSuccess {
  ok: true;
  genre: Genre;
  /** Ligne d'en-tête (`classDiagram` / `erDiagram`), telle quelle. */
  headerRaw: string;
  /** Lignes avant l'en-tête (vides, commentaires), telles quelles. */
  leading: string[];
  nodes: CstNode[];
  trailingNewline: boolean;
  direction: string | null;
  seenIds: Set<string>;
  warnings: ParseWarning[];
}

export type ParseResult = ParseSuccess | { ok: false; error: ParseFailure };

const CLASS_HEADER_RE = /^\s*classDiagram(-v2)?\s*$/;
const ER_HEADER_RE = /^\s*erDiagram\s*$/;
const COMMENT_RE = /^\s*%%/;
const BLANK_RE = /^\s*$/;
const DIRECTION_RE = /^(\s*)direction\s+(TB|BT|LR|RL)\s*$/;
const CLOSE_RE = /^\s*\}\s*$/;

/** `class X`, `class X["Libellé"]`, `class X~T~`, avec `{` final. */
const CLASS_DECL_RE =
  /^(\s*)class\s+([A-Za-z0-9_.]+)(~[^~]*~)?(\s*\[\s*"([^"]*)"\s*\])?\s*(\{)?\s*$/;

/** `<<interface>>` seul (dans un bloc). */
const ANNOTATION_RE = /^(\s*)<<\s*([^>]*?)\s*>>\s*$/;

/** `<<interface>> X` (hors bloc). */
const ANNOTATION_LINE_RE =
  /^(\s*)<<\s*([^>]*?)\s*>>\s+([A-Za-z0-9_.]+)\s*$/;

/** `X : +String nom` — membre sur une ligne. */
const MEMBER_LINE_RE = /^(\s*)([A-Za-z0-9_.]+)\s*:\s*(.*?)\s*$/;

/** `note for X "…"` puis `note "…"`. */
const NOTE_FOR_RE = /^(\s*)note\s+for\s+([A-Za-z0-9_.]+)\s+"([^"]*)"\s*$/;
const NOTE_RE = /^(\s*)note\s+"([^"]*)"\s*$/;

/** `namespace N {`. */
const NAMESPACE_RE = /^(\s*)namespace\s+([A-Za-z0-9_.]+)\s*\{\s*$/;

/**
 * Relation genre class :
 * `A "1" <token> "0..*" B : libellé` — le token décide du type.
 * Tokens reconnus (contrat, modele.Relation.type_class) :
 * marqueur à gauche (`<|--`, `<|..`, `*--`, `o--`, `<--`, `<..`) ou
 * à droite (`--|>`, `..|>`, `--*`, `--o`, `-->`, `..>`), lien nu
 * (`--`, `..`).
 */
const CLASS_RELATION_RE = new RegExp(
  '^(\\s*)([A-Za-z0-9_.]+)' // indent, gauche
  + '(?:\\s+"([^"]*)")?' // cardinalité gauche
  + '\\s*(<\\|--|<\\|\\.\\.|\\*--|o--|<--|<\\.\\.'
  + '|--\\|>|\\.\\.\\|>|--\\*|--o|-->|\\.\\.>|--|\\.\\.)\\s*'
  + '(?:"([^"]*)"\\s+)?' // cardinalité droite
  + '([A-Za-z0-9_.]+)' // droite
  + '(?:\\s*:\\s*(.*?))?\\s*$' // libellé
);

/** Type et sens d'un token de relation class. `fromLeft` : `from`
 * est l'extrémité gauche du texte. L'orientation canonique du
 * modèle : héritage et réalisation vont de l'enfant (`from`) vers le
 * parent (`to`, côté triangle) ; association et dépendance de la
 * source vers la cible (`to`, côté flèche) ; composition et
 * agrégation du tout (`from`, côté losange) vers la partie ; les
 * liens nus se lisent de gauche à droite. Le parseur Python applique
 * exactement la même table. */
const CLASS_ARROWS: Record<
  string, { type: ClassArrow; fromLeft: boolean }
> = {
  '<|--': { type: 'inheritance', fromLeft: false },
  '--|>': { type: 'inheritance', fromLeft: true },
  '<|..': { type: 'realization', fromLeft: false },
  '..|>': { type: 'realization', fromLeft: true },
  '*--': { type: 'composition', fromLeft: true },
  '--*': { type: 'composition', fromLeft: false },
  'o--': { type: 'aggregation', fromLeft: true },
  '--o': { type: 'aggregation', fromLeft: false },
  '<--': { type: 'association', fromLeft: false },
  '-->': { type: 'association', fromLeft: true },
  '<..': { type: 'dependency', fromLeft: false },
  '..>': { type: 'dependency', fromLeft: true },
  '--': { type: 'link', fromLeft: true },
  '..': { type: 'link-dashed', fromLeft: true }
};

/** Entité : `CLIENT`, `c["Client"]`, `p[Person]`, avec `{` final. */
const ENTITY_RE =
  /^(\s*)([A-Za-z0-9_-]+)(?:\s*\[\s*(?:"([^"]*)"|([^\]"]*?))\s*\])?\s*(\{)?\s*$/;

/** Attribut d'entité : `type nom PK, FK "commentaire"`. */
const ATTRIBUTE_RE = new RegExp(
  '^(\\s*)([A-Za-z0-9_~()\\[\\]]+)' // type
  + '\\s+([A-Za-z0-9_-]+)' // nom
  + '((?:\\s*,?\\s*(?:PK|FK|UK))*)' // clés
  + '(?:\\s+"([^"]*)")?\\s*$' // commentaire
);

/** Un attribut d'entité saisi seul (`string id PK "commentaire"`),
 * selon la même règle que le parseur ; null s'il n'en est pas un. */
export function parseAttributeText(text: string): {
  type: string;
  name: string;
  keys: string[];
  comment: string | null;
} | null {
  const attribute = ATTRIBUTE_RE.exec(text.trim());
  if (attribute === null) {
    return null;
  }
  return {
    type: attribute[2],
    name: attribute[3],
    keys: attribute[4].split(',').map((key) => key.trim())
      .filter((key) => key !== ''),
    comment: attribute[5] ?? null
  };
}

/** Cardinalités symboliques : côté gauche puis côté droit. */
const ER_LEFT_CARD: Record<string, ErCardinality> = {
  '|o': 'zero-or-one',
  '||': 'exactly-one',
  '}o': 'zero-or-more',
  '}|': 'one-or-more'
};
const ER_RIGHT_CARD: Record<string, ErCardinality> = {
  'o|': 'zero-or-one',
  '||': 'exactly-one',
  'o{': 'zero-or-more',
  '|{': 'one-or-more'
};

/** Relation er symbolique : `CLIENT ||--o{ COMMANDE : passe`. */
const ER_RELATION_RE = new RegExp(
  '^(\\s*)([A-Za-z0-9_-]+)\\s*'
  + '(\\|o|\\|\\||\\}o|\\}\\|)' // cardinalité gauche
  + '(--|\\.\\.)' // identifiante ou non
  + '(o\\||\\|\\||o\\{|\\|\\{)' // cardinalité droite
  + '\\s*([A-Za-z0-9_-]+)'
  + '\\s*:\\s*(?:"([^"]*)"|(\\S+))\\s*$' // libellé (obligatoire en er)
);

/** Alias textuels des cardinalités (Mermaid 11). */
const ER_TEXT_CARD: Record<string, ErCardinality> = {
  'zero or one': 'zero-or-one',
  'one or zero': 'zero-or-one',
  'exactly one': 'exactly-one',
  'only one': 'exactly-one',
  '1': 'exactly-one',
  'zero or more': 'zero-or-more',
  'zero or many': 'zero-or-more',
  'many(0)': 'zero-or-more',
  '0+': 'zero-or-more',
  'one or more': 'one-or-more',
  'one or many': 'one-or-more',
  'many(1)': 'one-or-more',
  '1+': 'one-or-more'
};

/** Relation er textuelle :
 * `CLIENT only one to zero or more COMMANDE : passe`
 * (`to` identifiante, `optionally to` non identifiante). */
const ER_TEXT_RELATION_RE = new RegExp(
  '^(\\s*)([A-Za-z0-9_-]+)\\s+'
  + '(zero or one|one or zero|exactly one|only one|1\\+|1'
  + '|zero or more|zero or many|many\\(0\\)|0\\+'
  + '|one or more|one or many|many\\(1\\))\\s+'
  + '(to|optionally to)\\s+'
  + '(zero or one|one or zero|exactly one|only one|1\\+|1'
  + '|zero or more|zero or many|many\\(0\\)|0\\+'
  + '|one or more|one or many|many\\(1\\))\\s+'
  + '([A-Za-z0-9_-]+)'
  + '\\s*:\\s*(?:"([^"]*)"|(\\S+))\\s*$'
);

/** Constructions connues de Mermaid mais hors modèle : conservées
 * comme lignes inconnues (contrat, formats.diagramme.lignes_inconnues). */
const UNKNOWN_PREFIX_RE =
  /^\s*(click|link|callback|style|classDef|cssClass)\b/;

interface Pending {
  idLine: { raw: string; id: string } | null;
}

/** Sépare le texte en lignes, en gardant la fin de ligne d'origine
 * hors du CST (les `\r` restent collés aux lignes, réécrits tels
 * quels). */
function splitLines(text: string): { lines: string[]; trailing: boolean } {
  const trailing = text.endsWith('\n');
  const body = trailing ? text.slice(0, -1) : text;
  return { lines: body === '' ? [] : body.split('\n'), trailing };
}

export function parseDiagram(text: string): ParseResult {
  const { lines, trailing } = splitLines(text);

  // 1. l'en-tête décide du genre
  let headerIndex = -1;
  let genre: Genre | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(/\r$/, '');
    if (BLANK_RE.test(line) || COMMENT_RE.test(line)) {
      continue;
    }
    if (CLASS_HEADER_RE.test(line)) {
      genre = 'class';
    } else if (ER_HEADER_RE.test(line)) {
      genre = 'er';
    }
    headerIndex = i;
    break;
  }
  if (genre === null) {
    return {
      ok: false,
      error: {
        code: 'UNSUPPORTED_DIAGRAM',
        message: 'le texte n’est ni un classDiagram ni un erDiagram',
        line: headerIndex >= 0 ? headerIndex + 1 : undefined
      }
    };
  }

  const leading = lines.slice(0, headerIndex);
  const headerRaw = lines[headerIndex];
  const body = lines.slice(headerIndex + 1);

  const seenIds = new Set<string>();
  const warnings: ParseWarning[] = [];

  const parsed = genre === 'class'
    ? parseClassBody(body, headerIndex + 2, seenIds, warnings)
    : parseErBody(body, headerIndex + 2, seenIds, warnings);
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }

  let direction: string | null = null;
  const findDirection = (nodes: CstNode[]): void => {
    for (const node of nodes) {
      if (node.kind === 'direction' && direction === null) {
        direction = node.value;
      } else if (node.kind === 'namespace') {
        findDirection(node.children);
      }
    }
  };
  findDirection(parsed.nodes);

  return {
    ok: true,
    genre,
    headerRaw,
    leading,
    nodes: parsed.nodes,
    trailingNewline: trailing,
    direction,
    seenIds,
    warnings
  };
}

type BodyResult =
  | { ok: true; nodes: CstNode[] }
  | { ok: false; error: ParseFailure };

/** Consomme une ligne d'identifiant en attente, générée sinon. */
function takeIdTag(
  pending: Pending,
  kind: 'relation' | 'note',
  seen: Set<string>,
  seed: string,
  line: number,
  warnings: ParseWarning[]
): IdTag {
  if (pending.idLine !== null) {
    const { raw, id } = pending.idLine;
    pending.idLine = null;
    if (seen.has(id)) {
      const regenerated = generateId(kind, seen, seed);
      warnings.push({
        code: 'DUPLICATE_ID',
        message: `identifiant « ${ id } » en double : régénéré en «`
          + ` ${ regenerated } »`,
        id: regenerated,
        line
      });
      return { raw, id: regenerated, regenerated: true };
    }
    seen.add(id);
    return { raw, id, regenerated: false };
  }
  return { raw: null, id: generateId(kind, seen, seed), regenerated: false };
}

/** Vide une ligne d'identifiant en attente vers un nœud brut. */
function flushPending(pending: Pending, nodes: CstNode[]): void {
  if (pending.idLine !== null) {
    nodes.push({ kind: 'raw', raw: pending.idLine.raw });
    pending.idLine = null;
  }
}

function parseClassBody(
  lines: string[],
  firstLineNumber: number,
  seenIds: Set<string>,
  warnings: ParseWarning[]
): BodyResult {
  const nodes: ClassCstNode[] = [];
  const pending: Pending = { idLine: null };

  // noms de classes déjà vus : les relations réfèrent par nom
  let index = 0;

  const readClassBlock = (decl: ClassDeclNode): ParseFailure | null => {
    while (index < lines.length) {
      const raw = lines[index];
      const line = raw.replace(/\r$/, '');
      index++;
      if (CLOSE_RE.test(line)) {
        decl.closeRaw = raw;
        return null;
      }
      const annotation = ANNOTATION_RE.exec(line);
      if (annotation !== null) {
        decl.children.push({
          kind: 'annotation', raw, value: annotation[2]
        });
        continue;
      }
      if (BLANK_RE.test(line) || COMMENT_RE.test(line)) {
        decl.children.push({ kind: 'raw', raw });
        continue;
      }
      const indent = /^(\s*)/.exec(line)![1];
      decl.children.push({
        kind: 'member',
        raw,
        indent,
        text: line.trim(),
        dirty: false
      });
    }
    return {
      code: 'PARSE_ERROR',
      message: `bloc « class ${ decl.name } { » jamais refermé`,
      line: firstLineNumber + index - 1
    };
  };

  const parseOne = (
    raw: string,
    container: ClassCstNode[],
    inNamespace: boolean
  ): ParseFailure | null => {
    const line = raw.replace(/\r$/, '');
    const lineNumber = firstLineNumber + index - 1;

    if (BLANK_RE.test(line)) {
      flushPending(pending, container);
      container.push({ kind: 'raw', raw });
      return null;
    }

    const idComment = ID_COMMENT_RE.exec(line);
    if (idComment !== null) {
      flushPending(pending, container);
      pending.idLine = { raw, id: idComment[2] };
      return null;
    }
    if (COMMENT_RE.test(line)) {
      flushPending(pending, container);
      container.push({ kind: 'raw', raw });
      return null;
    }

    const direction = DIRECTION_RE.exec(line);
    if (direction !== null) {
      flushPending(pending, container);
      container.push({ kind: 'direction', raw, value: direction[2] });
      return null;
    }

    if (UNKNOWN_PREFIX_RE.test(line) || line.includes(':::')) {
      flushPending(pending, container);
      container.push({ kind: 'raw', raw });
      return null;
    }

    const namespace = NAMESPACE_RE.exec(line);
    if (namespace !== null && !inNamespace) {
      flushPending(pending, container);
      const node: NamespaceNode = {
        kind: 'namespace',
        headerRaw: raw,
        indent: namespace[1],
        name: namespace[2],
        children: [],
        closeRaw: ''
      };
      while (index < lines.length) {
        const childRaw = lines[index];
        const childLine = childRaw.replace(/\r$/, '');
        index++;
        if (CLOSE_RE.test(childLine)) {
          node.closeRaw = childRaw;
          flushPending(pending, node.children);
          container.push(node);
          return null;
        }
        const failure = parseOne(childRaw, node.children, true);
        if (failure !== null) {
          return failure;
        }
      }
      return {
        code: 'PARSE_ERROR',
        message: `bloc « namespace ${ node.name } { » jamais refermé`,
        line: lineNumber
      };
    }

    const decl = CLASS_DECL_RE.exec(line);
    if (decl !== null) {
      flushPending(pending, container);
      const node: ClassDeclNode = {
        kind: 'class',
        raw,
        indent: decl[1],
        name: decl[2],
        generic: decl[3] !== undefined ? decl[3].slice(1, -1) : null,
        label: decl[5] ?? null,
        hasBlock: decl[6] === '{',
        children: [],
        closeRaw: null,
        dirty: false
      };
      if (node.hasBlock) {
        const failure = readClassBlock(node);
        if (failure !== null) {
          return failure;
        }
      }
      container.push(node);
      return null;
    }

    const relation = CLASS_RELATION_RE.exec(line);
    if (relation !== null) {
      const arrowInfo = CLASS_ARROWS[relation[4]];
      const left = relation[2];
      const right = relation[6];
      const seed = `${ lineNumber }:${ line.trim() }`;
      const idTag = takeIdTag(
        pending, 'relation', seenIds, seed, lineNumber, warnings);
      container.push({
        kind: 'relation',
        raw,
        indent: relation[1],
        idTag,
        left,
        right,
        arrow: relation[4],
        type: arrowInfo.type,
        from: arrowInfo.fromLeft ? left : right,
        to: arrowInfo.fromLeft ? right : left,
        leftCard: relation[3] ?? null,
        rightCard: relation[5] ?? null,
        label: relation[7] ?? '',
        dirty: false
      });
      return null;
    }

    const noteFor = NOTE_FOR_RE.exec(line);
    if (noteFor !== null) {
      const seed = `${ lineNumber }:${ line.trim() }`;
      const idTag = takeIdTag(
        pending, 'note', seenIds, seed, lineNumber, warnings);
      container.push({
        kind: 'note',
        raw,
        indent: noteFor[1],
        idTag,
        for: noteFor[2],
        text: noteFor[3],
        dirty: false
      });
      return null;
    }
    const note = NOTE_RE.exec(line);
    if (note !== null) {
      const seed = `${ lineNumber }:${ line.trim() }`;
      const idTag = takeIdTag(
        pending, 'note', seenIds, seed, lineNumber, warnings);
      container.push({
        kind: 'note',
        raw,
        indent: note[1],
        idTag,
        for: null,
        text: note[2],
        dirty: false
      });
      return null;
    }

    const annotationLine = ANNOTATION_LINE_RE.exec(line);
    if (annotationLine !== null) {
      flushPending(pending, container);
      container.push({
        kind: 'annotationline',
        raw,
        value: annotationLine[2],
        target: annotationLine[3]
      });
      return null;
    }

    const memberLine = MEMBER_LINE_RE.exec(line);
    if (memberLine !== null) {
      flushPending(pending, container);
      container.push({
        kind: 'memberline',
        raw,
        indent: memberLine[1],
        target: memberLine[2],
        text: memberLine[3],
        dirty: false
      });
      return null;
    }

    // construction non prévue : conservée telle quelle
    flushPending(pending, container);
    container.push({ kind: 'raw', raw });
    return null;
  };

  while (index < lines.length) {
    const raw = lines[index];
    index++;
    const failure = parseOne(raw, nodes, false);
    if (failure !== null) {
      return { ok: false, error: failure };
    }
  }
  flushPending(pending, nodes);
  return { ok: true, nodes };
}

function parseErBody(
  lines: string[],
  firstLineNumber: number,
  seenIds: Set<string>,
  warnings: ParseWarning[]
): BodyResult {
  const nodes: ErCstNode[] = [];
  const pending: Pending = { idLine: null };
  let index = 0;

  const readEntityBlock = (entity: EntityNode): ParseFailure | null => {
    while (index < lines.length) {
      const raw = lines[index];
      const line = raw.replace(/\r$/, '');
      index++;
      if (CLOSE_RE.test(line)) {
        entity.closeRaw = raw;
        return null;
      }
      if (BLANK_RE.test(line) || COMMENT_RE.test(line)) {
        entity.children.push({ kind: 'raw', raw });
        continue;
      }
      const attribute = ATTRIBUTE_RE.exec(line);
      if (attribute !== null) {
        const keys = attribute[4]
          .split(',')
          .map((key) => key.trim())
          .filter((key) => key !== '');
        entity.children.push({
          kind: 'attribute',
          raw,
          indent: attribute[1],
          type: attribute[2],
          name: attribute[3],
          keys,
          comment: attribute[5] ?? null,
          dirty: false
        });
        continue;
      }
      // ligne d'attribut non comprise : conservée telle quelle
      entity.children.push({ kind: 'raw', raw });
    }
    return {
      code: 'PARSE_ERROR',
      message: `bloc « ${ entity.name } { » jamais refermé`,
      line: firstLineNumber + index - 1
    };
  };

  while (index < lines.length) {
    const raw = lines[index];
    const line = raw.replace(/\r$/, '');
    const lineNumber = firstLineNumber + index;
    index++;

    if (BLANK_RE.test(line)) {
      flushPending(pending, nodes);
      nodes.push({ kind: 'raw', raw });
      continue;
    }
    const idComment = ID_COMMENT_RE.exec(line);
    if (idComment !== null) {
      flushPending(pending, nodes);
      pending.idLine = { raw, id: idComment[2] };
      continue;
    }
    if (COMMENT_RE.test(line)) {
      flushPending(pending, nodes);
      nodes.push({ kind: 'raw', raw });
      continue;
    }
    const direction = DIRECTION_RE.exec(line);
    if (direction !== null) {
      flushPending(pending, nodes);
      nodes.push({ kind: 'direction', raw, value: direction[2] });
      continue;
    }
    if (UNKNOWN_PREFIX_RE.test(line)) {
      flushPending(pending, nodes);
      nodes.push({ kind: 'raw', raw });
      continue;
    }

    const relation = ER_RELATION_RE.exec(line);
    if (relation !== null) {
      const seed = `${ lineNumber - 1 }:${ line.trim() }`;
      const idTag = takeIdTag(
        pending, 'relation', seenIds, seed, lineNumber - 1, warnings);
      nodes.push({
        kind: 'errelation',
        raw,
        indent: relation[1],
        idTag,
        from: relation[2],
        to: relation[6],
        fromCard: ER_LEFT_CARD[relation[3]],
        toCard: ER_RIGHT_CARD[relation[5]],
        identifying: relation[4] === '--',
        notation: 'symbolic',
        label: relation[7] ?? relation[8] ?? '',
        labelQuoted: relation[7] !== undefined,
        dirty: false
      });
      continue;
    }

    const textRelation = ER_TEXT_RELATION_RE.exec(line);
    if (textRelation !== null) {
      const seed = `${ lineNumber - 1 }:${ line.trim() }`;
      const idTag = takeIdTag(
        pending, 'relation', seenIds, seed, lineNumber - 1, warnings);
      nodes.push({
        kind: 'errelation',
        raw,
        indent: textRelation[1],
        idTag,
        from: textRelation[2],
        to: textRelation[6],
        fromCard: ER_TEXT_CARD[textRelation[3]],
        toCard: ER_TEXT_CARD[textRelation[5]],
        identifying: textRelation[4] === 'to',
        notation: 'text',
        label: textRelation[7] ?? textRelation[8] ?? '',
        labelQuoted: textRelation[7] !== undefined,
        dirty: false
      });
      continue;
    }

    const entity = ENTITY_RE.exec(line);
    if (entity !== null) {
      flushPending(pending, nodes);
      const bareLabel = entity[4] !== undefined
        ? entity[4].trim()
        : undefined;
      const node: EntityNode = {
        kind: 'entity',
        raw,
        indent: entity[1],
        name: entity[2],
        label: entity[3] ?? bareLabel ?? null,
        labelBare: entity[3] === undefined && bareLabel !== undefined,
        hasBlock: entity[5] === '{',
        children: [],
        closeRaw: null,
        dirty: false
      };
      if (node.hasBlock) {
        const failure = readEntityBlock(node);
        if (failure !== null) {
          return { ok: false, error: failure };
        }
      }
      nodes.push(node);
      continue;
    }

    // construction non prévue : conservée telle quelle
    flushPending(pending, nodes);
    nodes.push({ kind: 'raw', raw });
  }
  flushPending(pending, nodes);
  return { ok: true, nodes };
}
