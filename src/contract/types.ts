/**
 * Forme machine du contrat (docs/contrat.yaml) : le modèle exposé,
 * les détails d'événements et les délégués. Ce fichier est publié
 * dans le paquet (dist/types) — c'est la surface publique.
 */

/** Genre du diagramme, lu sur la première instruction du texte. */
export type Genre = 'class' | 'er';

/** Noms des événements du contrat (section evenements). */
export const CHANGE_EVENT = 'urban-class-change';
export const SELECT_EVENT = 'urban-class-select';
export const CONNECT_EVENT = 'urban-class-connect';
export const REQUEST_EVENT = 'urban-class-request';
export const TOOL_EVENT = 'urban-class-tool';
export const RESOLVED_EVENT = 'urban-class-resolved';
export const ZOOM_EVENT = 'urban-class-zoom';
export const HISTORY_EVENT = 'urban-class-history';

/** Position d'une boîte ou d'une note (coin haut-gauche, px à 100 %). */
export interface Position {
  x: number;
  y: number;
}

/** Référence vers un objet de l'hôte (familles urban-*). */
export interface HostReference {
  cle: string;
  type: string;
  nom?: string;
  [key: string]: unknown;
}

/** Entrée d'annexe d'un item (clés hôte conservées sans être lues). */
export interface ExtendEntry {
  position?: Position;
  description?: string;
  reference?: HostReference;
  icon?: string;
  /** Boîte : noms des membres ou attributs masqués au dessin (le
   * document les garde ; vide ou absent = tout montrer). */
  proprietes_exclues?: string[];
  /** Boîte : `reference` — les membres ou attributs vivent dans
   * l'objet pointé par `reference`, résolus au chargement par le
   * délégué schemaResolver, jamais écrits dans le Mermaid. */
  contenu?: string;
  [key: string]: unknown;
}

/** Entrée d'annexe du diagramme entier. */
export interface DiagramExtend {
  references?: HostReference[];
  [key: string]: unknown;
}

/** L'annexe `.extend.yaml` entière. */
export interface ClassExtend {
  version: 1;
  diagram?: DiagramExtend;
  items: Record<string, ExtendEntry>;
  [key: string]: unknown;
}

/** Membre d'une classe (attribut ou méthode) — genre class. */
export interface Member {
  kind: 'attribute' | 'method';
  /** `<id de la boîte>#<rang>` (rang à partir de 0). */
  id: string;
  visibility: '+' | '-' | '#' | '~' | null;
  name: string;
  /** Type de l'attribut, ou type de retour d'une méthode. */
  type: string | null;
  /** Méthode : le texte entre parenthèses. */
  parameters: string | null;
  classifier: 'static' | 'abstract' | null;
  extend: ExtendEntry;
}

/** Classe — genre class. */
export interface ClassBox {
  kind: 'class';
  /** Nom Mermaid. */
  id: string;
  /** Libellé affiché (class A["Libellé"]), sinon id. */
  label: string;
  /** interface, abstract, enumeration, service… (<<…>>). */
  annotation: string | null;
  /** class Liste~T~. */
  generic: string | null;
  namespace: string | null;
  members: Member[];
  extend: ExtendEntry;
  /** Position effective (stockée ou calculée). */
  position: Position;
}

/** Clé d'attribut d'entité — genre er. */
export type AttributeKey = 'PK' | 'FK' | 'UK';

/** Attribut d'une entité — genre er. */
export interface EntityAttribute {
  kind: 'attribute';
  /** `<id de l'entité>#<rang>`. */
  id: string;
  type: string;
  name: string;
  keys: AttributeKey[];
  comment: string | null;
  extend: ExtendEntry;
}

/** Entité — genre er. */
export interface Entity {
  kind: 'entity';
  id: string;
  /** Alias (ENTITE["Libellé"]), sinon id. */
  label: string;
  attributes: EntityAttribute[];
  extend: ExtendEntry;
  position: Position;
}

/** Types de relation — genre class (les 8 du contrat). */
export type ClassRelationType =
  | 'inheritance'
  | 'composition'
  | 'aggregation'
  | 'association'
  | 'dependency'
  | 'realization'
  | 'link'
  | 'link-dashed';

/** Cardinalité — genre er. */
export type ErCardinality =
  | 'zero-or-one'
  | 'exactly-one'
  | 'zero-or-more'
  | 'one-or-more';

/** Relation, les champs propres à un genre absents dans l'autre. */
export interface Relation {
  kind: 'relation';
  id: string;
  from: string;
  to: string;
  label: string;
  /** Genre class. */
  type_class?: ClassRelationType;
  /** Genre class : texte libre ("1", "0..*"). */
  cardinality_class?: { from: string | null; to: string | null };
  /** Genre er. */
  cardinality_er?: { from: ErCardinality; to: ErCardinality };
  /** Genre er : `--` (identifiante) ou `..` (non identifiante). */
  identifying?: boolean;
  extend: ExtendEntry;
}

/** Note (genre class) : `note for X "…"` ou `note "…"`. */
export interface Note {
  kind: 'note';
  id: string;
  for: string | null;
  text: string;
  extend: ExtendEntry;
  position: Position;
}

