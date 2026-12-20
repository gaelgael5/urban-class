/**
 * Lecture en temps linéaire des lignes PlantUML de classes
 * (fromPlantUml.ts) : relation, notes, membres, accolade finale,
 * extends / implements et chevrons d'un libellé.
 *
 * La grammaire reste celle des anciennes expressions, gardées comme
 * référence dans test/browser/plantuml-linear.spec.js :
 *
 *   relation    ^(N)\s*(?:"([^"]*)"\s*)?
 *               ([<>|*o^#x+}{]*(?:[-.]|\[[^\]]*\]|up|down|left|right
 *               |norank)+[<>|*o^#x+}{]*)
 *               \s*(?:"([^"]*)"\s*)?(N)\s*(?::\s*(.*))?$
 *               où N = (?:"[^"]+"|[A-Za-z0-9_.]+)
 *   note de     ^note\s+(?:left|right|top|bottom)\s+of\s+(.+?)\s*:\s*(.*)$
 *   note bloc   ^note\s+(?:left|right|top|bottom)\s+of\s+(.+?)\s*$
 *   méthode     ^([^(]+?)\s*\(([^)]*)\)\s*(?::\s*(.+))?$
 *   attribut    ^(.+?)\s*:\s*(.+)$
 *   throws      search(/\s+throws\s+/i)
 *   héritage    split(/\s+(extends|implements)\s+/i)
 *   accolade    match(/\s*(\{\}?)\s*$/)
 *   chevrons    replace(/^[<>]\s*|\s*[<>]$/g, '')
 *   (casse indifférente pour les notes, throws et l'héritage)
 *
 * Un moteur à retour arrière y essayait toutes les façons de répartir
 * une longue suite de blancs, de points ou de lettres entre ces
 * groupes : une ligne piégée bloquait la conversion plusieurs minutes,
 * et l'onglet qui l'affichait. Les fonctions ci-dessous rendent les
 * mêmes groupes, dans le même ordre d'essai, en un seul passage.
 *
 * « . » garde ici sa règle JavaScript : il refuse \n, \r, U+2028 et
 * U+2029. « \s » est l'ensemble des blancs que retire trim().
 */

const SPACE_RE = /\s/;
const SPACES_RE = /\s*/y;
const LINE_END_RE = /[\n\r\u2028\u2029]/;
const THROWS_AT_RE = /throws\s/iy;
const INHERIT_AT_RE = /(extends|implements)\s/iy;
const NOTE_OF_HEAD_RE = /^note\s+(?:left|right|top|bottom)\s+of/i;

function isSpace(char: string | undefined): boolean {
  return char !== undefined && SPACE_RE.test(char);
}

/** Caractère refusé par « . ». */
function isLineEnd(char: string | undefined): boolean {
  return char === '\n' || char === '\r' || char === '\u2028'
    || char === '\u2029';
}

/** Dernière fin de ligne du texte, ou -1. */
function lastLineEnd(text: string): number {
  return Math.max(text.lastIndexOf('\n'), text.lastIndexOf('\r'),
    text.lastIndexOf('\u2028'), text.lastIndexOf('\u2029'));
}

/** Premier index à partir de `start` qui n'est pas un blanc. */
function skipSpaces(text: string, start: number): number {
  if (start >= text.length) {
    return start;
  }
  SPACES_RE.lastIndex = start;
  SPACES_RE.exec(text);
  return SPACES_RE.lastIndex;
}

/** :\s*(.*)$ sur le « : » en `colon` : le texte, ou null. */
function textAfterColon(text: string, colon: number,
  lastEnd: number): string | null {
  const start = skipSpaces(text, colon + 1);
  return lastEnd < start ? text.slice(start) : null;
}

/** :\s*(.+)$ sur le « : » en `colon` : le texte, ou null. Après des
 * blancs seuls, (.+) prend le dernier, s'il n'est pas une fin de
 * ligne. */
