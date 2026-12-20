/**
 * Import PlantUML en temps linéaire (src/convert/plantUmlLines.ts,
 * src/convert/fromPlantUml.ts et sanitizeName).
 *
 * Les anciennes expressions restent ici comme référence. Les nouvelles
 * fonctions doivent rendre les mêmes résultats sur toutes les lignes
 * courtes d'un petit alphabet piégeux, puis sur des lignes tirées au
 * hasard. Les lignes piégées, qui bloquaient la conversion (et
 * l'onglet qui affichait le fichier) plusieurs minutes, se convertissent
 * maintenant en une fraction de seconde, de même que les gros fichiers
 * qui dépassaient la taille de pile.
 */

import { describe, expect, it } from 'vitest';

import { fromPlantUml } from '../../src/convert/fromPlantUml.ts';
import {
  findThrows,
  matchAttribute,
  matchFinalBrace,
  matchMethod,
  matchNoteOf,
  matchNoteOfBlock,
  matchRelation,
  splitInheritance,
  stripChevrons
} from '../../src/convert/plantUmlLines.ts';
import { sanitizeName } from '../../src/model/names.ts';

const NAME = '(?:"[^"]+"|[A-Za-z0-9_.]+)';
const RELATION = new RegExp(`^(${ NAME })\\s*(?:"([^"]*)"\\s*)?`
  + '([<>|*o^#x+}{]*(?:[-.]|\\[[^\\]]*\\]|up|down|left|right|norank)+'
  + '[<>|*o^#x+}{]*)'
  + `\\s*(?:"([^"]*)"\\s*)?(${ NAME })`
  + '\\s*(?::\\s*(.*))?$');

/** Expression de référence → groupes capturés (ou null). */
const groups = (pattern) => (line) => {
  const found = pattern.exec(line);
  return found && found.slice(1);
};

/** Fonction qui rend un texte ou null → même forme que `groups`. */
const single = (match) => (line) => {
  const found = match(line);
  return found === null ? null : [ found ];
};

// genre → [ ancienne lecture, nouvelle lecture ]
const READERS = {
  relation: [ groups(RELATION), matchRelation ],
  noteOf: [
    groups(/^note\s+(?:left|right|top|bottom)\s+of\s+(.+?)\s*:\s*(.*)$/i),
    matchNoteOf
  ],
  noteOfBlock: [
    groups(/^note\s+(?:left|right|top|bottom)\s+of\s+(.+?)\s*$/i),
    single(matchNoteOfBlock)
  ],
  method: [ groups(/^([^(]+?)\s*\(([^)]*)\)\s*(?::\s*(.+))?$/), matchMethod ],
  attribute: [ groups(/^(.+?)\s*:\s*(.+)$/), matchAttribute ],
  throws: [ (line) => line.search(/\s+throws\s+/i), findThrows ],
  inheritance: [
    (line) => line.split(/\s+(extends|implements)\s+/i),
    splitInheritance
  ],
  brace: [
    (line) => {
      const found = line.match(/\s*(\{\}?)\s*$/);
      return found ? { index: found.index, brace: found[1] } : null;
    },
    matchFinalBrace
  ],
  label: [ (line) => line.replace(/^[<>]\s*|\s*[<>]$/g, ''), stripChevrons ],
  className: [
    (line) => {
      const name = line.trim().replace(/[^A-Za-z0-9_.]+/g, '_')
        .replace(/^_+/, '').replace(/_+$/, '');
      return name === '' ? null : name;
    },
    (line) => sanitizeName('class', line)
  ],
  entityName: [
    (line) => {
      const name = line.trim().replace(/[^A-Za-z0-9_-]+/g, '_')
        .replace(/^_+/, '').replace(/_+$/, '');
      return name === '' ? null : name;
    },
    (line) => sanitizeName('er', line)
  ]
};

