/**
 * Export PlantUML d'un diagramme de classes (contrat : exportPlantUml,
 * fonction pure toPlantUml) : genre class seulement — la notation
 * entité-relation de PlantUML est hors périmètre. Les flèches de
 * classDiagram existent telles quelles en PlantUML ; les identifiants
 * du modèle sont gardés en commentaires `' @id` (aller-retour non
 * garanti sans perte) ; les positions de l'annexe ne sont pas
 * exportées (PlantUML place lui-même) ; chaque ligne non comprise par
 * le parseur est gardée en commentaire et rapportée, jamais perdue en
 * silence.
 */

import type {
  ClassBox,
  ClassModel,
  ClassRelationType,
  Member
} from '../contract/types.ts';
import { UrbanClassError } from '../errors.ts';
import { UrbanClassDocument } from '../model/document.ts';
import { genericsToAngles } from '../model/generics.ts';
import { parseDiagram } from '../model/parse.ts';

/** Ce qui n'a pas été traduit exactement. */
export interface PlantUmlReport {
  /** Lignes Mermaid non comprises (style, classDef…), gardées en
   * commentaire `' <ligne>`. */
  skippedLines: string[];
}

/** La flèche PlantUML de chaque type, `from` écrit à gauche — mêmes
 * glyphes que Mermaid (modele.relation : l'enfant vers le parent,
 * le tout vers la partie, la source vers la cible). */
const ARROWS: Record<ClassRelationType, string> = {
  inheritance: '--|>',
  realization: '..|>',
  composition: '*--',
  aggregation: 'o--',
  association: '-->',
  dependency: '..>',
  link: '--',
  'link-dashed': '..'
};

/** Mots-clés PlantUML des annotations Mermaid usuelles ; les autres
 * deviennent un stéréotype `<<…>>`. */
const KEYWORDS: Record<string, string> = {
  interface: 'interface',
  abstract: 'abstract class',
  enumeration: 'enum'
};

/** Même repère que le dessin : les lignes conservées sans être
 * interprétées par le parseur (partagé avec l'export standard). */
export function unknownLines(mermaid: string): string[] {
  const out: string[] = [];
  for (const line of mermaid.split('\n')) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('%%')) {
      continue;
    }
    if (/^(click|link|callback|style|classDef|cssClass)\b/.test(trimmed)
      || trimmed.includes(':::')) {
      out.push(trimmed);
    }
  }
  return out;
}

function quoted(label: string): string {
  return `"${ label.replace(/"/g, "'") }"`;
}

/** Types génériques Mermaid `List~int~` → PlantUML `List<int>`,
 * imbriqués compris. */
function plantType(type: string): string {
  return genericsToAngles(type);
}

function memberLine(member: Member): string {
  const classifier = member.classifier !== null
    ? `{${ member.classifier }} `
    : '';
  const visibility = member.visibility ?? '';
  const type = member.type !== null
    ? ` : ${ plantType(member.type) }`
    : '';
  if (member.kind === 'method') {
    return `${ classifier }${ visibility }${ member.name }(${
      plantType(member.parameters ?? '') })${ type }`;
  }
  return `${ classifier }${ visibility }${ member.name }${ type }`;
}

function classLines(box: ClassBox, indent: string): string[] {
  const generic = box.generic !== null ? `<${ box.generic }>` : '';
  const annotation = box.annotation?.toLowerCase() ?? null;
  const keyword = annotation !== null && annotation in KEYWORDS
    ? KEYWORDS[annotation]
    : 'class';
  const stereotype = box.annotation !== null && !(annotation! in KEYWORDS)
    ? ` <<${ box.annotation }>>`
    : '';
  const name = box.label !== box.id
    ? `${ quoted(box.label) } as ${ box.id }`
    : box.id;
  const head = `${ indent }${ keyword } ${ name }${ generic }${ stereotype }`;
  if (box.members.length === 0) {
    return [ head ];
  }
  return [
    `${ head } {`,
    ...box.members.map((member) => `${ indent }  ${ memberLine(member) }`),
    `${ indent }}`
  ];
}

/**
 * PlantUML d'un modèle de classes (interne : partagé avec l'élément
 * et l'export standard). `withIds` (défaut true) écrit les
 * identifiants de relations et de notes en commentaires `' @id` ;
 * `report` reçoit ce qui n'a pas été traduit. Genre er :
 * UNSUPPORTED_DIAGRAM.
 */
export function plantUmlOfModel(
  model: ClassModel,
  mermaid: string,
  options: { withIds?: boolean; report?: PlantUmlReport } = {}
): string {
  if (model.genre !== 'class') {
    throw new UrbanClassError('UNSUPPORTED_DIAGRAM',
      'export PlantUML : diagrammes de classes seulement (le genre'
      + ' entité-relation est hors périmètre)');
  }
  const withIds = options.withIds ?? true;
  const out = [ '@startuml' ];
  if (model.direction === 'LR' || model.direction === 'RL') {
    out.push('left to right direction');
  }

  // boîtes, regroupées par namespace (blocs contigus en Mermaid)
  const done = new Set<string>();
  for (const box of model.boxes) {
    if (box.kind !== 'class' || done.has(box.id)) {
      continue;
    }
    if (box.namespace === null) {
      done.add(box.id);
      out.push(...classLines(box, ''));
      continue;
    }
    out.push(`package ${ box.namespace } {`);
    for (const inner of model.boxes) {
      if (inner.kind === 'class' && inner.namespace === box.namespace) {
        done.add(inner.id);
        out.push(...classLines(inner, '  '));
      }
    }
    out.push('}');
  }

  // relations : mêmes flèches qu'en Mermaid, from à gauche
  for (const relation of model.relations) {
    if (withIds) {
      out.push(`' @${ relation.id }`);
    }
    const arrow = ARROWS[relation.type_class ?? 'association'];
    const from = relation.cardinality_class?.from != null
      ? `${ relation.from } "${ relation.cardinality_class.from }"`
      : relation.from;
    const to = relation.cardinality_class?.to != null
      ? `"${ relation.cardinality_class.to }" ${ relation.to }`
      : relation.to;
    const label = relation.label !== '' ? ` : ${ relation.label }` : '';
    out.push(`${ from } ${ arrow } ${ to }${ label }`);
  }

  // notes : rattachées à leur boîte, ou libres
  let free = 0;
  for (const note of model.notes) {
    if (withIds) {
      out.push(`' @${ note.id }`);
    }
    if (note.for !== null) {
      out.push(`note right of ${ note.for } : ${ note.text }`);
    } else {
      free++;
      out.push(`note ${ quoted(note.text) } as N${ free }`);
    }
  }

  // lignes non comprises : gardées en commentaire, jamais perdues
  const skipped = unknownLines(mermaid);
  for (const line of skipped) {
    out.push(`' ${ line }`);
  }
  if (options.report !== undefined) {
    options.report.skippedLines.push(...skipped);
  }

  out.push('@enduml');
  return out.join('\n') + '\n';
}

/** Mermaid → PlantUML, sans élément dans la page (contrat :
 * import_export.fonctions_pures). Lève PARSE_ERROR ou
 * UNSUPPORTED_DIAGRAM (genre er compris). */
export function toPlantUml(mermaid: string): string {
  const parsed = parseDiagram(mermaid);
  if (!parsed.ok) {
    throw new UrbanClassError(parsed.error.code, parsed.error.message,
      { line: parsed.error.line });
  }
  const doc = new UrbanClassDocument(parsed, null);
  return plantUmlOfModel(doc.getModel(), doc.getMermaid());
}
