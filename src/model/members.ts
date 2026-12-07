/**
 * Texte d'un membre saisi sur le dessin (édition sur place, contrat :
 * comportements.membres) : la syntaxe Mermaid de la ligne
 * (`+String nom`, `+total() Decimal`, `string id PK "commentaire"`),
 * analysée en champs du modèle — ceux que reçoivent update() et
 * insertMember(). Un texte qui ne s'écrirait pas comme un membre est
 * refusé, avec un motif.
 */

import type { Member } from '../contract/types.ts';
import { memberTextOf, parseMemberText } from './document.ts';
import { parseAttributeText } from './parse.ts';

export interface ClassMemberFields {
  kind: 'attribute' | 'method';
  visibility: Member['visibility'];
  name: string;
  type: string | null;
  parameters: string | null;
  classifier: Member['classifier'];
}

export interface ErAttributeFields {
  type: string;
  name: string;
  keys: string[];
  comment: string | null;
}

export type MemberInput =
  | { ok: true; fields: ClassMemberFields | ErAttributeFields }
  | { ok: false; message: string };

const refuse = (message: string): MemberInput => ({ ok: false, message });

/** Analyse le texte saisi d'un membre du genre `genre`. */
export function parseMemberInput(
  genre: 'class' | 'er',
  text: string
): MemberInput {
  const line = text.trim();
  if (line === '') {
    return refuse('membre vide');
  }
  if (/[\r\n]/.test(line)) {
    return refuse('un membre tient sur une ligne');
  }
  if (genre === 'er') {
    const attribute = parseAttributeText(line);
    return attribute === null
      ? refuse('attendu : « type nom [PK, FK, UK] ["commentaire"] »')
      : { ok: true, fields: attribute };
  }
  if (/[{}]/.test(line)) {
    return refuse('« { » et « } » délimitent le bloc de la classe');
  }
  if (line.startsWith('<<') || line.startsWith('%%')) {
    return refuse('une annotation ou un commentaire n\'est pas un membre');
  }
  const open = line.indexOf('(');
  if (open >= 0 && line.lastIndexOf(')') < open) {
    return refuse('parenthèse non refermée');
  }
  if (open < 0 && line.includes(')')) {
    return refuse('parenthèse fermante sans ouvrante');
  }
  const parsed = parseMemberText(line);
  if (parsed.name === '' || /\s/.test(parsed.name)) {
    return refuse(parsed.kind === 'method'
      ? 'attendu : « [visibilité]nom(paramètres) [type] »'
      : 'attendu : « [visibilité][type ]nom »');
  }
  // le texte réécrit doit se relire à l'identique
  const again = parseMemberText(memberTextOf(parsed));
  if (JSON.stringify(again) !== JSON.stringify(parsed)) {
    return refuse('texte ambigu : il ne se relirait pas à l\'identique');
  }
  return {
    ok: true,
    fields: {
      kind: parsed.kind,
      visibility: parsed.visibility,
      name: parsed.name,
      type: parsed.type,
      parameters: parsed.parameters,
      classifier: parsed.classifier
    }
  };
}