export type Box = ClassBox | Entity;

export type Item = ClassBox | Entity | Relation | Note | Member
  | EntityAttribute;

/** getModel() — contrat, modele.Modele. */
export interface ClassModel {
  genre: Genre;
  direction: string | null;
  boxes: Box[];
  relations: Relation[];
  notes: Note[];
  /** L'entrée diagram de l'annexe (une copie). */
  extend: DiagramExtend;
}

/** getSource() / setSource(). */
export interface ClassSource {
  mermaid: string;
  extend: ClassExtend;
}

/** detail de urban-class-change. */
export interface ChangeDetail {
  mermaid: string;
  extend: ClassExtend;
}

/** detail de urban-class-select. */
export interface SelectDetail {
  items: Item[];
  apply: (id: string, patch: Record<string, unknown>) => void;
}

/** detail de urban-class-connect. */
export interface ConnectDetail {
  from: string;
  to: string;
  genre: Genre;
  apply: (relation: Partial<Relation>) => void;
}

/** Les actions qu'une demande urban-class-request peut porter : les
 * méthodes d'édition de structure de l'élément. */
export type RequestAction = 'insertBox' | 'insertMember'
  | 'insertRelation' | 'insertNote' | 'update' | 'updateDiagram'
  | 'remove';

/** detail de urban-class-request (structure=host). */
export interface RequestDetail {
  action: RequestAction;
  /** Les arguments de la méthode `action` (une copie) : l'objet passé
   * pour insertBox, insertRelation, insertNote et updateDiagram ;
   * `{ id, patch }` pour update, `{ boxId, member, index? }` pour
   * insertMember, `{ ids }` pour remove. */
  args: Record<string, unknown>;
  /** Fait exécuter la demande par le composant, comme en
   * structure=component (une action annulable, urban-class-change) ;
   * rend ce que la méthode rend. Une seule fois : les appels suivants
   * ne font rien et rendent undefined. */
  apply: () => unknown;
}

/** Modes de zoom (contrat : proprietes.zoom). */
export type ZoomMode = 'fixed' | 'fit-width' | 'fit-all';

/** detail de urban-class-zoom. */
export interface ZoomDetail {
  zoom: number;
  mode: ZoomMode;
}

/** detail de urban-class-history. */
export interface HistoryDetail {
  canUndo: boolean;
  canRedo: boolean;
}

/** Outil d'objet injecté par l'hôte (propriété itemTools) : une
 * icône SVG, son libellé au survol, et le nom rendu par
 * urban-class-tool au clic. */
export interface ItemTool {
  name: string;
  label: string;
  svg: string;
}

/** detail de urban-class-tool : l'utilisateur a cliqué l'outil
 * `tool` sur la boîte `id` — l'action appartient à l'hôte. */
export interface ToolDetail {
  tool: string;
  id: string;
}

/** detail de urban-class-resolved : toutes les boîtes marquées
 * `contenu: reference` d'un chargement sont réglées ; `failed` liste
 * celles dont la résolution a échoué. */
export interface ResolvedDetail {
  failed: string[];
}

/** Délégué schemaResolver (contrat : delegues) : résout la
 * `reference` d'annexe d'une boîte marquée `contenu: reference` en
 * objet JSON Schema. */
export type SchemaResolverDelegate = (
  reference: HostReference
) => Promise<unknown>;

/** Délégué textEditor (contrat : delegues). */
export type TextEditorDelegate = (
  container: HTMLElement,
  options: {
    value: string;
    onChange: (value: string) => void;
    item: Item;
  }
) => () => void;

/** Un résultat de search(texte) : une boîte ou une relation du
 * diagramme, telle que select la prend. */
export interface ObjectMatch {
  /** Identifiant de l'élément : nom Mermaid d'une boîte, `r-…` d'une
   * relation — celui que select et update prennent. */
  id: string;
  /** Libellé : le nom dessiné (libellé de la boîte ou de la
   * relation), ou l'identifiant pour un objet sans nom. */
  label: string;
}

/** Un objet proposé au délégué search. */
export interface SearchCandidate extends ObjectMatch {
  /** Verdict de la recherche du composant : son libellé contient le
   * texte. */
  trouve: boolean;
  /** Données vivantes de l'objet : la boîte ou la relation telle que
   * getModel() la rend au moment de l'appel (modifications de la
   * session et contenu résolu compris). Une relation porte `from` et
   * `to`. */
  objet: Box | Relation;
}

/** Délégué search (contrat : delegues) : reçoit le texte et TOUS les
 * objets du diagramme, rend les identifiants à garder, dans l'ordre
 * voulu. */
export type SearchDelegate = (
  texte: string,
  candidats: SearchCandidate[]
) => Promise<string[]> | string[];

/** Délégués facultatifs (propriété delegates de l'élément). */
export interface UrbanClassDelegates {
  textEditor?: TextEditorDelegate;
  schemaResolver?: SchemaResolverDelegate;
  search?: SearchDelegate;
}
