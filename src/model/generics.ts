/**
 * Génériques Mermaid : Mermaid note `List<T>` avec des tildes
 * (`List~T~`), seule écriture possible dans le texte. Le dessin et
 * l'export PlantUML montrent la notation usuelle à chevrons ; le texte
 * stocké, lui, garde les tildes.
 */

/** Ce qui précède un tilde ouvrant : la fin d'un nom de type. */
const BEFORE_OPEN = /[\p{L}\p{N}_]/u;
/** Ce qui suit un tilde ouvrant : le début d'un type (ou `?`). */
const AFTER_OPEN = /[\p{L}\p{N}_?]/u;

/**
 * `List~T~` → `List<T>`, imbriqués et multiples compris
 * (`Map~K, List~V~~` → `Map<K, List<V>>`). Un tilde est ouvrant
 * s'il colle à un nom de type des deux côtés (`List~T`), fermant
 * sinon (`T~`, `~~`). Un texte qui ne s'équilibre pas ainsi est rendu
 * tel quel, plutôt que mal converti.
 */
export function genericsToAngles(text: string): string {
  if (!text.includes('~')) {
    return text;
  }
  const chars = [ ...text ];
  let depth = 0;
  for (let index = 0; index < chars.length; index++) {
    if (chars[index] !== '~') {
      continue;
    }
    const before = chars[index - 1] ?? '';
    const after = chars[index + 1] ?? '';
    if (BEFORE_OPEN.test(before) && AFTER_OPEN.test(after)) {
      chars[index] = '<';
      depth++;
    } else if (depth > 0) {
      chars[index] = '>';
      depth--;
    } else {
      return text;
    }
  }
  return depth === 0 ? chars.join('') : text;
}
