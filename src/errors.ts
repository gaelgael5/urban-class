/**
 * Erreurs du contrat (docs/contrat.yaml, section codes_erreur).
 *
 * L'hôte s'appuie sur les codes, jamais sur les textes : les messages
 * ne font pas partie du contrat.
 */

import type { ExportErrorCode } from './contract/exportTypes.ts';

/** Événement émis à chaque erreur ou avertissement. */
export const ERROR_EVENT = 'urban-class-error';

export type UrbanClassErrorCode =
  /** Mermaid invalide (line renseignée) — le texte est conservé. */
  | 'PARSE_ERROR'
  /** Le texte n'est ni un classDiagram ni un erDiagram (ou export
   * demandé pour un genre non couvert). */
  | 'UNSUPPORTED_DIAGRAM'
  /** Id inconnu passé à une méthode. */
  | 'UNKNOWN_ID'
  /** Avertissement — entrée d'annexe sans item correspondant. */
  | 'ORPHAN_ITEM'
  /** Avertissement — identifiant en double, le second est régénéré. */
  | 'DUPLICATE_ID'
  /** Modification demandée alors que readonly. */
  | 'READONLY'
  /** Méthode ou champ propre à l'autre genre. */
  | 'GENRE_MISMATCH'
  /** PlantUML illisible (line renseignée). */
  | 'PLANTUML_PARSE_ERROR'
  /** Avertissement — construction PlantUML ignorée lors d'un import. */
  | 'PLANTUML_UNSUPPORTED'
  /** Avertissement — contenu référencé non résolu (résolveur absent,
   * rejet, schéma illisible) ; la boîte reste en en-tête seul. */
  | 'REFERENCE_UNRESOLVED'
  /** Le contenu d'une boîte `contenu: reference` appartient au schéma
   * référencé : insertMember / retrait / modification refusés. */
  | 'REFERENCE_LOCKED'
  /** Nom de boîte invalide pour Mermaid (règle au README). */
  | 'INVALID_NAME'
  /** Renommage refusé : une ligne non comprise par le parseur cite
   * ce nom, la réécriture sans perte ne sait pas la corriger. */
  | 'RENAME_BLOCKED';

/** detail de l'événement `urban-class-error`. */
export interface ErrorDetail {
  code: UrbanClassErrorCode;
  message: string;
  line?: number;
  id?: string;
}

/** Erreur levée par les méthodes, portant le même code stable. */
export class UrbanClassError extends Error {
  readonly code: UrbanClassErrorCode;
  readonly line?: number;
  readonly id?: string;

  constructor(
    code: UrbanClassErrorCode,
    message: string,
    options: { line?: number; id?: string } = {}
  ) {
    super(message);
    this.name = 'UrbanClassError';
    this.code = code;
    this.line = options.line;
    this.id = options.id;
  }
}

/**
 * Erreur du standard d'export urban-* (contrat :
 * import_export.standard) : rejet des promesses de exportDiagram et
 * exportDocument, avec un code stable du standard. Les hôtes testent
 * `err.name === 'ExportError'` ou `err.code`, pas `instanceof` (la
 * classe peut venir d'un autre paquet).
 */
export class ExportError extends Error {
  readonly code: ExportErrorCode;
  /** Ce qui a été demandé et, pour une valeur inconnue, ce qui était
   * accepté. */
  readonly detail?: { requested?: string; accepted?: string[] };

  constructor(
    code: ExportErrorCode,
    message: string,
    detail?: { requested?: string; accepted?: string[] },
    options?: { cause?: unknown }
  ) {
    super(message, options);
    this.name = 'ExportError';
    this.code = code;
    if (detail !== undefined) {
      this.detail = detail;
    }
  }
}
