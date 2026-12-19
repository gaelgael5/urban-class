/**
 * Lecture en temps linéaire des lignes de déclaration de classe,
 * d'annotation, de membre, de relation, d'entité et d'attribut
 * (src/model/lines.ts).
 *
 * Les anciennes expressions restent ici comme référence, avec « . »
 * écrit [^\n] : elles lisent alors la ligne comme le parseur Python.
 * Les nouvelles lectures doivent rendre les mêmes groupes sur toutes
 * les lignes courtes d'un petit alphabet piégeux, puis sur des lignes
 * tirées au hasard. Les lignes piégées, qui bloquaient la lecture
 * plusieurs minutes, se lisent maintenant en une fraction de seconde.
 */

import { describe, expect, it } from 'vitest';

import {
  ANNOTATION_LINE_RE,
  ANNOTATION_RE,
  ATTRIBUTE_RE,
  CLASS_DECL_RE,
  ENTITY_RE,
  matchClassRelation,
  MEMBER_LINE_RE
} from '../../src/model/lines.ts';
import { parseDiagram } from '../../src/model/parse.ts';

const ANY = '[^\\n]';
const REFERENCE = {
  decl: /^(\s*)class\s+([A-Za-z0-9_.]+)(~[^~]*~)?(\s*\[\s*"([^"]*)"\s*\])?\s*(\{)?\s*$/,
  annotation: /^(\s*)<<\s*([^>]*?)\s*>>\s*$/,
  annotation_line: /^(\s*)<<\s*([^>]*?)\s*>>\s+([A-Za-z0-9_.]+)\s*$/,
  member: new RegExp(
    String.raw`^(\s*)([A-Za-z0-9_.]+)\s*:\s*(${ ANY }*?)\s*$`),
  relation: new RegExp(
    String.raw`^(\s*)([A-Za-z0-9_.]+)(?:\s+"([^"]*)")?`
    + String.raw`\s*(<\|--|<\|\.\.|\*--|o--|<--|<\.\.`
    + String.raw`|--\|>|\.\.\|>|--\*|--o|-->|\.\.>|--|\.\.)\s*`
    + String.raw`(?:"([^"]*)"\s+)?([A-Za-z0-9_.]+)`
    + String.raw`(?:\s*:\s*(${ ANY }*?))?\s*$`),
  entity: /^(\s*)([A-Za-z0-9_-]+)(?:\s*\[\s*(?:"([^"]*)"|([^\]"]*?))\s*\])?\s*(\{)?\s*$/,
  attribute: new RegExp(
    String.raw`^(\s*)([A-Za-z0-9_~()\[\]]+)\s+([A-Za-z0-9_-]+)`
    + String.raw`((?:\s*,?\s*(?:PK|FK|UK))*)(?:\s+"([^"]*)")?\s*$`)
};
const LINEAR = {
  decl: CLASS_DECL_RE,
  annotation: ANNOTATION_RE,
  annotation_line: ANNOTATION_LINE_RE,
  member: MEMBER_LINE_RE,
  entity: ENTITY_RE,
  attribute: ATTRIBUTE_RE
};
/** Le groupe que la lecture rogne de ses blancs (à l'appel). */
const TRIMMED = { annotation: 1, annotation_line: 1, member: 2, entity: 3 };

function groups(found, trimmed) {
  if (found === null) {
    return null;
  }
  const values = found.slice(1).map((value) => value ?? null);
  if (trimmed !== undefined && values[trimmed] !== null) {
    values[trimmed] = values[trimmed].trim();
  }
  return values;
}

function before(kind, line) {
  // l'entité rognait déjà son libellé nu à l'appel
  return groups(REFERENCE[kind].exec(line),
    kind === 'entity' ? TRIMMED.entity : undefined);
}

function linear(kind, line) {
  if (kind === 'relation') {
    const found = matchClassRelation(line);
    return found && [
      found.indent, found.left, found.leftCard, found.arrow,
      found.rightCard, found.right, found.label
    ];
  }
  return groups(LINEAR[kind].exec(line), TRIMMED[kind]);
}

/** Les lignes dont la lecture diffère de la référence (au plus 5). */
function differences(kind, lines) {
  const found = [];
  for (const line of lines) {
    const expected = before(kind, line);
    const actual = linear(kind, line);
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      found.push({ line, expected, actual });
      if (found.length === 5) {
        break;
      }
    }
  }
  return found;
}

function* allLines(heads, alphabet, depth) {
  function* tails(size) {
    if (size === 0) {
      yield '';
      return;
    }
    for (const tail of tails(size - 1)) {
      for (const char of alphabet) {
        yield tail + char;
      }
    }
  }
  for (const head of heads) {
    for (let size = 0; size <= depth; size++) {
      yield* Array.from(tails(size), (tail) => head + tail);
    }
  }
}