/** Les lignes dont la lecture diffère de la référence (au plus 5). */
function differences(kind, lines) {
  const [ before, after ] = READERS[kind];
  const found = [];
  for (const line of lines) {
    const expected = before(line);
    const actual = after(line);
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
  [ 'relation', [ '', 'A', 'A-', '"a"' ],
    [ 'A', 'o', 'x', '.', '-', '<', '>', '|', '"', ':', ' ', '[', ']', 'u',
      'p', '\r' ], 4 ],
  [ 'relation', [ 'A-', 'A..', 'Aup', 'A -', 'A "1" -' ],
    [ '-', '.', 'o', 'x', '>', '|', 'B', '"', ' ', ':', '[', ']', 'd',
      'n' ], 4 ],
  [ 'noteOf', [ 'note left of', 'NOTE top of a' ],
    [ ...'a \t:\r\u2028b' ], 6 ],
  [ 'noteOfBlock', [ 'note bottom of', 'note right  of' ],
    [ ...'a \t:\r\u2028' ], 6 ],
  [ 'method', [ '', 'a', 'a b' ], [ ...'a() :\r\u2028\t' ], 5 ],
  [ 'attribute', [ '', 'a' ], [ ...'a :\r\u2028\tb' ], 6 ],
  [ 'throws', [ '', 'a' ],
    [ 'a', ' ', '\t', 'throws', 'THROWS', 'throw', 's', '\r' ], 5 ],
  [ 'inheritance', [ '', 'class A' ],
    [ ' ', 'extends', 'IMPLEMENTS', 'a', '\t', 'extend', 's' ], 6 ],
  [ 'brace', [ '', 'class A' ], [ ...' {}a\t\r' ], 7 ],
  [ 'label', [ '' ], [ ...'<> a\t\r' ], 8 ],
  [ 'className', [ '' ], [ ...'_a. -\té' ], 7 ],
  [ 'entityName', [ '' ], [ ...'_a. -\té' ], 7 ]
];

const COMMON = [ ' ', '  ', '\t', '\r', '\u2028', '\u00a0', 'a', 'é', ':',
  ' : ' ];
const RANDOM = {
  relation: [ [ 'A', 'Bob', 'a.b', '"x y"', '' ],
    [ ...COMMON, 'A', 'Bob', 'a.b', '"x y"', '"', '""', '"1"', '"0..*"', '-',
      '--', '.', '..', '->', '-->', '..>', '<|--', '--|>', '*--', 'o--',
      '--o', '#', 'x', 'o', '+', '^', '{', '}', '|', '>', '<', '[', ']',
      '[#red]', '[#', 'up', 'down', 'left', 'right', 'norank', 'u', 'p', 'd',
      'n', 'label' ] ],
  noteOf: [ [ 'note left of', 'note top of ', '' ], [ ...COMMON, '"b"', 'x' ] ],
  noteOfBlock: [ [ 'note right of', '' ], [ ...COMMON ] ],
  method: [ [ '', 'a', '+run' ], [ ...COMMON, 'int', '(', ')', 'x, y',
    'List<T>' ] ],
  attribute: [ [ '', 'a' ], [ ...COMMON, 'int', 'b' ] ],
  throws: [ [ '', 'a' ], [ ...COMMON, 'throws', 'Throws', 'x', 'throwsX' ] ],
  inheritance: [ [ '', 'class A' ], [ ...COMMON, 'extends', 'implements',
    'Extends', 'A', 'B,C', 'extendsX' ] ],
  brace: [ [ '', 'class A' ], [ ...COMMON, '{', '}', '{}' ] ],
  label: [ [ '' ], [ ...COMMON, '<', '>', 'b c' ] ],
  className: [ [ '' ], [ ...COMMON, '_', '__', '.', '-', 'B' ] ],
  entityName: [ [ '' ], [ ...COMMON, '_', '__', '.', '-', 'B' ] ]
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
    const size = Math.floor(random() * 12);
    for (let token = 0; token < size; token++) {
      line += pick(tokens);
    }
    yield line;
  }
}

function plantuml(...lines) {
  return `@startuml\n${ lines.join('\n') }\n@enduml\n`;
}

/** Durée d'une conversion, en millisecondes (refus compris). */
function timed(text) {
  const started = performance.now();
  try {
    fromPlantUml(text);
  } catch (error) {
    if (error?.code !== 'PLANTUML_PARSE_ERROR') {
      throw error;
    }
  }
  return performance.now() - started;
}

