/**
 * Référence d'annexe d'un élément (contrat, annexe.familles) : la
 * mise en page lui réserve la place de son pictogramme, le dessin le
 * pose et en tire l'info-bulle.
 */

/** L'info-bulle du marqueur de lien d'un élément portant une
 * `reference` d'annexe ({ cle, type, nom }), ou undefined sans
 * référence. */
export function referenceOf(
  item: { extend: Record<string, unknown> }
): string | undefined {
  const reference = item.extend['reference'] as
    { cle?: unknown; type?: unknown; nom?: unknown } | null | undefined;
  if (reference === null || typeof reference !== 'object'
    || typeof reference.cle !== 'string' || reference.cle.trim() === '') {
    return undefined;
  }
  const name = typeof reference.nom === 'string'
    && reference.nom.trim() !== ''
    ? reference.nom.trim() : reference.cle.trim();
  return typeof reference.type === 'string' && reference.type.trim() !== ''
    ? `${ name } (${ reference.type.trim() })` : name;
}
