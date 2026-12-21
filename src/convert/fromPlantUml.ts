/**
 * Conversion PlantUML (diagramme de classes) → Mermaid, hors ligne
 * (contrat : import_export.import_plantuml ; fonction pure exportée
 * par le module). Aucune perte silencieuse : chaque construction non
 * convertie produit un avertissement `PLANTUML_UNSUPPORTED` avec la
 * ligne et le motif.
 *
 * Correspondances choisies (documentées dans le README) :
 * - `class` / `abstract class` / `interface` / `enum` / `annotation`,
 *   stéréotype `<<…>>` → annotation Mermaid ; `class "Libellé" as Id`
 *   → `class Id["Libellé"]` ; générique `<T>` → `~T~` ; `extends` /
 *   `implements` de la déclaration → relations `--|>` / `..|>` ;
 * - membres : visibilités `+ - # ~` gardées (`public` / `protected` /
 *   `private` traduits), `nom : type` → `type nom`, type de retour
 *   devant le nom (style Java) déplacé après la signature,
 *   `{static}` → `$`, `{abstract}` → `*` (classificateurs Mermaid),
 *   types `List<int>` → `List~int~` ; initialiseurs `= …` et
 *   `throws …` retirés avec avertissement ;
 * - relations : mêmes flèches qu'en Mermaid (couleur `[#…]` et
 *   direction `-up->` retirées, `^--` → `<|--`), cardinalités et
 *   libellé gardés (chevron d'orientation du libellé retiré) ;
 * - `package` / `namespace` → `namespace` (un niveau ; relations et
 *   notes remontées à la racine, comme Mermaid l'exige) ;
 * - notes : `note right of X : …` → `note for X "…"` (position
 *   perdue), `note "…" as N` → `note "…"`, blocs `… end note`
 *   joints par `<br/>` ;
 * - commentaires `' …` → `%% …` (les identifiants `' @…` d'un export
 *   redeviennent des identifiants) ;
 * - `left to right direction` → `direction LR` ;
 * - `skinparam`, `hide` / `show`, `title`, séparateurs de
 *   compartiments… : ignorés avec avertissement.
 */

import { UrbanClassError } from '../errors.ts';
import { excerpt } from '../model/excerpt.ts';
import { sanitizeName } from '../model/names.ts';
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
} from './plantUmlLines.ts';

export interface PlantUmlWarning {
  code: 'PLANTUML_UNSUPPORTED';
  message: string;
  line: number;
}

export interface FromPlantUmlResult {
  mermaid: string;
  warnings: PlantUmlWarning[];
}

/** Nom PlantUML : alias nu (lettres, chiffres, _ et .) ou
 * "entre guillemets". Les lignes de relation, de note et de membre se
 * lisent en temps linéaire (plantUmlLines.ts). */
const NAME = '(?:"[^"]+"|[A-Za-z0-9_.]+)';

const DECL_RE = new RegExp(
  '^(abstract\\s+class|abstract|class|interface|enum|annotation)\\s+'
  + `(${ NAME })`
  + '(?:\\s*<([^<>]+)>)?'
  + `(?:\\s+as\\s+(${ NAME }))?`
  + '((?:\\s*<<[^>]*>>)*)'
  + '(?:\\s+#\\S+)?\\s*$', 'i');

const PACKAGE_RE = new RegExp(
  `^(?:package|namespace)\\s+(${ NAME })`
  + `(?:\\s+as\\s+(${ NAME }))?`
  + '(?:\\s*<<[^>]*>>)?(?:\\s+#\\S+)?\\s*\\{\\s*$', 'i');

const NOTE_AS_RE = /^note\s+"([^"]*)"\s+as\s+\S+\s*$/i;
const NOTE_AS_BLOCK_RE = /^note\s+as\s+\S+\s*$/i;

/** Mots-clés d'autres genres PlantUML (séquence, ER, déploiement) :
 * leur présence pèse pour UNSUPPORTED_DIAGRAM. */
