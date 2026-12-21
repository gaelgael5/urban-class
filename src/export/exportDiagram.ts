/**
 * Export selon le standard urban-* (version 1 — contrat :
 * import_export.standard) : une requête (format, genre, version,
 * options) validée contre les capacités annoncées, puis produite à
 * partir du modèle — jamais du dessin affiché. Aucun effet de bord :
 * le document n'est que lu.
 *
 * Partagé par l'élément (exportDiagram) et la fonction pure
 * exportDocument(input, request, options).
 */

import type {
  ExportFormat,
  ExportOptionValue,
  ExportRequest,
  ExportResult,
  ExportWarning
} from '../contract/exportTypes.ts';
import type { ClassExtend, ClassModel, Genre } from '../contract/types.ts';
import {
  plantUmlOfModel,
  unknownLines,
  type PlantUmlReport
} from '../convert/toPlantUml.ts';
import { documentPositions, svgDrawing } from '../convert/toSvg.ts';
import { ExportError, UrbanClassError } from '../errors.ts';
import { UrbanClassDocument } from '../model/document.ts';
import { excerpt } from '../model/excerpt.ts';
import { normalizeExtend } from '../model/extend.ts';
import { parseDiagram } from '../model/parse.ts';
import { DEFAULTS, type Palette } from '../render/palette.ts';
import { EXPORT_FORMATS } from './capabilities.ts';
import { fontFallback, rasterize } from './raster.ts';

/** Ce que l'export lit : le document, ou pourquoi il n'y en a pas.
 * `drawn` : le modèle que montre le dessin (contenu résolu des boîtes
 * par référence compris) — les images (svg, png) le dessinent ; les
 * textes (mermaid, plantuml) restent ceux du document, qui n'écrit
 * jamais ce contenu. Absent : le modèle du document. */
export type ExportSource =
  | { kind: 'document'; doc: UrbanClassDocument; drawn?: ClassModel }
  | { kind: 'none' }
  | { kind: 'invalid'; error: UrbanClassError };

/** Contexte de l'élément (ou des options de la fonction pure). */
export interface ExportContext {
  /** Palette du thème « current ». */
  palette: Palette;
}

type Options = Record<string, ExportOptionValue>;

const ids = (list: ReadonlyArray<{ id: string }>) =>
  list.map((entry) => entry.id);

/** Valide la requête contre les capacités : valeur inconnue refusée,
 * jamais remplacée par le défaut. Le genre, validé ici contre la
 * liste du format, n'est résolu qu'une fois le document connu (son
 * défaut est le genre du document pour mermaid et plantuml). */
function resolveRequest(request: unknown): {
  format: ExportFormat;
  genre: string | undefined;
  version: string;
  options: Options;
} {
  const ask = (typeof request === 'object' && request !== null
    ? request : {}) as Partial<Record<keyof ExportRequest, unknown>>;
  const format = EXPORT_FORMATS.find((entry) => entry.id === ask.format);
  if (format === undefined) {
    throw new ExportError('EXPORT_FORMAT_UNKNOWN',
      `format d'export inconnu : « ${ String(ask.format) } »`,
      { requested: String(ask.format), accepted: ids(EXPORT_FORMATS) });
  }
  let genre: string | undefined;
  if (ask.genre !== undefined) {
    if (typeof ask.genre !== 'string'
      || !ids(format.genres).includes(ask.genre)) {
      throw new ExportError('EXPORT_GENRE_UNKNOWN',
        `genre inconnu pour ${ format.id } : « ${ String(ask.genre) } »`,
        { requested: String(ask.genre), accepted: ids(format.genres) });
    }
    genre = ask.genre;
  }
  let version: string;
  if (ask.version === undefined) {
    version = format.versions[0].id;
  } else if (typeof ask.version === 'string'
    && ids(format.versions).includes(ask.version)) {
    version = ask.version;
  } else {
    throw new ExportError('EXPORT_VERSION_UNKNOWN',
      `version inconnue pour ${ format.id } : « ${ String(ask.version) } »`,
      { requested: String(ask.version), accepted: ids(format.versions) });
  }

  const given = ask.options ?? {};
  if (typeof given !== 'object' || given === null || Array.isArray(given)) {
    throw new ExportError('EXPORT_OPTION_INVALID',
      'options : un objet { option: valeur } est attendu',
      { requested: String(given), accepted: ids(format.options) });
  }
  const options: Options = {};
  for (const spec of format.options) {
    options[spec.id] = spec.default;
  }
  for (const [ key, value ] of Object.entries(given)) {
    const spec = format.options.find((entry) => entry.id === key);
    const invalid = (why: string, accepted?: string[]) =>
      new ExportError('EXPORT_OPTION_INVALID',
        `option « ${ key } » de ${ format.id } : ${ why }`,
        { requested: key, accepted: accepted ?? ids(format.options) });
    if (spec === undefined) {
      throw invalid('inconnue');
    }
    if (spec.type === 'boolean' && typeof value !== 'boolean') {
      throw invalid('booléen attendu');
    }
    if (spec.type === 'number') {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw invalid('nombre attendu');
      }
      if ((spec.min !== undefined && value < spec.min)
        || (spec.max !== undefined && value > spec.max)) {
        throw invalid(`hors bornes (${ spec.min } à ${ spec.max })`);
      }
    }
    if (spec.type === 'enum'
      && (typeof value !== 'string'
        || !ids(spec.values ?? []).includes(value))) {
      throw invalid(`valeur « ${ String(value) } » inconnue`,
        ids(spec.values ?? []));
    }
    if (spec.type === 'string' && typeof value !== 'string') {
      throw invalid('texte attendu');
    }
    if (key === 'background' && !isColor(value as string)) {
      throw invalid(`couleur CSS attendue, reçu « ${ String(value) } »`);
    }
    options[key] = value as ExportOptionValue;
  }
  return { format, genre, version, options };
}

