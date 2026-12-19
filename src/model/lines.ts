/**
 * Lignes du genre class et du genre er lues en temps linéaire : les
 * expressions et la fonction que parse.ts applique à chaque ligne
 * (déclaration de classe, annotation, membre sur une ligne, relation,
 * entité, attribut).
 *
 * Temps linéaire : aucune expression ne laisse deux répétitions se
 * disputer les mêmes caractères (un `\s*(.*?)\s*$` relit les blancs à
 * chaque essai, en temps quadratique ou cubique sur une longue
 * ligne). Le texte libre est lu entier puis rogné de ses blancs
 * (`trim`) ; test/browser/parse-linear.spec.js vérifie que ces
 * lectures rendent exactement ce que rendaient les anciennes
 * expressions. Le texte libre se lit jusqu'à la fin de la ligne,
 * `\r`, U+2028 et U+2029 compris, comme le parseur Python.
 */

/** `class X`, `class X["Libellé"]`, `class X~T~`, avec `{` final. */
export const CLASS_DECL_RE =
  /^(\s*)class\s+([A-Za-z0-9_.]+)(~[^~]*~)?(\s*\[\s*"([^"]*)"\s*\])?\s*(?:(\{)\s*)?$/;

/** `<<interface>>` seul (dans un bloc) ; valeur : groupe 2 rogné. */
export const ANNOTATION_RE = /^(\s*)<<([^>]*)>>\s*$/;

/** `<<interface>> X` (hors bloc) ; valeur : groupe 2 rogné. */
export const ANNOTATION_LINE_RE = /^(\s*)<<([^>]*)>>\s+([A-Za-z0-9_.]+)\s*$/;

/** `X : +String nom` — membre sur une ligne ; texte : groupe 3
 * rogné. */
export const MEMBER_LINE_RE = /^(\s*)([A-Za-z0-9_.]+)\s*:([^\n]*)$/;

/**
 * Relation genre class :
 * `A "1" <token> "0..*" B : libellé` — le token décide du type.
 * Tokens reconnus (contrat, modele.Relation.type_class) :
 * marqueur à gauche (`<|--`, `<|..`, `*--`, `o--`, `<--`, `<..`) ou
 * à droite (`--|>`, `..|>`, `--*`, `--o`, `-->`, `..>`), lien nu
 * (`--`, `..`).
 */
const RELATION_LEFT_RE = /^(\s*)([A-Za-z0-9_.]+)/; // indent, gauche

/** La suite de la ligne, lue à partir de la fin du nom de gauche
 * (`lastIndex`). */
const RELATION_REST_RE = new RegExp(
  '(?:\\s+"([^"]*)")?' // cardinalité gauche
  + '\\s*(<\\|--|<\\|\\.\\.|\\*--|o--|<--|<\\.\\.'
  + '|--\\|>|\\.\\.\\|>|--\\*|--o|-->|\\.\\.>|--|\\.\\.)\\s*'
  + '(?:"([^"]*)"\\s+)?' // cardinalité droite
  + '([A-Za-z0-9_.]+)' // droite
  + '(?:\\s*:([^\\n]*))?\\s*$', // libellé, rogné
  'y'
);

export interface ClassRelationLine {
  indent: string;
  left: string;
  leftCard: string | null;
  arrow: string;
  rightCard: string | null;
  right: string;
  label: string | null;
}

/**
 * Relation genre class, en temps linéaire, avec exactement le
 * résultat de l'ancienne expression d'une seule pièce.
 *
 * L'ancienne expression essayait chaque fin possible du nom de
 * gauche, de la plus longue à la plus courte, et relisait la suite de
 * la ligne à chaque essai : quadratique sur un nom fait de points
 * (`A.......`), puisque `..` est aussi un lien. Seules quatre fins
 * peuvent réussir : la fin du nom, un caractère avant (`o--`), deux
 * avant (`..>`, `..|>`, `..`) et le dernier `..` plus à gauche, dans
 * le nom. Pour ce dernier, la suite ne dépend que du texte après le
 * nom : les `..` plus à gauche échoueraient de la même façon.
 */
export function matchClassRelation(line: string): ClassRelationLine | null {
  const head = RELATION_LEFT_RE.exec(line);
  if (head === null) {
    return null;
  }
  const start = head[1].length;
  const end = head[0].length;
  const stops = [end, end - 1, end - 2].filter((stop) => stop > start);
  if (end - 3 > start) {
    const inner = line.lastIndexOf('..', end - 3);
    if (inner > start) {
      stops.push(inner);
    }
  }
  for (const stop of stops) {
    RELATION_REST_RE.lastIndex = stop;
    const rest = RELATION_REST_RE.exec(line);
    if (rest !== null) {
      return {
        indent: head[1],
        left: line.slice(start, stop),
        leftCard: rest[1] ?? null,
        arrow: rest[2],
        rightCard: rest[3] ?? null,
        right: rest[4],
        label: rest[5] === undefined ? null : rest[5].trim()
      };
    }
  }
  return null;
}

/** Entité : `CLIENT`, `c["Client"]`, `p[Person]`, avec `{` final ;
 * libellé nu : groupe 4 rogné (à l'appel). */
export const ENTITY_RE =
  /^(\s*)([A-Za-z0-9_-]+)(?:\s*\[(?:\s*"([^"]*)"\s*|([^\]"]*))\])?\s*(?:(\{)\s*)?$/;

/** Attribut d'entité : `type nom PK, FK "commentaire"`. Le nom va
 * jusqu'au bout de ses caractères : une clé collée au nom (`idPK`)
 * reste dans le nom, comme avant, sans essayer chaque coupe. */
export const ATTRIBUTE_RE = new RegExp(
  '^(\\s*)([A-Za-z0-9_~()\\[\\]]+)' // type
  + '\\s+([A-Za-z0-9_-]+)(?![A-Za-z0-9_-])' // nom
  + '((?:\\s*(?:,\\s*)?(?:PK|FK|UK))*)' // clés
  + '(?:\\s+"([^"]*)")?\\s*$' // commentaire
);
