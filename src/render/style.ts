/**
 * Style d'une relation porté par l'annexe (contrat,
 * formats.annexe : items.<id de relation>.style) — couleur, trait,
 * épaisseur — et légende du diagramme (diagram.legende). Lus au
 * dessin seulement : le texte Mermaid n'en sait rien. Une valeur
 * inconnue est ignorée : le trait par défaut du genre reste.
 */

import type { Palette } from './palette.ts';

export type Trait = 'plein' | 'tirets' | 'pointilles';

/** Un style lu et validé (null : la valeur par défaut du genre). */
export interface RelationStyle {
  /** Jeton du thème (« accent »…) ou couleur CSS. */
  couleur: string | null;
  trait: Trait | null;
  epaisseur: number | null;
}

/** Une ligne de la légende. */
export interface LegendEntry {
  libelle: string;
  style: RelationStyle;
}

/** Les jetons de couleur du thème, comme les variables
 * --urban-class-* (contrat, rendu.theme). */
const TOKENS: Record<string, keyof Palette> = {
  'text': 'text',
  'muted': 'muted',
  'accent': 'accent',
  'surface': 'surface',
  'border': 'border',
  'note-background': 'noteFill',
  'note-border': 'noteBorder'
};

/** La clé de palette d'un jeton (propriété propre seulement :
 * « toString » n'est pas un jeton). */
function paletteKeyOf(token: string): keyof Palette | undefined {
  return Object.prototype.hasOwnProperty.call(TOKENS, token)
    ? TOKENS[token]
    : undefined;
}

const TRAITS: readonly Trait[] = [ 'plein', 'tirets', 'pointilles' ];

export const MIN_EPAISSEUR = 0.5;
export const MAX_EPAISSEUR = 6;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** true si le navigateur lit `value` comme une couleur CSS ; jamais
 * de guillemet ni de chevron (la valeur va dans un attribut SVG), ni
 * de var() : un SVG exporté ne la résoudrait pas — seuls les jetons
 * du thème suivent ses variables. */
function isCssColour(value: string): boolean {
  if (!/^[#a-z0-9(),.%\s/+-]+$/i.test(value) || /var\(/i.test(value)) {
    return false;
  }
  if (typeof CSS !== 'undefined' && typeof CSS.supports === 'function') {
    return CSS.supports('color', value);
  }
  return /^(#[0-9a-f]{3,8}|(rgb|rgba|hsl|hsla)\([^()]*\)|[a-z]+)$/i
    .test(value);
}

/** Lit un style d'annexe ; null s'il n'y a rien d'utilisable. */
export function parseRelationStyle(raw: unknown): RelationStyle | null {
  if (!isPlainObject(raw)) {
    return null;
  }
  let couleur: string | null = null;
  if (typeof raw.couleur === 'string') {
    const value = raw.couleur.trim();
    // « accent », « --urban-class-accent » ou
    // « var(--urban-class-accent) » : le même jeton
    const token = value
      .replace(/^var\(\s*(--urban-class-[a-z-]+)\s*\)$/i, '$1')
      .replace(/^--urban-class-/, '');
    if (paletteKeyOf(token) !== undefined) {
      couleur = token;
    } else if (value !== '' && isCssColour(value)) {
      couleur = value;
    }
  }
  const trait = TRAITS.includes(raw.trait as Trait)
    ? raw.trait as Trait
    : null;
  const epaisseur = typeof raw.epaisseur === 'number'
    && Number.isFinite(raw.epaisseur)
    && raw.epaisseur >= MIN_EPAISSEUR && raw.epaisseur <= MAX_EPAISSEUR
    ? raw.epaisseur
    : null;
  return couleur === null && trait === null && epaisseur === null
    ? null
    : { couleur, trait, epaisseur };
}

/** La légende de l'annexe (diagram.legende) : les lignes qui ont un
 * libellé ; une ligne sans style montre le trait par défaut. */
export function parseLegend(diagram: Record<string, unknown>): LegendEntry[] {
  const raw = diagram['legende'];
  if (!Array.isArray(raw)) {
    return [];
  }
  const out: LegendEntry[] = [];
  for (const entry of raw) {
    if (!isPlainObject(entry) || typeof entry.libelle !== 'string'
      || entry.libelle.trim() === '') {
      continue;
    }
    out.push({
      libelle: entry.libelle.trim(),
      style: parseRelationStyle(entry.style)
        ?? { couleur: null, trait: null, epaisseur: null }
    });
  }
  return out;
}

/** Ce que le dessin applique à un trait. */
export interface Stroke {
  colour: string;
  width: number;
  /** Attributs de pointillé (vide : trait plein). */
  dash: string;
}

/**
 * Le trait d'une relation : le style d'annexe l'emporte, champ par
 * champ, sur le trait par défaut du genre (`dashed`). Les tirets
 * sont ceux de « .. » en Mermaid ; tirets et points s'allongent avec
 * l'épaisseur.
 */
export function strokeOf(
  style: RelationStyle | null,
  palette: Palette,
  dashed: boolean
): Stroke {
  const couleur = style?.couleur ?? null;
  const key = couleur === null ? undefined : paletteKeyOf(couleur);
  const colour = couleur === null
    ? palette.text
    : key !== undefined ? palette[key] : couleur;
  const width = style?.epaisseur ?? 1;
  const trait = style?.trait ?? (dashed ? 'tirets' : 'plein');
  const k = Math.max(1, width);
  const dash = trait === 'tirets'
    ? ` stroke-dasharray="${ 5 * k } ${ 4 * k }"`
    : trait === 'pointilles'
      ? ` stroke-dasharray="${ k } ${ 3 * k }" stroke-linecap="round"`
      : '';
  return { colour, width, dash };
}
