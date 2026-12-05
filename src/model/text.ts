/**
 * Texte des libellés dans le Mermaid stocké, compatible Mermaid 11
 * (version annoncée, contrat : import_export.mermaid) :
 * - à l'écriture, `;` (séparateur d'instructions pour Mermaid) s'écrit
 *   `#59;` ;
 * - à la lecture, les codes numériques Mermaid `#59;`, `#9829;`… sont
 *   décodés dans le modèle, comme Mermaid les affiche.
 * Même règle dans le parseur Python (urban_class/parse.py).
 */

/** Décode les codes numériques Mermaid (`#59;` → `;`). */
export function decodeEntities(text: string): string {
  return text.replace(/#(\d{1,7});/g, (whole, digits: string) => {
    const code = Number(digits);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

/** Encode un libellé pour le Mermaid stocké (`;` → `#59;`). Encoder
 * `;` suffit : un `#12;` saisi s'écrit `#12#59;`, relu `#12;`. */
export function encodeText(text: string): string {
  return text.replace(/;/g, '#59;');
}

/** Encode un texte écrit ENTRE GUILLEMETS dans le Mermaid stocké
 * (libellé de boîte, note, libellé de relation er, commentaire
 * d'attribut) : comme encodeText, plus `"` → `#34;`, sinon le
 * guillemet saisi fermerait la chaîne. Relu par decodeEntities des
 * deux côtés (TS et Python). */
export function encodeQuoted(text: string): string {
  return encodeText(text).replace(/"/g, '#34;');
}
