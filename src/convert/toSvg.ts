/**
 * Export SVG autonome (contrat : exportSvg, fonction pure toSvg ;
 * standard d'export urban-*, §5) : même dessin que le composant pour
 * les deux genres, styles en ligne sans variable CSS de la page,
 * polices terminées par une famille générique, sans poignées ni
 * repères d'édition. Les positions viennent de l'annexe ; les boîtes
 * sans position sont placées par le moteur déterministe — rien ne
 * dépend de l'affichage. Diagramme vide : un SVG valide qui le dit.
 */

import type {
  ClassExtend, ClassModel, Position
} from '../contract/types.ts';
import { UrbanClassError } from '../errors.ts';
import { UrbanClassDocument } from '../model/document.ts';
import { normalizeExtend } from '../model/extend.ts';
import { parseDiagram } from '../model/parse.ts';
import { FONT_SIZE, layoutDiagram, MARGIN } from '../render/layout.ts';
import { createMeasurer } from '../render/measure.ts';
import { DEFAULTS, type Palette } from '../render/palette.ts';
import { renderDiagram } from '../render/svg.ts';

const measure = createMeasurer();

/** Familles génériques CSS : l'une d'elles termine toujours chaque
 * pile de polices, pour un rendu correct hors du navigateur. */
const GENERIC = /\b(serif|sans-serif|monospace|cursive|fantasy|system-ui)\s*$/i;

function endedGeneric(family: string, fallback: string): string {
  const trimmed = family.trim();
  return GENERIC.test(trimmed) ? trimmed : `${ trimmed }, ${ fallback }`;
}

function withGenericFont(palette: Palette): Palette {
  return {
    ...palette,
    fontFamily: endedGeneric(palette.fontFamily, 'sans-serif'),
    fontFamilyMono: endedGeneric(palette.fontFamilyMono, 'monospace')
  };
}

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Cadre d'un export selon le standard : marge (px) et fond (null :
 * transparent) ; `scale` multiplie la taille, pas les coordonnées. */
export interface SvgFrame {
  margin: number;
  background: string | null;
  scale?: number;
}

/** Les positions stockées dans l'annexe d'un document (boîtes et
 * notes) — celles que le moteur ne déplace jamais. */
export function documentPositions(
  doc: UrbanClassDocument
): Map<string, Position> {
  const positions = new Map<string, Position>();
  const model = doc.getModel();
  for (const box of model.boxes) {
    const position = doc.positionOf(box.id);
    if (position !== null) {
      positions.set(box.id, position);
    }
  }
  for (const note of model.notes) {
    const position = doc.positionOf(note.id);
    if (position !== null) {
      positions.set(note.id, position);
    }
  }
  return positions;
}

/** SVG autonome d'un modèle, et la taille du dessin (unités du SVG,
 * marge comprise, avant `scale`) — interne : partagé avec l'élément
 * et l'export standard. Sans `frame` : la marge du dessin (16 px),
 * pas de fond. */
export function svgDrawing(
  model: ClassModel,
  positions: Map<string, Position>,
  palette: Palette,
  frame?: SvgFrame
): { svg: string; width: number; height: number } {
  const safe = withGenericFont(palette);
  const scale = frame?.scale ?? 1;

  if (model.boxes.length === 0 && model.notes.length === 0) {
    // diagramme vide : un fichier valide qui le dit (standard, §4)
    const margin = frame?.margin ?? 0;
    const width = 240 + 2 * margin;
    const height = 60 + 2 * margin;
    const background = frame !== undefined && frame.background !== null
      ? `<rect x="${ -margin }" y="${ -margin }" width="${ width }"`
        + ` height="${ height }" fill="${
          escapeXml(frame.background) }"/>`
      : '';
    return {
      svg: '<svg xmlns="http://www.w3.org/2000/svg" version="1.1" '
        + `width="${ width * scale }" height="${ height * scale }" `
        + `viewBox="${ -margin } ${ -margin } ${ width } ${ height }" `
        + `font-family="${ escapeXml(safe.fontFamily) }"`
        + ` font-size="${ FONT_SIZE }">`
        + background
        + '<rect x="0.5" y="0.5" width="239" height="59" rx="3" '
        + `fill="${ escapeXml(safe.surface) }" `
        + `stroke="${ escapeXml(safe.border) }" stroke-dasharray="4 3"/>`
        + '<text x="120" y="35" text-anchor="middle" '
        + `fill="${ escapeXml(safe.muted) }">Diagramme vide</text></svg>`,
      width,
      height
    };
  }

  const { layout } = layoutDiagram(
    model, positions, measure, safe.fontFamily, safe.fontFamilyMono);
  // le dessin a sa marge propre (MARGIN) ; le cadre la remplace
  const shift = frame === undefined ? 0 : frame.margin - MARGIN;
  const width = layout.width + 2 * shift;
  const height = layout.height + 2 * shift;
  const origin = -shift;
  const background = frame !== undefined && frame.background !== null
    ? `<rect x="${ origin }" y="${ origin }" width="${ width }"`
      + ` height="${ height }" fill="${ escapeXml(frame.background) }"/>`
    : '';
  return {
    svg: '<svg xmlns="http://www.w3.org/2000/svg" version="1.1" '
      + `width="${ width * scale }" height="${ height * scale }" `
      + `viewBox="${ origin } ${ origin } ${ width } ${ height }">`
      + background
      + renderDiagram(model, layout, safe)
      + '</svg>',
    width,
    height
  };
}

/** Mermaid (+ annexe pour les positions) → SVG autonome, sans élément
 * dans la page (contrat : import_export.fonctions_pures), à
 * l'apparence par défaut du composant. Lève PARSE_ERROR ou
 * UNSUPPORTED_DIAGRAM. */
export function toSvg(
  mermaid: string,
  extend?: ClassExtend | string | null
): string {
  const parsed = parseDiagram(mermaid);
  if (!parsed.ok) {
    throw new UrbanClassError(parsed.error.code, parsed.error.message,
      { line: parsed.error.line });
  }
  let normalized: ClassExtend;
  try {
    normalized = normalizeExtend(extend ?? null);
  } catch (cause) {
    throw new UrbanClassError('PARSE_ERROR',
      `annexe illisible : ${ (cause as Error).message }`);
  }
  const doc = new UrbanClassDocument(parsed, normalized);
  return svgDrawing(doc.getModel(), documentPositions(doc), DEFAULTS).svg;
}