describe('import PlantUML lu en temps linéaire', () => {
  for (const [ kind, heads, alphabet, depth ] of EXHAUSTIVE) {
    it(`${ kind } : toutes les lignes courtes de ${ JSON.stringify(alphabet.join('')) } `
      + 'se lisent comme avant', () => {
      expect(differences(kind, allLines(heads, alphabet, depth)))
        .toEqual([]);
    });
  }

  for (const kind of Object.keys(RANDOM)) {
    it(`${ kind } : des lignes tirées au hasard se lisent comme avant`, () => {
      const count = kind === 'relation' ? 100000 : 30000;
      expect(differences(kind, randomLines(kind, count))).toEqual([]);
    });
  }

  const SIZE = 200000;
  const spaces = ' '.repeat(SIZE);
  const mixed = ' \t'.repeat(SIZE / 2);
  const body = (member) => `class A {\n${ member }\n}`;
  // chacune bloquait l'ancienne conversion plus de 5 secondes
  const TRAPS = [
    `A${ '.'.repeat(SIZE) }!`,
    `A${ '.'.repeat(SIZE) }"`,
    `${ '.'.repeat(SIZE) }{`,
    `A${ 'x'.repeat(SIZE) })`,
    `A${ 'up'.repeat(SIZE / 2) }!`,
    `A${ 'o'.repeat(SIZE) }-"`,
    `A ${ '.'.repeat(SIZE) } "`,
    `A --> B : a${ spaces }b`,
    `A --> B : <${ mixed }>${ mixed }x`,
    `note left of a${ spaces }b`,
    `note left of ${ spaces }a\rb`,
    body(`a${ spaces }b(`),
    body(`a${ spaces }b`),
    body(`a(${ spaces }) :${ mixed }\rx`),
    body(`a${ mixed }:${ mixed }\rb`),
    `class A${ spaces }B`,
    `class A {${ spaces }x`,
    `class A${ mixed }{${ mixed }x`,
    `class "a${ '_'.repeat(SIZE) }b"`,
    `"a${ '_'.repeat(SIZE) }b" --> C`
  ];

  for (const line of TRAPS) {
    it(`une ligne piégée se convertit en moins d'une seconde : ${ JSON.stringify(line.slice(0, 16)) }`, () => {
      expect(timed(plantuml(line, 'class Z'))).toBeLessThan(1000);
    });
  }

  const LINES = 100000;
  const many = (count, line) => Array.from({ length: count }, (_, i) => line(i));
  // chacun dépassait la taille de pile (RangeError) avant
  const BIG_FILES = {
    'membres d\'une classe': [
      'class A {', ...many(LINES, (i) => `+m${ i } : int`), '}'
    ],
    'relations dans un paquet': [
      'package p {', ...many(LINES, (i) => `C${ i } --> D${ i }`), '}'
    ],
    'relations étiquetées': many(LINES, (i) => `C${ i } --> D${ i } : x`),
    'notes': many(LINES, (i) => `note left of C${ i } : x`),
    'héritages': many(LINES, (i) => `class C${ i } extends D${ i }`)
  };

  for (const [ name, lines ] of Object.entries(BIG_FILES)) {
    it(`${ LINES } lignes se convertissent en moins de 5 secondes : ${ name }`, () => {
      expect(timed(plantuml(...lines))).toBeLessThan(5000);
    });
  }
});

describe('import PlantUML : mêmes résultats sur de petits fichiers', () => {
  it('la direction suit l\'en-tête ; l\'étiquette perd ses chevrons', () => {
    const { mermaid, warnings } = fromPlantUml(plantuml(
      'left to right direction',
      'class A',
      'A --> B : < utilise >'));
    expect(mermaid).toBe([
      'classDiagram',
      '  direction LR',
      '  class A',
      '  A --> B : utilise',
      ''
    ].join('\n'));
    expect(warnings).toEqual([]);
  });

  it('héritages, méthode avec throws et attribut se lisent comme avant', () => {
    const { mermaid, warnings } = fromPlantUml(plantuml(
      'class "__a b__" extends Base implements I1, I2',
      'class C {',
      '  + run(x : int) : void throws IOException',
      '  - name : String',
      '}'));
    expect(mermaid).toBe([
      'classDiagram',
      '  class a_b["__a b__"]',
      '  a_b --|> Base',
      '  a_b ..|> I1',
      '  a_b ..|> I2',
      '  class C {',
      '    +run(x : int) void',
      '    -String name',
      '  }',
      ''
    ].join('\n'));
    expect(warnings.map((warning) => warning.line)).toEqual([ 4 ]);
  });

  it('note et cardinalités se lisent comme avant', () => {
    const { mermaid } = fromPlantUml(plantuml(
      'note left of A : bonjour',
      'A "1" --> "0..*" B : possède >'));
    expect(mermaid).toBe([
      'classDiagram',
      '  note for A "bonjour"',
      '  A "1" --> "0..*" B : possède',
      ''
    ].join('\n'));
  });
});