function isColor(value: string): boolean {
  if (value.trim().toLowerCase() === 'transparent') {
    return true;
  }
  return typeof CSS !== 'undefined' && typeof CSS.supports === 'function'
    ? CSS.supports('color', value)
    : /^#[0-9a-f]{3,8}$/i.test(value);
}

/** Le genre effectif de l'export : celui du document chargé (pas de
 * repli silencieux — un genre demandé qui ne correspond pas au
 * document est refusé, EXPORT_GENRE_UNKNOWN). */
function effectiveGenre(
  format: ExportFormat,
  requested: string | undefined,
  docGenre: Genre
): string {
  if (format.id === 'svg' || format.id === 'png') {
    return requested ?? format.genres[0].id;
  }
  if (format.id === 'mermaid') {
    const current = docGenre === 'class' ? 'classDiagram' : 'erDiagram';
    if (requested !== undefined && requested !== current) {
      throw new ExportError('EXPORT_GENRE_UNKNOWN',
        `genre « ${ requested } » : le document chargé est un ${ current }`,
        { requested, accepted: [ current ] });
    }
    return current;
  }
  // plantuml : diagrammes de classes seulement
  if (docGenre !== 'class') {
    throw new ExportError('EXPORT_GENRE_UNKNOWN',
      'export PlantUML : diagrammes de classes seulement ; le document'
      + ' chargé est un erDiagram',
      { requested: 'er', accepted: ids(format.genres) });
  }
  return requested ?? format.genres[0].id;
}

/** Nom de fichier : pas de titre de diagramme en urban-class — la
 * base est le genre du document (`class` ou `er`). */
export function exportFilename(genre: Genre, extension: string): string {
  return `${ genre === 'class' ? 'class' : 'er' }.${ extension }`;
}

/** Comptes par catégorie du modèle (seules les catégories non nulles). */
function countModel(model: ClassModel): Record<string, number> {
  const counts: Record<string, number> = {};
  const add = (key: string, n: number) => {
    if (n > 0) {
      counts[key] = (counts[key] ?? 0) + n;
    }
  };
  add('box', model.boxes.length);
  for (const box of model.boxes) {
    add('member', box.kind === 'class'
      ? box.members.length
      : box.attributes.length);
  }
  add('relation', model.relations.length);
  add('note', model.notes.length);
  return counts;
}

/** Produit l'export d'une source selon une requête (promesse rejetée
 * avec une ExportError, jamais levée). */