function requiredTextAfterColon(text: string, colon: number,
  lastEnd: number): string | null {
  const start = skipSpaces(text, colon + 1);
  if (start < text.length) {
    return lastEnd < start ? text.slice(start) : null;
  }
  const last = text[text.length - 1];
  return start - (colon + 1) >= 1 && !isLineEnd(last) ? last : null;
}

/** Note `note left of X : texte` → [cible, texte], ou null. */
export function matchNoteOf(text: string): [ string, string ] | null {
  const head = NOTE_OF_HEAD_RE.exec(text);
  if (head === null) {
    return null;
  }
  // \s+(.+?)\s*:\s*(.*)$ : la cible commence au premier non-blanc et
  // s'arrête au premier « : » dont le texte est lisible ; à défaut,
  // une cible faite d'un seul blanc reste possible quand le « : » suit
  // directement les blancs
  const at = head[0].length;
  const start = skipSpaces(text, at);
  const spaces = start - at;
  if (spaces === 0) {
    return null;
  }
  const lastEnd = lastLineEnd(text);
  if (start < text.length) {
    const firstEnd = text.slice(start).search(LINE_END_RE);
    const limit = firstEnd === -1 ? Infinity : start + firstEnd;
    let lastSolid = start;
    for (let i = start + 1; i < text.length; i++) {
      const char = text[i];
      if (char === ':') {
        const end = lastSolid + 1;
        if (limit < end) {
          break;
        }
        const after = textAfterColon(text, i, lastEnd);
        if (after !== null) {
          return [ text.slice(start, end), after ];
        }
      }
      if (!isSpace(char)) {
        lastSolid = i;
      }
    }
  }
  if (text[start] === ':') {
    const after = textAfterColon(text, start, lastEnd);
    if (after !== null) {
      for (let taken = spaces - 1; taken >= 1; taken--) {
        if (!isLineEnd(text[at + taken])) {
          return [ text[at + taken], after ];
        }
      }
    }
  }
  return null;
}

/** Début d'une note multiligne `note left of X` → la cible, ou null. */
export function matchNoteOfBlock(text: string): string | null {
  const head = NOTE_OF_HEAD_RE.exec(text);
  if (head === null) {
    return null;
  }
  // \s+(.+?)\s*$
  const at = head[0].length;
  const start = skipSpaces(text, at);
  const spaces = start - at;
  if (spaces === 0) {
    return null;
  }
  if (start < text.length) {
    const target = text.slice(start).trimEnd();
    return LINE_END_RE.test(target) ? null : target;
  }
  for (let taken = spaces - 1; taken >= 1; taken--) {
    if (!isLineEnd(text[at + taken])) {
      return text[at + taken];
    }
  }
  return null;
}

/** Méthode `nom(args) : type` → [nom, arguments, type ou undefined]. */
export function matchMethod(
  text: string): [ string, string, string | undefined ] | null {
  const open = text.indexOf('(');
  if (open <= 0) {
    return null;
  }
  const close = text.indexOf(')', open + 1);
  if (close === -1) {
    return null;
  }
  const at = skipSpaces(text, close + 1);
  let type: string | undefined;
  if (at < text.length) {
    if (text[at] !== ':') {
      return null;
    }
    const found = requiredTextAfterColon(text, at, lastLineEnd(text));
    if (found === null) {
      return null;
    }
    type = found;
  }
  // le nom va jusqu'au dernier non-blanc avant « ( » (un caractère au
  // moins)
  const nameEnd = Math.max(1, text.slice(0, open).trimEnd().length);
  return [ text.slice(0, nameEnd), text.slice(open + 1, close), type ];
}

