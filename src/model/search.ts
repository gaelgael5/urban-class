/**
 * Recherche des objets du diagramme (contrat : search) : les boîtes et
 * les relations, par leur libellé. Fonctions pures — lecture seule,
 * rien ici ne touche le document ni le dessin.
 */

import type {
  Box, ClassModel, ObjectMatch, Relation
} from '../contract/types.ts';

/** Un objet que search peut rendre : son identifiant, son libellé et
 * ses données vivantes. */
export interface SearchableObject extends ObjectMatch {
  objet: Box | Relation;
}

/** Les objets cherchables d'un modèle, dans l'ordre du document : les
 * boîtes, puis les relations. Les notes et les membres n'en sont pas.
 * Le libellé est le nom dessiné (libellé de la boîte ou de la
 * relation), ou l'identifiant pour un objet sans nom. */
export function searchableObjects(model: ClassModel): SearchableObject[] {
  const labelOf = (label: string, id: string): string =>
    label.trim() !== '' ? label.trim() : id;
  return [
    ...model.boxes.map((box) => ({
      id: box.id, label: labelOf(box.label, box.id), objet: box
    })),
    ...model.relations.map((relation) => ({
      id: relation.id,
      label: labelOf(relation.label, relation.id),
      objet: relation
    }))
  ];
}

/** Forme comparable d'un texte : sans accents, en minuscules, espaces
 * répétés réduits, sans espace au début ni à la fin. */
export function searchForm(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('fr')
    .replace(/\s+/g, ' ')
    .trim();
}

const COLLATOR = new Intl.Collator('fr', {
  sensitivity: 'base', numeric: true
});

/** Ordre alphabétique du libellé (collation 'fr', numérique), puis de
 * l'identifiant. */
export function compareMatches(a: ObjectMatch, b: ObjectMatch): number {
  return COLLATOR.compare(a.label, b.label)
    || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/**
 * Sépare les objets trouvés des autres. `found` : ceux dont le libellé
 * contient le texte, dans l'ordre que search rend — d'abord ceux dont
 * le libellé commence par le texte, puis les autres, chaque groupe par
 * compareMatches. `others` : le reste, par compareMatches. Un texte
 * vide trouve tout.
 */
export function splitMatches<T extends ObjectMatch>(
  objects: T[],
  text: string
): { found: T[]; others: T[] } {
  const wanted = searchForm(text);
  const ranked: Array<{ object: T; rank: number }> = [];
  const others: T[] = [];
  for (const object of objects) {
    const at = searchForm(object.label).indexOf(wanted);
    if (at === -1) {
      others.push(object);
    } else {
      ranked.push({ object, rank: at === 0 ? 0 : 1 });
    }
  }
  ranked.sort((a, b) =>
    a.rank - b.rank || compareMatches(a.object, b.object));
  others.sort(compareMatches);
  return { found: ranked.map(({ object }) => object), others };
}
