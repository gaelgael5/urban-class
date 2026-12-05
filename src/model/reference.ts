/**
 * Boîtes par référence (contrat, comportements.contenu_reference) :
 * conversion d'un objet JSON Schema, rendu par le délégué
 * `schemaResolver`, en contenu de boîte — membres publics (genre
 * class) ou attributs (genre er). Le contenu résolu vit en mémoire :
 * il n'est jamais écrit dans le Mermaid.
 */

import type {
  AttributeKey,
  EntityAttribute,
  Genre,
  Member
} from '../contract/types.ts';

/** Contenu résolu d'une boîte marquée `contenu: reference`. */
export interface ResolvedContent {
  /** `title` du schéma : libellé affiché (null = garder celui du
   * document). */
  label: string | null;
  /** Genre class. */
  members: Member[];
  /** Genre er. */
  attributes: EntityAttribute[];
}

const KEYS: readonly AttributeKey[] = [ 'PK', 'FK', 'UK' ];

/** `type`/`format` JSON Schema → type affiché (contrat,
 * comportements.contenu_reference.conversion). */
function typeOf(spec: Record<string, unknown>): string {
  const format = spec.format;
  if (format === 'date') {
    return 'date';
  }
  if (format === 'date-time') {
    return 'datetime';
  }
  if (format === 'uuid') {
    return 'uuid';
  }
  switch (spec.type) {
    case 'integer': return 'int';
    case 'number': return 'decimal';
    case 'boolean': return 'bool';
    case 'array': return 'list';
    case 'object': return 'object';
    default: return 'string';
  }
}

function isPlainObject(
  value: unknown
): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
    && !Array.isArray(value);
}

/**
 * Convertit un objet JSON Schema en contenu de boîte. Jette une
 * `Error` si la forme n'est pas exploitable (l'appelant la signale
 * en avertissement REFERENCE_UNRESOLVED).
 */
export function contentFromSchema(
  genre: Genre,
  boxId: string,
  schema: unknown
): ResolvedContent {
  if (!isPlainObject(schema)) {
    throw new Error('le schéma résolu doit être un objet JSON Schema');
  }
  const properties = schema.properties ?? {};
  if (!isPlainObject(properties)) {
    throw new Error('properties du schéma résolu illisible');
  }
  const label = typeof schema.title === 'string' && schema.title !== ''
    ? schema.title
    : null;
  const members: Member[] = [];
  const attributes: EntityAttribute[] = [];
  let rank = 0;
  for (const [ name, rawSpec ] of Object.entries(properties)) {
    const spec = isPlainObject(rawSpec) ? rawSpec : {};
    const id = `${ boxId }#${ rank }`;
    if (genre === 'class') {
      members.push({
        kind: 'attribute',
        id,
        visibility: '+',
        name,
        type: typeOf(spec),
        parameters: null,
        classifier: null,
        extend: {}
      });
    } else {
      const rawKeys = Array.isArray(spec['x-keys']) ? spec['x-keys'] : [];
      const comment = typeof spec.description === 'string'
        && spec.description !== ''
        ? spec.description
        : null;
      attributes.push({
        kind: 'attribute',
        id,
        type: typeOf(spec),
        name,
        keys: rawKeys.filter((key): key is AttributeKey =>
          KEYS.includes(key as AttributeKey)),
        comment,
        extend: {}
      });
    }
    rank++;
  }
  return { label, members, attributes };
}