/** Attribut `nom : type` → [nom, type], ou null. */
export function matchAttribute(text: string): [ string, string ] | null {
  const lastEnd = lastLineEnd(text);
  const firstEnd = text.search(LINE_END_RE);
  const limit = firstEnd === -1 ? Infinity : firstEnd;
  let lastSolid = -1;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === ':' && i >= 1) {
      const end = Math.max(1, lastSolid + 1);
      if (limit < end) {
        break;
      }
      const type = requiredTextAfterColon(text, i, lastEnd);
      if (type !== null) {
        return [ text.slice(0, end), type ];
      }
    }
    if (!isSpace(char)) {
      lastSolid = i;
    }
  }
  return null;
}

/** Début de la première suite « blancs, throws, blanc », ou -1. */
export function findThrows(text: string): number {
  let i = 0;
  while (i < text.length) {
    if (!isSpace(text[i])) {
      i++;
      continue;
    }
    const word = skipSpaces(text, i);
    THROWS_AT_RE.lastIndex = word;
    if (THROWS_AT_RE.test(text)) {
      return i;
    }
    i = word;
  }
  return -1;
}

/** Découpe une déclaration sur « extends » et « implements » entourés
 * de blancs : morceaux et mots-clés en alternance. */
export function splitInheritance(text: string): string[] {
  const parts: string[] = [];
  let last = 0;
  let i = 0;
  while (i < text.length) {
    if (!isSpace(text[i])) {
      i++;
      continue;
    }
    const word = skipSpaces(text, i);
    INHERIT_AT_RE.lastIndex = word;
    const found = INHERIT_AT_RE.exec(text);
    if (found === null) {
      i = word;
      continue;
    }
    const end = skipSpaces(text, word + found[1].length);
    parts.push(text.slice(last, i), found[1]);
    last = end;
    i = end;
  }
  parts.push(text.slice(last));
  return parts;
}

/** Accolade finale `{` ou `{}` (blancs autour) : son début avec les
 * blancs qui la précèdent, et l'accolade ; ou null. */
export function matchFinalBrace(
  text: string): { index: number; brace: string } | null {
  const last = text.trimEnd().length - 1;
  let at: number;
  if (text[last] === '{') {
    at = last;
  } else if (text[last] === '}' && text[last - 1] === '{') {
    at = last - 1;
  } else {
    return null;
  }
  return {
    index: text.slice(0, at).trimEnd().length,
    brace: text.slice(at, last + 1)
  };
}

/** Retire le chevron d'orientation de tête (`< texte`, `> texte`) et
 * de fin (`texte >`), avec les blancs qui les touchent. */
export function stripChevrons(text: string): string {
  const isChevron = (char: string | undefined) =>
    char === '<' || char === '>';
  const start = isChevron(text[0]) ? skipSpaces(text, 1) : 0;
  let end = text.length;
  if (text.length - 1 >= start && isChevron(text[text.length - 1])) {
    end = Math.max(start, text.slice(0, text.length - 1).trimEnd().length);
  }
  return text.slice(start, end);
}

/** Groupes d'une relation : source, cardinalité source, flèche,
 * cardinalité cible, cible, libellé (undefined comme dans un résultat
 * d'expression). */
export type PlantUmlRelation = [
  string, string | undefined, string, string | undefined, string,
  string | undefined
];

/** Cardinalité cible, cible et libellé : la suite d'une flèche. */
type AfterArrow = [ string | undefined, string, string | undefined ];

/** Mots d'un corps de flèche, dans l'ordre de l'ancienne expression. */
const DIRECTIONS = [ 'up', 'down', 'left', 'right', 'norank' ];

/** Codes ASCII des caractères de nom nu ([A-Za-z0-9_.]) et des têtes
 * de flèche ([<>|*o^#x+}{]). */
const NAME_CODES = new Uint8Array(128);
const HEAD_CODES = new Uint8Array(128);
for (const char of
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_.') {
  NAME_CODES[char.charCodeAt(0)] = 1;
}
for (const char of '<>|*o^#x+}{') {
  HEAD_CODES[char.charCodeAt(0)] = 1;
}