const FOREIGN_RE = new RegExp(
  '^(participant|actor|boundary|control|database|collections|queue'
  + '|entity|usecase|state|component|node|artifact|autonumber'
  + '|activate|deactivate|alt|opt|loop|par|break|critical|group|else'
  + '|return)\\b', 'i');

function unquote(name: string): string {
  return name.startsWith('"') && name.endsWith('"')
    ? name.slice(1, -1)
    : name;
}

/** Nom de boîte Mermaid sûr dérivé d'un nom PlantUML. */
function mermaidName(raw: string): string {
  const name = unquote(raw);
  return sanitizeName('class', name) ?? 'C';
}

/** Un texte libre PlantUML dans une chaîne Mermaid entre guillemets :
 * guillemets remplacés, `\n` → `<br/>`. */
function quotedText(text: string): string {
  return `"${ text.replace(/\\n/g, '<br/>').replace(/"/g, "'") }"`;
}

/** Types génériques `List<int>` → `List~int~` (une profondeur). */
function mermaidType(type: string): string {
  return type.replace(/<([^<>]*)>/g, '~$1~');
}

/** Flèche PlantUML → flèche Mermaid canonique ; null : pas une
 * flèche de diagramme de classes. */
export function normalizeArrow(token: string): string | null {
  let clean = token.replace(/\[[^\]]*\]/g, '');
  clean = clean.replace(
    /([-.])(?:up|down|left|right|u|d|l|r|norank)(?=[-.])/gi, '$1');
  const match = clean.match(
    /^(<\||<|\^|\*|o|#|x|\+|\}|\{)?([-.]+)(\|>|>|\^|\*|o|#|x|\+|\}|\{)?$/);
  if (match === null || (match[1] !== undefined && match[3] !== undefined)) {
    return null;
  }
  const dotted = match[2][0] === '.';
  const body = dotted ? '..' : '--';
  const left = match[1];
  const right = match[3];
  if (left === undefined && right === undefined) {
    return body;
  }
  if (left === '<|' || left === '^') {
    return `<|${ body }`;
  }
  if (right === '|>' || right === '^') {
    return `${ body }|>`;
  }
  if (left === '<') {
    return `<${ body }`;
  }
  if (right === '>') {
    return `${ body }>`;
  }
  if (!dotted) {
    if (left === '*') {
      return '*--';
    }
    if (right === '*') {
      return '--*';
    }
    if (left === 'o') {
      return 'o--';
    }
    if (right === 'o') {
      return '--o';
    }
  }
  return null;
}

/** Un membre PlantUML (`{static} +nom : type`, `+nom(args) : type`,
 * style Java `TestReport run(Task);`) → la ligne Mermaid
 * (`+type nom$`, `+nom(args)$ type`). */
function memberLine(text: string, warn: (motif: string) => void): string {
  let rest = text.trim().replace(/[;,]$/, '').trim();

  // initialiseur « = … » (champ) : pas d'équivalent Mermaid
  const equals = rest.indexOf('=');
  const paren = rest.indexOf('(');
  if (equals !== -1 && (paren === -1 || equals < paren)) {
    warn(`initialiseur « ${ excerpt(rest.slice(equals)) } » retiré`);
    rest = rest.slice(0, equals).trim();
  }
  const throwsAt = findThrows(rest);
  if (throwsAt !== -1) {
    warn(`« ${ excerpt(rest.slice(throwsAt).trim()) } » retiré`);
    rest = rest.slice(0, throwsAt).trim();
  }

  let classifier = '';
  let visibility = '';
  for (;;) {
    const hint = rest.match(/^\{(static|abstract|field|method)\}\s*/i);
    if (hint !== null) {
      const word = hint[1].toLowerCase();
      if (word === 'static') {
        classifier = '$';
      } else if (word === 'abstract') {
        classifier = '*';
      }
      rest = rest.slice(hint[0].length);
      continue;
    }
    if (visibility === '' && /^[+\-#~]/.test(rest)) {
      visibility = rest[0];
      rest = rest.slice(1).trim();
      continue;
    }
    const keyword = rest.match(
      /^(public|protected|private|static|abstract|final)\b\s*/i);
    if (keyword !== null) {
      const word = keyword[1].toLowerCase();
      if (word === 'static') {
        classifier = '$';
      } else if (word === 'abstract') {
        classifier = '*';
      } else if (word === 'final') {
        warn('mot-clé « final » sans équivalent, retiré');
      } else if (visibility === '') {
        visibility = word === 'public' ? '+'
          : word === 'protected' ? '#' : '-';
      }
      rest = rest.slice(keyword[0].length);
      continue;
    }
    break;
  }

  const method = matchMethod(rest);
  if (method !== null) {
    // type de retour : après « : », ou devant le nom (style Java)
    let name = method[0].trim();
    let returnType = method[2]?.trim() ?? null;
    const words = name.split(/\s+/);
    if (words.length > 1) {
      name = words[words.length - 1];
      if (returnType === null) {
        returnType = words.slice(0, -1).join(' ');
      }
    }
    const type = returnType !== null
      ? ` ${ mermaidType(returnType) }`
      : '';
    return `${ visibility }${ name }(${
      mermaidType(method[1].trim()) })${ classifier }${ type }`;
  }
  const attribute = matchAttribute(rest);
  if (attribute !== null) {
    return `${ visibility }${ mermaidType(attribute[1].trim()) } ${
      attribute[0].trim() }${ classifier }`;
  }
  return `${ visibility }${ mermaidType(rest.trim()) }${ classifier }`;
}

/** Libellé de relation Mermaid : chevron d'orientation PlantUML
 * (`texte <`, `> texte`) retiré. */
function relationLabel(raw: string | undefined): string {
  if (raw === undefined) {
    return '';
  }
  const label = stripChevrons(raw.trim()).trim();
  return label === '' ? '' : ` : ${ label }`;
}

interface Declaration {
  keyword: string;
  id: string;
  label: string | null;
  generic: string | null;
  stereotypes: string[];
  members: string[];
  /** Relations `--|>` / `..|>` venues de extends / implements. */
  inherits: string[];
  line: number;
}

/**
 * Convertit un diagramme de classes PlantUML en Mermaid.
 * Lève `UrbanClassError` : `PLANTUML_PARSE_ERROR` (avec la ligne) sur
 * un texte cassé, `UNSUPPORTED_DIAGRAM` sur un diagramme PlantUML
 * d'un autre genre (séquence, entité-relation…).
 */
export function fromPlantUml(text: string): FromPlantUmlResult {
  const warnings: PlantUmlWarning[] = [];
  const root: string[] = [];
  /** Relations et notes vues dans un package : Mermaid les veut à la
   * racine, hors du bloc namespace. */
  const deferred: string[] = [];
  let packageOpen: { name: string; line: number } | null = null;
  let declaration: Declaration | null = null;
  let noteBlock: {
    target: string | null; lines: string[]; line: number;
  } | null = null;
  let skipDepth = 0;
  let direction: string | null = null;
  let classSignals = 0;
  let foreignSignals = 0;

  const warn = (line: number, motif: string) => {
    warnings.push({
      code: 'PLANTUML_UNSUPPORTED',
      message: `ligne ${ line } non convertie (${ motif })`,
      line
    });
  };

  const pad = () => packageOpen === null ? '  ' : '    ';
  const emitDecl = (lines: string[]) => {
    // une ligne à la fois : étaler des milliers de membres dans les
    // arguments de push dépassait la pile
    for (const line of lines) {
      root.push(line);
    }
  };
  /** Relations et notes : au fil de l'eau à la racine, reportées
   * après le bloc quand un namespace est ouvert. */
  const emitFlow = (line: string) => {
    if (packageOpen === null) {
      root.push(line);
    } else {
      deferred.push(line);
    }
  };

  const flushDeclaration = () => {
    if (declaration === null) {
      return;
    }
    const decl = declaration;
    declaration = null;
    const indent = pad();
    const label = decl.label !== null && decl.label !== decl.id
      ? `["${ decl.label.replace(/"/g, "'") }"]`
      : '';
    const generic = decl.generic !== null ? `~${ decl.generic }~` : '';
    const head = `${ indent }class ${ decl.id }${ label }${ generic }`;

    // annotation : le mot-clé PlantUML, ou le premier stéréotype
    const keyword = decl.keyword.toLowerCase().replace(/\s+/g, ' ');
    let annotation: string | null = null;
    if (keyword === 'interface') {
      annotation = 'interface';
    } else if (keyword === 'abstract class' || keyword === 'abstract') {
      annotation = 'abstract';
    } else if (keyword === 'enum') {
      annotation = 'enumeration';
    } else if (keyword === 'annotation') {
      annotation = 'annotation';
    }
    for (const stereotype of decl.stereotypes) {
      if (annotation === null) {
        annotation = stereotype;
      } else {
        warn(decl.line,
          `stéréotype « ${ excerpt(stereotype) } » en plus de « ${
            excerpt(annotation) } »,`
          + ' une seule annotation par classe en Mermaid');
      }
    }

    if (decl.members.length === 0 && annotation === null) {
      emitDecl([ head ]);
    } else {
      const body: string[] = [ `${ head } {` ];
      if (annotation !== null) {
        body.push(`${ indent }  <<${ annotation }>>`);
      }
      for (const member of decl.members) {
        body.push(`${ indent }  ${ member }`);
      }
      body.push(`${ indent }}`);
      emitDecl(body);
    }
    for (const inherit of decl.inherits) {
      emitFlow(inherit);
    }
  };

  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const trimmed = lines[i].trim().replace(/\r$/, '');

    // bloc d'une construction non convertie (entity { … }, together…)
    if (skipDepth > 0) {
      if (/\{\s*$/.test(trimmed)) {
        skipDepth++;
      } else if (trimmed === '}') {
        skipDepth--;
      }
      continue;
    }

    // bloc de note en cours
    if (noteBlock !== null) {
      if (/^end\s*note$/i.test(trimmed)) {
        const joined = noteBlock.lines.join('<br/>');
        emitFlow(`  note ${ noteBlock.target !== null
          ? `for ${ noteBlock.target } `
          : '' }${ quotedText(joined) }`);
        noteBlock = null;
      } else {
        noteBlock.lines.push(trimmed);
      }
      continue;
    }

    // corps d'une déclaration ouverte : membres jusqu'à }
    if (declaration !== null) {
      if (trimmed === '}') {
        flushDeclaration();
        continue;
      }
      if (trimmed === '') {
        continue;
      }
      if (/^[-=._]{2}/.test(trimmed)) {
        warn(lineNo, `séparateur de compartiments « ${ excerpt(trimmed) } »`);
        continue;
      }
      if (trimmed.startsWith("'")) {
        continue; // commentaire dans un corps : pas d'équivalent
      }
      declaration.members.push(
        memberLine(trimmed, (motif) => warn(lineNo, motif)));
      classSignals++;
      continue;
    }

    if (trimmed === '') {
      continue;
    }
    if (/^@startuml\b/i.test(trimmed) || /^@enduml\b/i.test(trimmed)) {
      continue;
    }
    if (trimmed.startsWith("'")) {
      // emitFlow : les identifiants `' @…` restent juste avant leur
      // relation ou note, dans un package comme à la racine
      emitFlow(`  %%${ trimmed.slice(1) }`);
      continue;
    }
    if (/^\/'/.test(trimmed)) {
      warn(lineNo, 'commentaire bloc /\' … \'/');
      continue;
    }

    if (/^left\s+to\s+right\s+direction$/i.test(trimmed)) {
      direction = '  direction LR';
      continue;
    }
    if (/^top\s+to\s+bottom\s+direction$/i.test(trimmed)) {
      continue; // le défaut des deux côtés
    }

    if (FOREIGN_RE.test(trimmed)) {
      foreignSignals++;
      warn(lineNo, `construction d'un autre genre de diagramme : « ${
        excerpt(trimmed.split(/\s/)[0]) } »`);
      if (/\{\s*$/.test(trimmed)) {
        skipDepth = 1;
      }
      continue;
    }

    // directives d'apparence et constructions sans équivalent
    const unsupported: Array<[ RegExp, string ]> = [
      [ /^skinparam\b/i, 'skinparam' ],
      [ /^(hide|show)\b/i, 'hide / show' ],
      [ /^(title|caption|header|footer)\b/i, 'titre / légende' ],
      [ /^(legend|end\s+legend)\b/i, 'legend' ],
      [ /^scale\b/i, 'scale' ],
      [ /^!/, 'préprocesseur !' ],
      [ /^(together|remove|restore|allowmixing|allow_mixing)\b/i,
        'directive de mise en page' ],
      [ /^(circle|diamond|\(\)|<>)\s/i, 'déclaration sans équivalent' ],
      [ /^note\s+on\s+link\b/i, 'note on link' ],
      [ /^(set\s+)?namespaceseparator\b/i, 'namespaceSeparator' ],
      [ /^url\s+(of|for)\b/i, 'url' ]
    ];
    const notConverted = unsupported.find(([ pattern ]) =>
      pattern.test(trimmed));
    if (notConverted !== undefined) {
      warn(lineNo, notConverted[1]);
      if (/\{\s*$/.test(trimmed)) {
        skipDepth = 1;
      }
      continue;
    }

    const packageMatch = trimmed.match(PACKAGE_RE);
    if (packageMatch !== null) {
      if (packageOpen !== null) {
        throw new UrbanClassError('PLANTUML_PARSE_ERROR',
          `package imbriqué ligne ${ lineNo } : Mermaid n'a qu'un`
          + ' niveau de namespace',
          { line: lineNo });
      }
      const name = mermaidName(packageMatch[2] ?? packageMatch[1]);
      packageOpen = { name, line: lineNo };
      root.push(`  namespace ${ name } {`);
      classSignals++;
      continue;
    }
    if (trimmed === '}') {
      if (packageOpen === null) {
        throw new UrbanClassError('PLANTUML_PARSE_ERROR',
          `« } » sans bloc ouvert (ligne ${ lineNo })`, { line: lineNo });
      }
      root.push('  }');
      packageOpen = null;
      continue;
    }

    const noteOf = matchNoteOf(trimmed);
    if (noteOf !== null) {
      emitFlow(`  note for ${ mermaidName(noteOf[0].trim()) } ${
        quotedText(noteOf[1]) }`);
      classSignals++;
      continue;
    }
    const noteAs = trimmed.match(NOTE_AS_RE);
    if (noteAs !== null) {
      emitFlow(`  note ${ quotedText(noteAs[1]) }`);
      classSignals++;
      continue;
    }
    const noteOfBlock = matchNoteOfBlock(trimmed);
    if (noteOfBlock !== null) {
      noteBlock = {
        target: mermaidName(noteOfBlock.trim()),
        lines: [],
        line: lineNo
      };
      classSignals++;
      continue;
    }
    if (NOTE_AS_BLOCK_RE.test(trimmed)) {
      noteBlock = { target: null, lines: [], line: lineNo };
      classSignals++;
      continue;
    }

    // déclaration de classe : accolade finale ({ ou {}), puis
    // extends / implements, puis la déclaration elle-même
    if (/^(abstract|class|interface|enum|annotation)\b/i.test(trimmed)) {
      let working = trimmed;
      let brace: string | null = null;
      const braceMatch = matchFinalBrace(working);
      if (braceMatch !== null) {
        brace = braceMatch.brace;
        working = working.slice(0, braceMatch.index).trimEnd();
      }
      const parts = splitInheritance(working);
      const inheritsRaw: Array<{ arrow: string; parent: string }> = [];
      for (let k = 1; k + 1 < parts.length; k += 2) {
        const arrow = parts[k].toLowerCase() === 'extends'
          ? '--|>'
          : '..|>';
        for (const parent of parts[k + 1].split(',')) {
          if (parent.trim() !== '') {
            inheritsRaw.push({ arrow, parent: parent.trim() });
          }
        }
      }
      const decl = parts[0].match(DECL_RE);
      if (decl !== null) {
        const first = decl[2];
        const second = decl[4];
        let id: string;
        let label: string | null;
        if (second !== undefined) {
          if (first.startsWith('"') || !second.startsWith('"')) {
            label = unquote(first);
            id = mermaidName(second);
          } else {
            id = mermaidName(first);
            label = unquote(second);
          }
        } else {
          label = first.startsWith('"') ? unquote(first) : null;
          id = mermaidName(first);
        }
        const stereotypes = [ ...(decl[5] ?? '').matchAll(/<<([^>]*)>>/g) ]
          .map((found) => found[1].trim())
          .filter((stereotype) => stereotype !== '');
        declaration = {
          keyword: decl[1],
          id,
          label,
          generic: decl[3]?.trim() ?? null,
          stereotypes,
          members: [],
          inherits: inheritsRaw.map(({ arrow, parent }) =>
            `  ${ id } ${ arrow } ${ mermaidName(parent) }`),
          line: lineNo
        };
        classSignals++;
        if (brace !== '{') {
          flushDeclaration();
        }
        continue;
      }
    }

    const relation = matchRelation(trimmed);
    if (relation !== null) {
      const [ source, sourceCard, token, targetCard, target, text ] =
        relation;
      const arrow = normalizeArrow(token);
      if (arrow !== null) {
        const from = mermaidName(source);
        const to = mermaidName(target);
        const cardFrom = sourceCard !== undefined
          ? ` "${ sourceCard }"`
          : '';
        const cardTo = targetCard !== undefined
          ? `"${ targetCard }" `
          : '';
        emitFlow(`  ${ from }${ cardFrom } ${ arrow } ${ cardTo }${
          to }${ relationLabel(text) }`);
        classSignals++;
        continue;
      }
      if (/[{}]|\|\||>>/.test(token)) {
        // notation entité-relation (pattes IE) ou message de séquence
        foreignSignals++;
      }
      warn(lineNo, `flèche non convertie : « ${ excerpt(token) } »`);
      continue;
    }

    warn(lineNo, `construction non reconnue : « ${ excerpt(trimmed) } »`);
  }

  if (noteBlock !== null) {
    throw new UrbanClassError('PLANTUML_PARSE_ERROR',
      `note ouverte ligne ${ noteBlock.line } jamais fermée`
      + ' (« end note » manquant)',
      { line: noteBlock.line });
  }
  if (declaration !== null) {
    throw new UrbanClassError('PLANTUML_PARSE_ERROR',
      `bloc de classe ouvert ligne ${ declaration.line } jamais fermé`
      + ' (« } » manquant)',
      { line: declaration.line });
  }
  if (packageOpen !== null) {
    throw new UrbanClassError('PLANTUML_PARSE_ERROR',
      `package ouvert ligne ${ packageOpen.line } jamais fermé`
      + ' (« } » manquant)',
      { line: packageOpen.line });
  }
  if (classSignals === 0 || foreignSignals > classSignals) {
    throw new UrbanClassError('UNSUPPORTED_DIAGRAM',
      'pas un diagramme de classes PlantUML (aucune classe, ou'
      + ' constructions d\'un autre genre majoritaires)',
      { line: 1 });
  }

  const out = [
    'classDiagram',
    ...(direction === null ? [] : [ direction ]),
    ...root,
    ...deferred
  ];
  return { mermaid: out.join('\n') + '\n', warnings };
}
