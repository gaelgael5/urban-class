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

/** Retire les `_` du début et de la fin. Sans expression : « _+$ »
 * relisait chaque suite de `_` jusqu'au bout, en temps quadratique sur
 * un nom fait de milliers de `_`. */
function trimUnderscores(text: string): string {
  let start = 0;
  while (start < text.length && text[start] === '_') {
    start++;
  }
  let end = text.length;
  while (end > start && text[end - 1] === '_') {
    end--;
  }
  return text.slice(start, end);
}

/** Convertit un texte libre en nom de boîte valide : chaque séquence
 * de caractères hors motif devient un `_`, bornes nettoyées ;
 * rien d'utilisable → null. */
export function sanitizeName(genre: Genre, raw: string): string | null {
  const invalid = genre === 'class'
    ? /[^A-Za-z0-9_.]+/g
    : /[^A-Za-z0-9_-]+/g;
  const name = trimUnderscores(raw.trim().replace(invalid, '_'));
  return name === '' ? null : name;
}
