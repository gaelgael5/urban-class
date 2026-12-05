/**
 * Noms de boîte : les motifs acceptés par le parseur (et par
 * Mermaid), et la règle de conversion d'un texte libre, documentée
 * au README (« Noms de boîtes »). Le libellé, lui, accepte tout
 * (`class X["Libellé"]`).
 */

import type { Genre } from '../contract/types.ts';

/** Motif d'un nom valide, par genre (ceux du parseur). */
export const NAME_PATTERNS: Record<Genre, RegExp> = {
  class: /^[A-Za-z0-9_.]+$/,
  er: /^[A-Za-z0-9_-]+$/
};

/** Convertit un texte libre en nom de boîte valide : chaque séquence
 * de caractères hors motif devient un `_`, bornes nettoyées ;
 * rien d'utilisable → null. */
export function sanitizeName(genre: Genre, raw: string): string | null {
  const invalid = genre === 'class'
    ? /[^A-Za-z0-9_.]+/g
    : /[^A-Za-z0-9_-]+/g;
  const name = raw.trim().replace(invalid, '_')
    .replace(/^_+/, '').replace(/_+$/, '');
  return name === '' ? null : name;
}