function isNameAt(text: string, index: number): boolean {
  const code = text.charCodeAt(index);
  return code < 128 && NAME_CODES[code] === 1;
}

function isHeadAt(text: string, index: number): boolean {
  const code = text.charCodeAt(index);
  return code < 128 && HEAD_CODES[code] === 1;
}

/**
 * Relation PlantUML → ses six groupes, ou null.
 *
 * L'ancienne expression essayait les sources du plus long au plus
 * court, puis, pour chacune, toutes les découpes de la flèche. Le même
 * ordre est suivi ici, avec quatre remarques qui rendent chaque essai
 * immédiat :
 * - une source nue plus courte que sa suite de caractères de nom finit
 *   juste avant la flèche, sans blanc ni cardinalité ;
 * - les têtes de flèche (`<>|*o^#x+}{`) ne commencent aucun morceau du
 *   corps (`-`, `.`, `[…]`, `up`, `down`, `left`, `right`, `norank`) :
 *   la tête de départ prend toujours toute sa suite, et seul le
 *   dernier morceau du corps peut être suivi d'une tête de fin ;
 * - le corps se découpe d'une seule façon ; les fins possibles de la
 *   flèche sont la tête de fin, de la plus longue à la plus courte,
 *   puis la fin de chaque morceau, du dernier au premier. Deux sources
 *   dont les corps se rejoignent partagent la même suite d'essais :
 *   le résultat est gardé par position ;
 * - la suite d'une flèche ne dépend que de l'endroit où elle finit, et
 *   une cible nue prend toute sa suite de caractères de nom : le
 *   résultat est gardé par position.
 */