export async function runExport(source: ExportSource, request: unknown,
  context: ExportContext): Promise<ExportResult> {
  const resolved = resolveRequest(request);
  const { format, version, options } = resolved;
  if (source.kind === 'none') {
    throw new ExportError('EXPORT_NO_DOCUMENT', 'aucun document chargé');
  }
  if (source.kind === 'invalid') {
    throw new ExportError('EXPORT_FAILED',
      `le diagramme chargé est illisible : ${ source.error.message }`,
      undefined, { cause: source.error });
  }
  const doc = source.doc;
  const image = format.id === 'svg' || format.id === 'png';
  const model = image
    ? source.drawn ?? doc.getModel()
    : doc.getModel();
  const genre = effectiveGenre(format, resolved.genre, model.genre);
  const exported = countModel(model);
  const skipped: Record<string, number> = {};
  const warnings: ExportWarning[] = [];
  if (Object.keys(exported).length === 0) {
    warnings.push({ code: 'EXPORT_EMPTY',
      message: 'le diagramme est vide : fichier valide sans contenu' });
  }
  const unknown = unknownLines(doc.getMermaid());
  let content: string | Uint8Array;

  try {
    if (image) {
      // les lignes non interprétées ne sont pas dessinées
      for (const line of unknown) {
        warnings.push({ code: 'EXPORT_LINE_SKIPPED',
          message: `ligne non interprétée, absente du dessin : « ${
            excerpt(line) } »` });
      }
      if (unknown.length > 0) {
        skipped.line = unknown.length;
      }
      const colors = options.theme === 'current'
        ? context.palette
        : {
          ...DEFAULTS,
          fontFamily: context.palette.fontFamily,
          fontFamilyMono: context.palette.fontFamilyMono
        };
      const background = String(options.background).trim();
      const frame = {
        margin: Number(options.margin),
        background: background.toLowerCase() === 'transparent'
          ? null : background
      };
      const positions = documentPositions(doc);
      if (format.id === 'svg') {
        content = '<?xml version="1.0" encoding="UTF-8"?>\n'
          + svgDrawing(model, positions, colors, frame).svg;
      } else {
        const scale = Number(options.scale);
        const drawing = svgDrawing(model, positions, colors,
          { ...frame, scale });
        content = await rasterize(drawing.svg, drawing.width * scale,
          drawing.height * scale);
        const fallback = fontFallback(colors.fontFamily);
        if (fallback !== null) {
          warnings.push({ code: 'EXPORT_FONT_FALLBACK',
            message: `police « ${ fallback } » de la page, indisponible `
              + "dans l'image : rendu avec la police de repli" });
        }
      }
    } else if (format.id === 'mermaid') {
      // les lignes non interprétées restent telles quelles dans le texte
      if (unknown.length > 0) {
        exported.line = unknown.length;
      }
      content = doc.exportMermaid(options.withIds === true);
    } else {
      const report: PlantUmlReport = { skippedLines: [] };
      content = plantUmlOfModel(model, doc.getMermaid(),
        { withIds: options.withIds === true, report });
      for (const line of report.skippedLines) {
        warnings.push({ code: 'EXPORT_LINE_SKIPPED',
          message: `ligne non convertie, gardée en commentaire : « ${
            excerpt(line) } »` });
      }
      if (report.skippedLines.length > 0) {
        skipped.line = report.skippedLines.length;
      }
    }
  } catch (error) {
    if (error instanceof ExportError) {
      throw error;
    }
    throw new ExportError('EXPORT_FAILED',
      `échec de l'export ${ format.id } : ${ String(error) }`,
      undefined, { cause: error });
  }

  return {
    format: format.id,
    genre,
    version,
    mediaType: format.mediaType,
    filename: exportFilename(model.genre, format.extension),
    content,
    counts: { exported, skipped },
    warnings
  };
}

/** Options de la fonction pure exportDocument. */
export interface ExportDocumentOptions {
  /** Couleurs et police du thème « current » (défaut : l'apparence
   * par défaut du composant). */
  palette?: Partial<Palette>;
}

/**
 * Export standard sans élément dans la page (contrat :
 * import_export.fonctions_pures) : mêmes requête, résultat et erreurs
 * que exportDiagram. Un Mermaid ou une annexe illisibles rejettent
 * avec EXPORT_FAILED (cause : l'UrbanClassError).
 */
export function exportDocument(
  input: { mermaid: string; extend?: ClassExtend | string | null },
  request: ExportRequest,
  options: ExportDocumentOptions = {}
): Promise<ExportResult> {
  const context: ExportContext = {
    palette: { ...DEFAULTS, ...options.palette }
  };
  let source: ExportSource;
  if (typeof input?.mermaid !== 'string') {
    source = { kind: 'none' };
  } else {
    const parsed = parseDiagram(input.mermaid);
    if (!parsed.ok) {
      source = {
        kind: 'invalid',
        error: new UrbanClassError(parsed.error.code,
          parsed.error.message, { line: parsed.error.line })
      };
    } else {
      try {
        source = {
          kind: 'document',
          doc: new UrbanClassDocument(parsed,
            normalizeExtend(input.extend ?? null))
        };
      } catch (cause) {
        source = {
          kind: 'invalid',
          error: new UrbanClassError('PARSE_ERROR',
            `annexe illisible : ${ (cause as Error).message }`)
        };
      }
    }
  }
  return runExport(source, request, context);
}