// (genre, débuts de ligne, alphabet, longueur maximale de la suite)
const EXHAUSTIVE = [
  [ 'decl', [ 'class A', 'class', ' class A~T~' ], ' \r[]"{x', 5 ],
  [ 'annotation', [ '', ' ' ], '<> \ra', 6 ],
  [ 'annotation_line', [ '<<a>>', ' <<' ], '<> \rA.', 5 ],
  [ 'member', [ 'A', ' A.' ], ': \r\u2028x', 6 ],
  [ 'relation', [ 'A', ' A.', 'A ' ], 'o.-<>|*" :x', 5 ],
  [ 'relation', [ 'A -- B', 'A "1" ..' ], ' :"\rx', 5 ],
  [ 'entity', [ 'A', ' A-' ], '[]" \r{x', 5 ],
  [ 'attribute', [ 't n', ' t n-' ], 'PKF, "x', 5 ],
  [ 'attribute', [ 't', 't(x) n' ], ' PK,\t', 6 ]
];

const COMMON = [ ' ', ' ', '  ', '\t', '\r', '\u2028', '\u00a0', 'a', 'B',
  'é', ':', '"', 'x' ];
const RANDOM = {
  decl: [ [ 'class A', ' class B', 'class' ],
    [ ...COMMON, '~', '~T~', '[', ']', '["x"]', '{', '}', '.' ] ],
  annotation: [ [ '<<', ' <<', '' ], [ ...COMMON, '<<', '>>', '>', '<' ] ],
  annotation_line: [ [ '<<', ' <<a>>' ],
    [ ...COMMON, '<<', '>>', '>', 'A', '.' ] ],
  member: [ [ 'A', ' A.b', 'A :' ], [ ...COMMON, ':', '.', '+', '()' ] ],
  relation: [ [ 'A', ' A', 'A..' ],
    [ ...COMMON, 'o', '.', '..', '-', '--', '<|', '|>', '>', '<', '*',
      '"1"', 'B', ' : ' ] ],
  entity: [ [ 'A', ' A-b', 'A[' ], [ ...COMMON, '[', ']', '"', '{', '}', '-' ] ],
  attribute: [ [ 't n', ' t n', 't(x) n' ],
    [ ...COMMON, 'PK', 'FK', 'UK', 'P', 'K', ',', ', ', 'n', '-' ] ]
};

/** Générateur pseudo-aléatoire à graine (mulberry32) : tirages rejouables. */
function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function* randomLines(kind, count) {
  const [ heads, tokens ] = RANDOM[kind];
  const random = seeded(kind.length * 7919);
  const pick = (list) => list[Math.floor(random() * list.length)];
  for (let index = 0; index < count; index++) {
    let line = random() < 0.8 ? pick(heads) : '';
    const size = Math.floor(random() * 11);
    for (let token = 0; token < size; token++) {
      line += pick(tokens);
    }
    yield line;
  }
}

describe('lignes lues en temps linéaire', () => {
  for (const [ kind, heads, alphabet, depth ] of EXHAUSTIVE) {
    it(`${ kind } : toutes les lignes courtes de « ${ JSON.stringify(alphabet) } » `
      + 'se lisent comme avant', () => {
      expect(differences(kind, allLines(heads, [ ...alphabet ], depth)))
        .toEqual([]);
    });
  }

  for (const kind of Object.keys(RANDOM)) {
    it(`${ kind } : des lignes tirées au hasard se lisent comme avant`, () => {
      expect(differences(kind, randomLines(kind, 20000))).toEqual([]);
    });
  }

  const SIZE = 200000;
  const BLANKS = ' '.repeat(SIZE);
  const TRAPS = [
    `classDiagram\n  A${ '.'.repeat(SIZE) }!`,
    `classDiagram\n  A${ '.'.repeat(SIZE) }B!`,
    `classDiagram\n  A${ BLANKS }x`,
    `classDiagram\n  A --${ BLANKS }x`,
    `classDiagram\n  A -- B : a${ BLANKS }b`,
    `classDiagram\n  class A${ BLANKS }x`,
    `classDiagram\n  class A["x"]${ BLANKS }x`,
    `classDiagram\n  <<${ BLANKS }`,
    `classDiagram\n  class A {\n    <<${ BLANKS }\n  }`,
    `classDiagram\n  A : a${ BLANKS }b`,
    `erDiagram\n  A[${ BLANKS }`,
    `erDiagram\n  A${ BLANKS }x`,
    `erDiagram\n  A {\n    t n${ ' PK'.repeat(SIZE / 3 | 0) }!\n  }`,
    `erDiagram\n  A {\n    t n${ 'PK'.repeat(SIZE / 2) }!\n  }`,
    `erDiagram\n  A {\n    t n${ ' , PK'.repeat(SIZE / 5) } x\n  }`
  ];

  for (const text of TRAPS) {
    const label = JSON.stringify(text.split('\n')[1].slice(0, 16));
    it(`une ligne piégée se lit en moins d'une seconde : ${ label }`, () => {
      const started = performance.now();
      const parsed = parseDiagram(text);
      expect(parsed.ok).toBe(true);
      expect(performance.now() - started).toBeLessThan(1000);
    });
  }
});