export function matchRelation(text: string): PlantUmlRelation | null {
  const length = text.length;
  if (length === 0) {
    return null;
  }
  // fin de la suite de caractères de nom, et de têtes, à chaque index
  // (des tableaux ordinaires : allouer des tableaux typés à chaque ligne
  // coûtait plus que toute la lecture)
  const nameEnd: number[] = new Array<number>(length + 1);
  const headEnd: number[] = new Array<number>(length + 1);
  nameEnd[length] = length;
  headEnd[length] = length;
  for (let i = length - 1; i >= 0; i--) {
    nameEnd[i] = isNameAt(text, i) ? nameEnd[i + 1] : i;
    headEnd[i] = isHeadAt(text, i) ? headEnd[i + 1] : i;
  }
  let closeFrom: number[] | null = null;
  /** Premier « ] » à partir de `start`, ou -1. */
  const nextClose = (start: number): number => {
    if (closeFrom === null) {
      closeFrom = new Array<number>(length + 1);
      closeFrom[length] = -1;
      for (let i = length - 1; i >= 0; i--) {
        closeFrom[i] = text[i] === ']' ? i : closeFrom[i + 1];
      }
    }
    return closeFrom[start];
  };
  const lastEnd = lastLineEnd(text);

  /** Fin du morceau de corps qui commence en `at`, ou -1. */
  const pieceEnd = (at: number): number => {
    const char = text[at];
    if (char === '-' || char === '.') {
      return at + 1;
    }
    if (char === '[') {
      const close = nextClose(at + 1);
      return close === -1 ? -1 : close + 1;
    }
    for (const word of DIRECTIONS) {
      if (text.startsWith(word, at)) {
        return at + word.length;
      }
    }
    return -1;
  };

  /** Cible déjà après les blancs : "nom" ou nom nu, puis
   * \s*(?::\s*(.*))?$. */
  const targetAt = (at: number):
    { target: string; label: string | undefined } | null => {
    let end: number;
    if (text[at] === '"') {
      const close = text.indexOf('"', at + 1);
      if (close <= at + 1) {
        return null;
      }
      end = close + 1;
    } else if (isNameAt(text, at)) {
      end = nameEnd[at];
    } else {
      return null;
    }
    const from = skipSpaces(text, end);
    if (from === length) {
      return { target: text.slice(at, end), label: undefined };
    }
    if (text[from] !== ':') {
      return null;
    }
    const label = textAfterColon(text, from, lastEnd);
    return label === null ? null : { target: text.slice(at, end), label };
  };

  const afterArrows = new Map<number, AfterArrow | null>();
  /** Après une flèche finie en `at` :
   * \s*(?:"([^"]*)"\s*)?(N)\s*(?::\s*(.*))?$ */
  const afterArrow = (at: number): AfterArrow | null => {
    const known = afterArrows.get(at);
    if (known !== undefined) {
      return known;
    }
    let found: AfterArrow | null = null;
    const start = skipSpaces(text, at);
    if (text[start] === '"') {
      const close = text.indexOf('"', start + 1);
      if (close !== -1) {
        const target = targetAt(skipSpaces(text, close + 1));
        if (target !== null) {
          found = [ text.slice(start + 1, close), target.target, target.label ];
        }
      }
    }
    if (found === null) {
      // sans cardinalité : "…" est alors la cible elle-même
      const target = targetAt(start);
      if (target !== null) {
        found = [ undefined, target.target, target.label ];
      }
    }
    afterArrows.set(at, found);
    return found;
  };

  const chosen = new Map<number, number>();
  /** Fin de flèche retenue pour un corps dont un morceau finit en
   * `first` : -1 si aucune ne mène à une relation. */
  const arrowEndFrom = (first: number): number => {
    const chain: number[] = [];
    let at = first;
    let known: number | undefined;
    for (;;) {
      known = chosen.get(at);
      if (known !== undefined) {
        break;
      }
      chain.push(at);
      const next = pieceEnd(at);
      if (next === -1) {
        break;
      }
      at = next;
    }
    let result = known;
    for (let k = chain.length - 1; k >= 0; k--) {
      const position = chain[k];
      if (result === undefined) {
        // dernier morceau : la tête de fin, de la plus longue à aucune
        result = -1;
        for (let end = headEnd[position]; end >= position; end--) {
          if (afterArrow(end) !== null) {
            result = end;
            break;
          }
        }
      } else if (result === -1 && afterArrow(position) !== null) {
        result = position;
      }
      chosen.set(position, result);
    }
    return result as number;
  };

  /** Après une source finie en `sourceEnd`, à partir de `at` (après
   * les blancs) : cardinalité, flèche et suite. */
  const fromSource = (sourceEnd: number,
    at: number): PlantUmlRelation | null => {
    let cardinality: string | undefined;
    let arrowStart = at;
    if (text[at] === '"') {
      // sans cardinalité, la flèche commencerait par un guillemet
      const close = text.indexOf('"', at + 1);
      if (close === -1) {
        return null;
      }
      cardinality = text.slice(at + 1, close);
      arrowStart = skipSpaces(text, close + 1);
    }
    const first = pieceEnd(headEnd[arrowStart]);
    if (first === -1) {
      return null;
    }
    const arrowEnd = arrowEndFrom(first);
    if (arrowEnd === -1) {
      return null;
    }
    const [ targetCardinality, target, label ] =
      afterArrow(arrowEnd) as AfterArrow;
    return [ text.slice(0, sourceEnd), cardinality,
      text.slice(arrowStart, arrowEnd), targetCardinality, target, label ];
  };

  if (text[0] === '"') {
    const close = text.indexOf('"', 1);
    return close > 1 ? fromSource(close + 1, skipSpaces(text, close + 1))
      : null;
  }
  if (!isNameAt(text, 0)) {
    return null;
  }
  const sourceEnd = nameEnd[0];
  const whole = fromSource(sourceEnd, skipSpaces(text, sourceEnd));
  if (whole !== null) {
    return whole;
  }
  for (let end = sourceEnd - 1; end >= 1; end--) {
    const found = fromSource(end, end);
    if (found !== null) {
      return found;
    }
  }
  return null;
}
