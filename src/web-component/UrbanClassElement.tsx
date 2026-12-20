import * as React from 'react';
import { createRoot, type Root } from 'react-dom/client';

import {
  CHANGE_EVENT,
  CONNECT_EVENT,
  HISTORY_EVENT,
  REQUEST_EVENT,
  RESOLVED_EVENT,
  SELECT_EVENT,
  TOOL_EVENT,
  ZOOM_EVENT,
  type ClassExtend,
  type ClassModel,
  type ClassRelationType,
  type ClassSource,
  type Genre,
  type Item,
  type ItemTool,
  type Member,
  type ObjectMatch,
  type Position,
  type RequestAction,
  type RequestDetail,
  type SchemaResolverDelegate,
  type SearchCandidate,
  type TextEditorDelegate,
  type UrbanClassDelegates,
  type ZoomMode
} from '../contract/types.ts';
import type {
  ExportCapabilities,
  ExportRequest,
  ExportResult
} from '../contract/exportTypes.ts';
import { fromPlantUml } from '../convert/fromPlantUml.ts';
import { plantUmlOfModel, unknownLines } from '../convert/toPlantUml.ts';
import { documentPositions, svgDrawing } from '../convert/toSvg.ts';
import {
  ERROR_EVENT,
  UrbanClassError,
  type ErrorDetail
} from '../errors.ts';
import { exportCapabilities } from '../export/capabilities.ts';
import {
  runExport, type ExportSource
} from '../export/exportDiagram.ts';
import { UrbanClassDocument } from '../model/document.ts';
import { emptyExtend, normalizeExtend } from '../model/extend.ts';
import { parseDiagram } from '../model/parse.ts';
import { parseMemberInput } from '../model/members.ts';
import { sanitizeName } from '../model/names.ts';
import { searchableObjects, splitMatches } from '../model/search.ts';
import {
  contentFromSchema, type ResolvedContent
} from '../model/reference.ts';
import {
  FONT_SIZE, NAME_FONT_SIZE, layoutDiagram, memberLineRect, type Layout
} from '../render/layout.ts';
import { createMeasurer } from '../render/measure.ts';
import {
  livePalette, resolvedPalette
} from '../render/palette.ts';
import { renderDiagram, standaloneSvg } from '../render/svg.ts';

/** Délai avant d'appliquer le texte tapé dans la vue source. */
const APPLY_DELAY_MS = 200;

/** Une frappe dans la vue source à moins de ce délai (ms) de la
 * précédente prolonge la même action d'historique. */
const SOURCE_BURST_MS = 1500;

/** Zoom : bornes et paliers (contrat : proprietes.zoom). */
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 4;
const ZOOM_LEVELS = [ 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4 ];

/** Profondeur d'historique par défaut (contrat : undoDepth). */
const DEFAULT_UNDO_DEPTH = 100;

/** Pas d'aimantation par défaut (contrat : proprietes.grid). */
const DEFAULT_GRID = 8;

/** En deçà de ce déplacement écran (px), un appui-relâché reste un
 * clic de sélection, pas un glissement (contrat :
 * comportements.deplacement). */
const DRAG_THRESHOLD_PX = 3;

/** Déplacement minimal (px) pour qu'un glissement depuis le vide
 * devienne un lasso — en deçà, c'est un clic (comme urban-sequence). */
const LASSO_THRESHOLD_PX = 5;

/** Direction d'un pas au clavier, par touche flèche. */
const ARROW_STEPS: Record<string, readonly [number, number]> = {
  ArrowLeft: [ -1, 0 ],
  ArrowRight: [ 1, 0 ],
  ArrowUp: [ 0, -1 ],
  ArrowDown: [ 0, 1 ]
};

const STYLE = `
:host, .urban-class-root {
  display: block;
  height: 100%;
}
.urban-class-root {
  --uc-font: var(--urban-class-font-family,
    system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif);
  --uc-mono: var(--urban-class-font-family-mono,
    ui-monospace, 'SF Mono', Menlo, Consolas, monospace);
  --uc-text: var(--urban-class-text, #13232e);
  --uc-muted: var(--urban-class-muted, #64727b);
  --uc-accent: var(--urban-class-accent, #0f5c55);
  --uc-surface: var(--urban-class-surface, #ffffff);
  --uc-border: var(--urban-class-border, #b9c7cc);
  display: flex;
  flex-direction: column;
  font-family: var(--uc-font);
  color: var(--uc-text);
  background: var(--uc-surface);
  min-height: 120px;
}
.urban-class-waiting, .urban-class-empty {
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: center;
  justify-content: center;
  flex: 1;
  color: var(--uc-muted);
  text-align: center;
  padding: 16px;
  box-sizing: border-box;
}
.urban-class-waiting strong { color: var(--uc-text); }
.urban-class-waiting code, .urban-class-empty code {
  font-family: var(--uc-mono);
}
.urban-class-bar {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 6px;
  border-bottom: 1px solid var(--uc-border);
  flex: none;
}
.urban-class-bar button {
  font: inherit;
  font-size: 12px;
  padding: 1px 7px;
  border: 1px solid var(--uc-border);
  border-radius: 3px;
  background: var(--uc-surface);
  color: var(--uc-text);
  cursor: pointer;
}
.urban-class-bar button:hover { border-color: var(--uc-accent); }
.urban-class-bar button:disabled {
  opacity: 0.4;
  cursor: default;
  border-color: var(--uc-border);
}
.urban-class-bar button[aria-pressed="true"] {
  border-color: var(--uc-accent);
  color: var(--uc-accent);
  background: color-mix(in srgb, var(--uc-accent) 10%, var(--uc-surface));
}
.urban-class-toolbox {
  display: flex;
  gap: 4px;
  margin-right: 8px;
}
.urban-class-insert-hint {
  position: absolute;
  top: 6px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 3;
  padding: 5px 10px;
  background: var(--uc-accent);
  color: var(--uc-surface);
  border-radius: 4px;
  font-size: 12px;
  pointer-events: none;
  white-space: nowrap;
}
.urban-class-zoom-level {
  font-size: 12px;
  color: var(--uc-muted);
  min-width: 42px;
  text-align: center;
}
.urban-class-error {
  flex: none;
  padding: 6px 10px;
  font-size: 13px;
  color: #9c2b2b;
  border-bottom: 1px solid var(--uc-border);
  background: color-mix(in srgb, #9c2b2b 6%, var(--uc-surface));
}
.urban-class-scroll {
  flex: 1;
  overflow: auto;
  min-height: 0;
  position: relative;
  display: flex;
}
/* le repère des coordonnées contenu ; margin auto : centré dans la
   zone quand le dessin est plus petit qu'elle, et le défilement
   reste sain quand il déborde */
.urban-class-content {
  position: relative;
  flex: none;
  margin: auto;
}
.urban-class-lasso {
  position: absolute;
  z-index: 3;
  border: 1px dashed var(--uc-accent);
  background: color-mix(in srgb, var(--uc-accent) 8%, transparent);
  pointer-events: none;
}
.urban-class-props {
  position: absolute;
  z-index: 5;
  min-width: 220px;
  max-width: 280px;
  box-sizing: border-box;
  padding: 8px 10px 10px;
  border: 1px solid var(--uc-border);
  border-radius: 6px;
  background: var(--uc-surface);
  color: var(--uc-text);
  font: 12px/1.45 system-ui, sans-serif;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.18);
  cursor: default;
}
.urban-class-props header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
  font-weight: 600;
}
.urban-class-props header code {
  font-weight: 400;
  color: var(--uc-muted);
}
.urban-class-props .uc-close {
  border: none;
  background: none;
  padding: 0 2px;
  color: var(--uc-muted);
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}
.urban-class-props .uc-close:hover {
  color: var(--uc-text);
}
.urban-class-props .uc-field {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 6px;
}
.urban-class-props .uc-field > span {
  color: var(--uc-muted);
}
.urban-class-props input[type="text"],
.urban-class-props input:not([type]),
.urban-class-props select,
.urban-class-props textarea {
  box-sizing: border-box;
  width: 100%;
  padding: 3px 5px;
  border: 1px solid var(--uc-border);
  border-radius: 4px;
  background: var(--uc-surface);
  color: var(--uc-text);
  font: inherit;
}
.urban-class-props .uc-keys {
  display: flex;
  gap: 10px;
}
.urban-class-props .uc-keys label {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}
.urban-class-props .uc-description-area {
  min-height: 48px;
  resize: vertical;
}
.urban-class-props .uc-description-static {
  white-space: pre-wrap;
  color: var(--uc-text);
}
.urban-class-props .uc-hint {
  margin-top: 6px;
  color: var(--uc-muted);
}
.urban-class-inline.urban-class-inline-invalid {
  border-color: #9c2b2b;
  box-shadow: 0 0 0 2px color-mix(in srgb, #9c2b2b 25%, transparent);
}
.urban-class-inline {
  position: absolute;
  box-sizing: border-box;
  z-index: 2;
  padding: 0 6px;
  border: 1px solid var(--uc-accent);
  border-radius: 3px;
  outline: none;
  background: var(--uc-surface);
  color: var(--uc-text);
  font-family: var(--uc-font);
}
.urban-class-diagram {
  line-height: 0;
  /* un double-clic sur un titre ou un membre ne surligne pas son
   * texte (l'édition sur place a son propre champ, sélectionnable) */
  -webkit-user-select: none;
  user-select: none;
}
.urban-class-diagram [data-item-id] { cursor: pointer; }
.urban-class-diagram .uc-affordances { opacity: 0; }
.urban-class-diagram .uc-handle {
  cursor: crosshair;
  touch-action: none;
}
.urban-class-diagram .uc-tools-toggle { cursor: pointer; }
.urban-class-diagram .uc-add-member { display: none; cursor: pointer; }
.urban-class-diagram g[data-selected] + .uc-affordances .uc-add-member {
  display: inline;
}
.urban-class-diagram g[data-item-id]:hover + .uc-affordances,
.urban-class-diagram g[data-selected] + .uc-affordances,
.urban-class-diagram .uc-affordances:hover { opacity: 1; }
.urban-class-tools {
  position: absolute;
  z-index: 2;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 3px;
  border: 1px solid var(--uc-border);
  border-radius: 4px;
  background: var(--uc-surface);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.12);
}
.urban-class-tools button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 3px;
  border: 1px solid transparent;
  border-radius: 3px;
  background: none;
  color: var(--uc-text);
  cursor: pointer;
}
.urban-class-tools button:hover {
  border-color: var(--uc-accent);
  color: var(--uc-accent);
}
.urban-class-tools button svg {
  width: 100%;
  height: 100%;
  display: block;
}
.urban-class-connect-overlay {
  position: absolute;
  left: 0;
  top: 0;
  z-index: 1;
  overflow: visible;
  pointer-events: none;
}
/* tracé de relation en cours : croix ; au survol d'une boîte cible,
   le curseur montre que le lien peut s'y déposer */
.urban-class-scroll.urban-class-connecting,
.urban-class-scroll.urban-class-connecting * {
  cursor: crosshair;
}
.urban-class-scroll.urban-class-connect-target,
.urban-class-scroll.urban-class-connect-target * {
  /* le même curseur que le dépôt d'un objet (le petit + vert) */
  cursor: copy;
}
.urban-class-diagram g[data-selected] > rect {
  stroke: var(--uc-accent);
  stroke-width: 2;
}
.urban-class-diagram g[data-selected] > polyline {
  stroke: var(--uc-accent);
  stroke-width: 2;
}
.urban-class-diagram text[data-selected],
.urban-class-diagram g[data-selected] > text {
  fill: var(--uc-accent);
}
.urban-class-source {
  flex: 1;
  width: 100%;
  box-sizing: border-box;
  border: none;
  outline: none;
  resize: none;
  padding: 10px;
  font-family: var(--uc-mono);
  font-size: 13px;
  line-height: 1.5;
  color: var(--uc-text);
  background: var(--uc-surface);
  white-space: pre;
}
`;

interface SourceError {
  code: 'PARSE_ERROR' | 'UNSUPPORTED_DIAGRAM';
  message: string;
  line?: number;
}

/** Éditeur sur place : libellé d'une boîte, texte d'une note
 * (double-clic) ou nom d'une boîte posée depuis la boîte à outils,
 * positionné sur le dessin aux coordonnées écran. */
/** Ce que vise l'édition sur place : libellé ou nom d'une boîte,
 * texte d'une note, ligne d'un membre, ou ligne à ajouter sous une
 * boîte (id : celui de la boîte). */
type InlineTarget = 'label' | 'name' | 'text' | 'member' | 'new-member';

/** Une modification de structure, telle qu'elle part en
 * urban-class-request en structure=host : l'action, ses arguments et
 * de quoi l'exécuter (apply). */
interface StructureRequest {
  action: RequestAction;
  args: Record<string, unknown>;
  run: () => unknown;
}

/** Édition sur place en cours. `seq` numérote les éditions (un champ
 * remplacé ne valide plus rien) ; `invalid` : motif d'un texte refusé. */
interface InlineState {
  id: string;
  target: InlineTarget;
  seq: number;
  invalid: string | null;
}

interface InlineEditView {
  id: string;
  target: InlineTarget;
  /** Numéro de l'édition : un champ remplacé ne valide plus rien. */
  seq: number;
  value: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  bold: boolean;
  mono: boolean;
  /** Texte refusé : le motif (champ signalé), null sinon. */
  invalid: string | null;
}

/** Flèche provisoire d'un tracé de relation en cours, en
 * coordonnées écran (zoom appliqué). */
interface ConnectView {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** true : une boîte cible est sous le pointeur (le curseur le
   * montre). */
  over: boolean;
}

/** Panneau des outils d'objet (itemTools) déplié par le chevron,
 * aux coordonnées écran, à droite de la boîte. */
interface ToolsPanelView {
  id: string;
  x: number;
  y: number;
  tools: ItemTool[];
}

/** La petite fenêtre de propriétés intégrée (contrat :
 * urban-class-select — preventDefault la masque), aux coordonnées
 * contenu (zoom appliqué). */
interface PropsWindowView {
  item: Item;
  genre: Genre;
  x: number;
  y: number;
}

const KIND_LABELS: Record<string, string> = {
  class: 'Classe',
  entity: 'Entité',
  attribute: 'Attribut',
  method: 'Méthode',
  relation: 'Relation',
  note: 'Note'
};

const CLASS_RELATION_TYPES: ClassRelationType[] = [
  'inheritance', 'composition', 'aggregation', 'association',
  'dependency', 'realization', 'link', 'link-dashed'
];

const ER_CARDINALITY_CHOICES: Array<{ value: string; label: string }> = [
  { value: 'zero-or-one', label: 'zéro ou une' },
  { value: 'exactly-one', label: 'exactement une' },
  { value: 'zero-or-more', label: 'zéro ou plusieurs' },
  { value: 'one-or-more', label: 'une ou plusieurs' }
];

function Field(props: { label: string; children: React.ReactNode }) {
  return (
    <label className="uc-field">
      <span>{props.label}</span>
      {props.children}
    </label>
  );
}

/** Champ de nom : appliqué à la validation (Entrée ou sortie du
 * champ) seulement — un renommage par frappe multiplierait les
 * collisions et l'historique. */
function NameField(props: {
  label: string;
  value: string;
  readOnly: boolean;
  onCommit: (value: string) => void;
}) {
  const [ draft, setDraft ] = React.useState(props.value);
  React.useEffect(() => {
    setDraft(props.value);
  }, [ props.value ]);
  const commit = () => {
    const value = draft.trim();
    if (value !== '' && value !== props.value && !props.readOnly) {
      props.onCommit(value);
    } else {
      setDraft(props.value);
    }
  };
  return (
    <Field label={props.label}>
      <input value={draft} readOnly={props.readOnly}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            commit();
          } else if (event.key === 'Escape') {
            setDraft(props.value);
          }
        }} />
    </Field>
  );
}

/** Délégué textEditor par défaut du contrat : une zone de texte
 * simple. */
const defaultTextEditor: TextEditorDelegate = (container, options) => {
  const textarea = document.createElement('textarea');
  textarea.className = 'uc-description-area';
  textarea.value = options.value;
  textarea.rows = 4;
  textarea.addEventListener('input',
    () => options.onChange(textarea.value));
  container.appendChild(textarea);
  return () => textarea.remove();
};

/** Section « Description (Markdown) » : monte le délégué textEditor
 * de l'hôte (ou la zone de texte par défaut) et appelle son dispose
 * quand la sélection change ou que la fenêtre se ferme. */
function DescriptionSection(props: {
  item: Item;
  delegate: TextEditorDelegate | null;
  readOnly: boolean;
  onChange: (id: string, value: string) => void;
}) {
  const ref = React.useRef<HTMLDivElement | null>(null);
  const description = typeof props.item.extend.description === 'string'
    ? props.item.extend.description
    : '';
  const { item, delegate, readOnly, onChange } = props;
  React.useEffect(() => {
    const container = ref.current;
    if (container === null || readOnly) {
      return undefined;
    }
    const editor = delegate ?? defaultTextEditor;
    const dispose = editor(container, {
      value: typeof item.extend.description === 'string'
        ? item.extend.description
        : '',
      onChange: (value) => onChange(item.id, value),
      item
    });
    return () => {
      try {
        if (typeof dispose === 'function') {
          dispose();
        }
      } finally {
        container.replaceChildren();
      }
    };
    // remonté seulement quand l'élément ou le délégué change
  }, [ item.id, delegate, readOnly ]);
  if (readOnly) {
    return (
      <div className="uc-field">
        <span>Description (Markdown)</span>
        <div className="uc-description-static">
          {description === '' ? '—' : description}
        </div>
      </div>
    );
  }
  return (
    <div className="uc-field">
      <span>Description (Markdown)</span>
      <div ref={ref} />
    </div>
  );
}

/** La petite fenêtre de propriétés (contrat : urban-class-select,
 * fenêtre masquée par preventDefault) : les champs du modèle selon
 * le genre et le type d'élément, la description Markdown par le
 * délégué textEditor. */
function PropsWindow(props: {
  view: PropsWindowView;
  readOnly: boolean;
  textEditor: TextEditorDelegate | null;
  onApply: (id: string, patch: Record<string, unknown>) => void;
  onDescription: (id: string, value: string) => void;
  onClose: () => void;
}) {
  const { view, readOnly } = props;
  const item = view.item;
  const apply = (patch: Record<string, unknown>) => {
    if (!readOnly) {
      props.onApply(item.id, patch);
    }
  };

  let fields: React.ReactNode = null;
  if (item.kind === 'class' || item.kind === 'entity') {
    fields = (
      <>
        <NameField label="Nom" value={item.id} readOnly={readOnly}
          onCommit={(value) => props.onApply(item.id, { id: value })} />
        <Field label="Libellé">
          <input value={item.label === item.id ? '' : item.label}
            readOnly={readOnly}
            placeholder={item.id}
            onChange={(event) => apply({ label: event.target.value })} />
        </Field>
      </>
    );
  } else if (item.kind === 'relation') {
    fields = view.genre === 'class'
      ? (
        <>
          <Field label="Type">
            <select value={item.type_class ?? 'association'}
              disabled={readOnly}
              onChange={(event) => apply({ type: event.target.value })}>
              {CLASS_RELATION_TYPES.map((type) =>
                <option key={type} value={type}>{type}</option>)}
            </select>
          </Field>
          <Field label={`Cardinalité (${ item.from })`}>
            <input value={item.cardinality_class?.from ?? ''}
              readOnly={readOnly} placeholder="1, 0..*, …"
              onChange={(event) => apply({ cardinality: {
                from: event.target.value === ''
                  ? null : event.target.value
              } })} />
          </Field>
          <Field label={`Cardinalité (${ item.to })`}>
            <input value={item.cardinality_class?.to ?? ''}
              readOnly={readOnly} placeholder="1, 0..*, …"
              onChange={(event) => apply({ cardinality: {
                to: event.target.value === ''
                  ? null : event.target.value
              } })} />
          </Field>
          <Field label="Libellé">
            <input value={item.label} readOnly={readOnly}
              onChange={(event) =>
                apply({ label: event.target.value })} />
          </Field>
        </>
      )
      : (
        <>
          <Field label={`Cardinalité (${ item.from })`}>
            <select value={item.cardinality_er?.from ?? 'exactly-one'}
              disabled={readOnly}
              onChange={(event) => apply({ cardinality: {
                from: event.target.value
              } })}>
              {ER_CARDINALITY_CHOICES.map((choice) => (
                <option key={choice.value} value={choice.value}>
                  {choice.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label={`Cardinalité (${ item.to })`}>
            <select value={item.cardinality_er?.to ?? 'zero-or-more'}
              disabled={readOnly}
              onChange={(event) => apply({ cardinality: {
                to: event.target.value
              } })}>
              {ER_CARDINALITY_CHOICES.map((choice) => (
                <option key={choice.value} value={choice.value}>
                  {choice.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Relation identifiante (trait plein)">
            <input type="checkbox" checked={item.identifying !== false}
              disabled={readOnly}
              onChange={(event) =>
                apply({ identifying: event.target.checked })} />
          </Field>
          <Field label="Libellé">
            <input value={item.label} readOnly={readOnly}
              onChange={(event) =>
                apply({ label: event.target.value })} />
          </Field>
        </>
      );
  } else if (item.kind === 'attribute' && 'keys' in item) {
    // attribut d'entité (genre er) : Member n'a pas de champ keys
    const keys = item.keys;
    const toggleKey = (key: 'PK' | 'FK' | 'UK', on: boolean) =>
      apply({ keys: on
        ? [ ...keys, key ]
        : keys.filter((existing) => existing !== key) });
    fields = (
      <>
        <Field label="Type">
          <input value={item.type} readOnly={readOnly}
            onChange={(event) => apply({ type: event.target.value })} />
        </Field>
        <NameField label="Nom" value={item.name} readOnly={readOnly}
          onCommit={(value) => props.onApply(item.id, { name: value })} />
        <div className="uc-field">
          <span>Clés</span>
          <span className="uc-keys">
            {([ 'PK', 'FK', 'UK' ] as const).map((key) => (
              <label key={key}>
                <input type="checkbox" checked={keys.includes(key)}
                  disabled={readOnly}
                  onChange={(event) =>
                    toggleKey(key, event.target.checked)} />
                {key}
              </label>
            ))}
          </span>
        </div>
        <Field label="Commentaire">
          <input value={item.comment ?? ''} readOnly={readOnly}
            onChange={(event) => apply({
              comment: event.target.value === ''
                ? null : event.target.value
            })} />
        </Field>
      </>
    );
  } else if (item.kind === 'attribute' || item.kind === 'method') {
    fields = (
      <>
        <Field label="Visibilité">
          <select value={item.visibility ?? ''} disabled={readOnly}
            onChange={(event) => apply({
              visibility: event.target.value === ''
                ? null : event.target.value
            })}>
            <option value="">(aucune)</option>
            <option value="+">+ public</option>
            <option value="-">− privé</option>
            <option value="#"># protégé</option>
            <option value="~">~ paquet</option>
          </select>
        </Field>
        <NameField label="Nom" value={item.name} readOnly={readOnly}
          onCommit={(value) => props.onApply(item.id, { name: value })} />
        <Field label={item.kind === 'method'
          ? 'Type de retour' : 'Type'}>
          <input value={item.type ?? ''} readOnly={readOnly}
            onChange={(event) => apply({ type: event.target.value })} />
        </Field>
        {item.kind === 'method' && (
          <Field label="Paramètres">
            <input value={item.parameters ?? ''} readOnly={readOnly}
              onChange={(event) =>
                apply({ parameters: event.target.value })} />
          </Field>
        )}
        <Field label="Classificateur">
          <select value={item.classifier ?? ''} disabled={readOnly}
            onChange={(event) => apply({
              classifier: event.target.value === ''
                ? null : event.target.value
            })}>
            <option value="">(aucun)</option>
            <option value="static">static (souligné)</option>
            <option value="abstract">abstract (italique)</option>
          </select>
        </Field>
      </>
    );
  } else if (item.kind === 'note') {
    fields = (
      <Field label="Texte">
        <input value={item.text} readOnly={readOnly}
          onChange={(event) => apply({ text: event.target.value })} />
      </Field>
    );
  }

  return (
    <div className="urban-class-props" role="dialog"
      aria-label={`Propriétés — ${ KIND_LABELS[item.kind] ?? item.kind }`}
      style={{ left: view.x, top: view.y }}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <header>
        <span>
          {KIND_LABELS[item.kind] ?? item.kind}{' '}
          <code>{item.id}</code>
        </span>
        <button type="button" className="uc-close" aria-label="Fermer"
          onClick={props.onClose}>✕</button>
      </header>
      {fields}
      <DescriptionSection
        item={item}
        delegate={props.textEditor}
        readOnly={readOnly}
        onChange={props.onDescription}
      />
      {readOnly && <div className="uc-hint">Lecture seule.</div>}
    </div>
  );
}

/** Outil de la boîte à outils intégrée (contrat :
 * comportements.boite_a_outils). */
type ToolboxTool = 'box' | 'note' | 'relation';

/** La boîte à outils à dessiner (null : masquée — toolbox="none",
 * readonly ou pas de diagramme). */
interface ToolboxView {
  genre: Genre;
  armed: ToolboxTool | null;
}

interface ViewState {
  kind: 'waiting' | 'diagram' | 'source';
  svg: string;
  svgWidth: number;
  svgHeight: number;
  zoom: number;
  sourceText: string;
  sourceError: SourceError | null;
  readOnly: boolean;
  inline: InlineEditView | null;
  connect: ConnectView | null;
  tools: ToolsPanelView | null;
  toolbox: ToolboxView | null;
  /** Rectangle du lasso en cours, en pixels écran (zoom appliqué). */
  lasso: {
    left: number; top: number; width: number; height: number;
  } | null;
  /** La fenêtre de propriétés intégrée (null : fermée ou masquée
   * par preventDefault sur urban-class-select). */
  props: PropsWindowView | null;
  textEditor: TextEditorDelegate | null;
  canUndo: boolean;
  canRedo: boolean;
  /** true : les flèches déplacent la sélection (sinon elles font
   * défiler). */
  hasSelection: boolean;
}

interface ViewProps {
  state: ViewState;
  onSourceInput: (text: string) => void;
  onZoom: (action: 'in' | 'out' | '100' | 'fit-width' | 'fit-all') => void;
  onPick: (
    id: string | null,
    additive: boolean,
    at: { clientX: number; clientY: number } | null
  ) => void;
  onEscape: () => void;
  onEdit: (id: string | null) => void;
  onInlineCommit: (value: string, via: 'enter' | 'blur', seq: number) => void;
  onInlineCancel: () => void;
  onAddMember: (boxId: string) => void;
  onMoveMember: (step: -1 | 1) => void;
  onCanvasDown: (event: React.PointerEvent) => void;
  onCanvasMove: (event: React.PointerEvent) => void;
  onCanvasUp: (event: React.PointerEvent) => void;
  onCanvasCancel: () => void;
  onNudge: (dx: number, dy: number, big: boolean) => void;
  onToolsToggle: (id: string) => void;
  onTool: (name: string, id: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onToolboxAction: (tool: ToolboxTool) => void;
  onPlace: (event: React.MouseEvent) => void;
  onDeleteSelection: () => void;
  onAutoLayout: () => void;
  onApply: (id: string, patch: Record<string, unknown>) => void;
  onDescription: (id: string, value: string) => void;
  onCloseProps: () => void;
}

function View({
  state, onSourceInput, onZoom, onPick, onEscape, onEdit,
  onInlineCommit, onInlineCancel, onAddMember, onMoveMember, onCanvasDown, onCanvasMove,
  onCanvasUp, onCanvasCancel, onNudge, onToolsToggle, onTool, onUndo,
  onRedo, onToolboxAction, onPlace, onDeleteSelection, onAutoLayout,
  onApply, onDescription, onCloseProps
}: ViewProps): React.JSX.Element {
  if (state.kind === 'waiting') {
    return (
      <div className="urban-class-root">
        <div className="urban-class-waiting">
          <strong>&lt;urban-class&gt;</strong>
          <span>
            Éditeur de diagrammes de classes et entité-relation —
            chargez un diagramme avec
            <code> setSource(&#123; mermaid &#125;)</code>.
          </span>
        </div>
      </div>
    );
  }
  if (state.kind === 'source') {
    return (
      <div className="urban-class-root">
        {state.sourceError !== null && (
          <div className="urban-class-error">
            {state.sourceError.code}
            {state.sourceError.line !== undefined
              && ` (ligne ${ state.sourceError.line })`}
            {' : '}
            {state.sourceError.message}
          </div>
        )}
        <textarea
          className="urban-class-source"
          value={state.sourceText}
          readOnly={state.readOnly}
          spellCheck={false}
          onChange={(event) => onSourceInput(event.target.value)}
        />
      </div>
    );
  }
  const tools = state.tools;
  const toolbox = state.toolbox;
  const armed = toolbox?.armed ?? null;
  return (
    <div className="urban-class-root">
      <div className="urban-class-bar">
        {toolbox !== null && (
          <div className="urban-class-toolbox" aria-label="Boîte à outils">
            <button type="button"
              aria-pressed={armed === 'box'}
              title={`Poser une ${ toolbox.genre === 'class'
                ? 'classe' : 'entité' } au prochain clic (Échap : annuler)`}
              onClick={() => onToolboxAction('box')}>
              {toolbox.genre === 'class' ? 'Classe' : 'Entité'}
            </button>
            {toolbox.genre === 'class' && (
              <button type="button"
                aria-pressed={armed === 'note'}
                title="Poser une note au prochain clic (Échap : annuler)"
                onClick={() => onToolboxAction('note')}>
                Note
              </button>
            )}
            <button type="button"
              aria-pressed={armed === 'relation'}
              title={'Tracer une relation : appuyez sur une boîte et'
                + ' glissez vers une autre (Échap : annuler)'}
              onClick={() => onToolboxAction('relation')}>
              Relation
            </button>
          </div>
        )}
        <button type="button"
          title={state.hasSelection
            ? 'Réorganiser la sélection (les autres boîtes ne'
              + ' bougent pas)'
            : 'Réorganiser tout le diagramme'}
          disabled={state.readOnly}
          onClick={onAutoLayout}>Réorganiser</button>
        <button type="button" title="Annuler (Ctrl+Z)"
          disabled={!state.canUndo || state.readOnly}
          onClick={onUndo}>↶</button>
        <button type="button" title="Rétablir (Ctrl+Maj+Z)"
          disabled={!state.canRedo || state.readOnly}
          onClick={onRedo}>↷</button>
        <button type="button" title="Zoom arrière"
          onClick={() => onZoom('out')}>−</button>
        <span className="urban-class-zoom-level">
          {Math.round(state.zoom * 100)}%
        </span>
        <button type="button" title="Zoom avant"
          onClick={() => onZoom('in')}>+</button>
        <button type="button" title="Taille réelle"
          onClick={() => onZoom('100')}>100%</button>
        <button type="button" title="Ajuster à la largeur"
          onClick={() => onZoom('fit-width')}>Largeur</button>
        <button type="button" title="Tout voir"
          onClick={() => onZoom('fit-all')}>Tout</button>
      </div>
      {state.sourceError !== null && (
        <div className="urban-class-error">
          {state.sourceError.code}
          {state.sourceError.line !== undefined
            && ` (ligne ${ state.sourceError.line })`}
          {' : '}
          {state.sourceError.message}
        </div>
      )}
      <div
        className={'urban-class-scroll'
          + (state.connect !== null ? ' urban-class-connecting' : '')
          + (state.connect?.over === true
            ? ' urban-class-connect-target' : '')}
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            onEscape();
            return;
          }
          if ((event.key === 'Delete' || event.key === 'Backspace')
            && !state.readOnly) {
            event.preventDefault();
            onDeleteSelection();
            return;
          }
          if (event.altKey && !state.readOnly
            && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
            // Alt + ↑ / ↓ : monte ou descend le membre sélectionné
            event.preventDefault();
            onMoveMember(event.key === 'ArrowUp' ? -1 : 1);
            return;
          }
          const step = ARROW_STEPS[event.key];
          if (step !== undefined && !state.readOnly
            && state.hasSelection) {
            event.preventDefault();
            onNudge(step[0], step[1], event.shiftKey);
            return;
          }
          if ((event.ctrlKey || event.metaKey) && !state.readOnly) {
            const key = event.key.toLowerCase();
            if (key === 'z') {
              event.preventDefault();
              if (event.shiftKey) {
                onRedo();
              } else {
                onUndo();
              }
            } else if (key === 'y') {
              event.preventDefault();
              onRedo();
            }
          }
        }}
        onPointerDown={onCanvasDown}
        onPointerMove={onCanvasMove}
        onPointerUp={onCanvasUp}
        onPointerCancel={onCanvasCancel}
        onClick={(event) => {
          const toggle = (event.target as Element)
            .closest?.('[data-tools-for]');
          if (toggle !== null && toggle !== undefined) {
            onToolsToggle(toggle.getAttribute('data-tools-for') ?? '');
            return;
          }
          const add = (event.target as Element)
            .closest?.('[data-add-member-for]');
          if (add !== null && add !== undefined) {
            onAddMember(add.getAttribute('data-add-member-for') ?? '');
            return;
          }
          if (armed === 'box' || armed === 'note') {
            onPlace(event);
            return;
          }
          if (((event.target as Element)
            .closest?.('.urban-class-props') ?? null) !== null) {
            return; // clic dans la fenêtre de propriétés
          }
          const hit = (event.target as Element)
            .closest?.('[data-item-id]');
          onPick(hit?.getAttribute('data-item-id') ?? null,
            event.ctrlKey || event.metaKey || event.shiftKey,
            { clientX: event.clientX, clientY: event.clientY });
        }}
        onDoubleClick={(event) => {
          const hit = (event.target as Element)
            .closest?.('[data-item-id]');
          onEdit(hit?.getAttribute('data-item-id') ?? null);
        }}
      >
        {armed !== null && (
          <div className="urban-class-insert-hint">
            {armed === 'relation'
              ? 'Appuyez sur une boîte et glissez vers une autre'
                + ' — Échap : annuler'
              : `Cliquez dans le dessin pour poser ${
                armed === 'note'
                  ? 'la note'
                  : toolbox!.genre === 'class'
                    ? 'la classe'
                    : 'l’entité' } — Échap : annuler`}
          </div>
        )}
        {/* le repère des coordonnées contenu : le dessin et ses
            surimpressions, centrés dans la zone (margin auto) */}
        <div
          className="urban-class-content"
          style={{
            width: state.svgWidth * state.zoom,
            height: state.svgHeight * state.zoom
          }}
        >
        {state.inline !== null && (
          <input
            key={`${ state.inline.id }:${ state.inline.target }:${
              state.inline.seq }`}
            className={'urban-class-inline'
              + (state.inline.invalid !== null
                ? ' urban-class-inline-invalid' : '')}
            defaultValue={state.inline.value}
            aria-label="Édition sur place"
            aria-invalid={state.inline.invalid !== null}
            title={state.inline.invalid ?? undefined}
            style={{
              left: state.inline.x,
              top: state.inline.y,
              width: state.inline.width,
              height: state.inline.height,
              fontSize: state.inline.fontSize,
              fontWeight: state.inline.bold ? 700 : 400,
              fontFamily: state.inline.mono ? 'var(--uc-mono)' : undefined
            }}
            ref={(node) => {
              if (node !== null && node.getRootNode() instanceof ShadowRoot
                && (node.getRootNode() as ShadowRoot).activeElement
                  !== node) {
                node.focus();
                node.select();
              }
            }}
            onClick={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === 'Enter') {
                onInlineCommit(event.currentTarget.value, 'enter',
                  state.inline!.seq);
              } else if (event.key === 'Escape') {
                onInlineCancel();
              }
            }}
            onBlur={(event) => onInlineCommit(event.target.value, 'blur',
              state.inline!.seq)}
          />
        )}
        {state.lasso !== null && (
          <div className="urban-class-lasso" style={state.lasso} />
        )}
        {state.props !== null && (
          <PropsWindow
            view={state.props}
            readOnly={state.readOnly}
            textEditor={state.textEditor}
            onApply={onApply}
            onDescription={onDescription}
            onClose={onCloseProps}
          />
        )}
        {tools !== null && (
          <div
            className="urban-class-tools"
            style={{ left: tools.x, top: tools.y }}
            onClick={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
            onPointerDown={(event) => event.stopPropagation()}
          >
            {tools.tools.map((tool) => (
              <button
                key={tool.name}
                type="button"
                title={tool.label}
                aria-label={tool.label}
                onClick={() => onTool(tool.name, tools.id)}
                // l'icône SVG vient de l'hôte (propriété itemTools)
                dangerouslySetInnerHTML={{ __html: tool.svg }}
              />
            ))}
          </div>
        )}
        {state.connect !== null && (
          <svg
            className="urban-class-connect-overlay"
            width={state.svgWidth * state.zoom}
            height={state.svgHeight * state.zoom}
          >
            <defs>
              <marker id="uc-connect-arrow" viewBox="0 0 10 10"
                refX="9" refY="5" markerWidth="7" markerHeight="7"
                orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z"
                  fill="var(--uc-accent)" />
              </marker>
            </defs>
            <line
              x1={state.connect.x1} y1={state.connect.y1}
              x2={state.connect.x2} y2={state.connect.y2}
              stroke="var(--uc-accent)" strokeWidth={1.5}
              strokeDasharray="5 3"
              markerEnd="url(#uc-connect-arrow)" />
          </svg>
        )}
        <div
          className="urban-class-diagram"
          // le SVG est produit par le composant lui-même (render/svg.ts)
          dangerouslySetInnerHTML={{
            __html: `<svg xmlns="http://www.w3.org/2000/svg"`
              + ` viewBox="0 0 ${ state.svgWidth } ${ state.svgHeight }"`
              + ` width="${ state.svgWidth * state.zoom }"`
              + ` height="${ state.svgHeight * state.zoom }">${
                state.svg }</svg>`
          }}
        />
        </div>
      </div>
    </div>
  );
}

const measure = createMeasurer();

/**
 * `<urban-class>` — éditeur de diagrammes de classes
 * (`classDiagram`) et entité-relation (`erDiagram`) stockés en
 * Mermaid pur plus une annexe `.extend.yaml`.
 *
 * La surface publique est figée par `docs/contrat.yaml`. En place
 * (epic « Socle ») : `setSource` / `getSource` / `getModel`
 * (réécriture sans perte), le dessin SVG maison des deux genres
 * (placement automatique déterministe, positions de l'annexe,
 * `getDiagramSvg`, `data-item-id` sur chaque élément), le zoom, la
 * vue source (`view="diagram|source"`), `update(id, patch)`,
 * `updateDiagram`, `moveTo`, `autoLayout`, l'annulation.
 */
export class UrbanClassElement extends HTMLElement {
  static readonly observedAttributes = [
    'view', 'readonly', 'toolbox', 'structure', 'grid', 'undo-depth',
    'zoom'
  ];

  #container: HTMLDivElement;
  #root: Root | null = null;
  #doc: UrbanClassDocument | null = null;
  /** Texte courant, y compris invalide (jamais perdu). */
  #text = '';
  #hasSource = false;
  #sourceError: SourceError | null = null;
  #applyTimer: ReturnType<typeof setTimeout> | null = null;
  #lastApplyAt = 0;
  #view: 'diagram' | 'source' = 'diagram';
  #zoom = 1;
  #zoomMode: ZoomMode = 'fit-all';
  #layout: Layout | null = null;
  #selection: string[] = [];
  /** Édition sur place en cours : libellé ou nom d'une boîte, texte
   * d'une note, ligne d'un membre ou ligne à ajouter. */
  #inline: InlineState | null = null;
  #inlineSeq = 0;
  /** > 0 pendant l'exécution d'une demande par son apply() : la
   * modification s'applique, même en structure=host. */
  #applyingRequest = 0;
  /** true pendant la répétition d'une demande sur une copie du
   * document (structure=host) : l'état de l'élément ne bouge pas. */
  #rehearsing = false;
  /** Rechargement en structure=host : la place des boîtes et notes
   * déjà dessinées, gardée pour celles que l'annexe ne place pas. */
  #carried: Map<string, Position> | null = null;
  /** Tracé de relation en cours (poignée ou Alt+appui), en
   * coordonnées diagramme (indépendantes du zoom). */
  #connect: {
    from: string;
    pointerId: number;
    start: Position;
    at: Position;
    moved: boolean;
    /** La boîte sous le pointeur (cible possible), sinon null. */
    over: string | null;
    /** true : tracé démarré par l'outil « Relation » armé. */
    armed?: boolean;
  } | null = null;
  /** Déplacement en cours (appui sur une boîte puis glissement), en
   * coordonnées diagramme ; rien n'est écrit avant le relâchement.
   * `at - start` est le chemin du pointeur à l'écran divisé par le
   * zoom : le dessin peut se recentrer ou glisser pendant le geste
   * (il grandit), la boîte suit quand même le pointeur. */
  #drag: {
    pointerId: number;
    ids: string[];
    start: Position;
    at: Position;
    startClientX: number;
    startClientY: number;
    moved: boolean;
    origin: Map<string, Position>;
  } | null = null;
  /** Lasso (contrat : comportements.repris_d_urban_sequence) :
   * appui dans le vide, puis rectangle en coordonnées diagramme une
   * fois le seuil de glissement franchi. */
  #lasso: {
    pointerId: number;
    startClientX: number;
    startClientY: number;
    additive: boolean;
    rect: { x1: number; y1: number; x2: number; y2: number } | null;
  } | null = null;
  /** Le clic qui suit un tracé ou un glissement ne doit pas toucher
   * la sélection. */
  #suppressClick = false;
  /** Outils d'objet injectés par l'hôte (proprietes.itemTools). */
  #itemTools: ItemTool[] = [];
  /** Panneau d'outils ouvert : id de la boîte, ou null (fermé). */
  #tools: { id: string } | null = null;
  /** Outil de la boîte à outils intégrée armé (le prochain geste sur
   * le dessin l'applique), ou null. */
  #armed: ToolboxTool | null = null;
  /** Délégués facultatifs de l'hôte (contrat : delegues) —
   * textEditor, schemaResolver, search ; lus au moment de servir. */
  #delegates: UrbanClassDelegates = {};
  /** Fenêtre de propriétés intégrée ouverte : id et coordonnées
   * contenu (zoom appliqué), null : fermée. */
  #propsWindow: { id: string; x: number; y: number } | null = null;
  /** Contenu résolu, par id de boîte (jamais écrit sur le disque). */
  #resolved = new Map<string, ResolvedContent>();
  /** Jeton de génération : les réponses d'un chargement périmé sont
   * ignorées. */
  #resolveGeneration = 0;
  /** Dernier état (boîtes marquées + références) déjà résolu. */
  #referenceSignature = '';
  /** true tant qu'une résolution (avec résolveur) attend des
   * réponses : les boîtes sans position sont placées provisoirement
   * (tailles encore fausses), puis replacées une fois, à l'arrivée de
   * tout le contenu (tickets dbd2a7cc, fdad3b99). */
  #referencesPending = false;
  /** Exports en attente de la fin de la résolution (ticket
   * 3e20ee3d) : libérés dès que plus rien n'est attendu. */
  #resolveWaiters: Array<() => void> = [];
  /** autoLayout() appelé pendant l'attente : appliqué à l'arrivée du
   * contenu, en une seule action (ids null : tout le diagramme). */
  #deferredLayout: { ids: string[] | null } | null = null;
  #undoStack: ClassSource[] = [];
  #redoStack: ClassSource[] = [];
  #snapshot: ClassSource | null = null;
  #emittedOrphans = new Set<string>();
  #resizeObserver: ResizeObserver | null = null;

  constructor() {
    super();
    const shadow = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = STYLE;
    shadow.appendChild(style);
    this.#container = document.createElement('div');
    this.#container.style.height = '100%';
    shadow.appendChild(this.#container);
  }

  connectedCallback(): void {
    if (this.#root === null) {
      this.#root = createRoot(this.#container);
    }
    if (this.#resizeObserver === null
      && typeof ResizeObserver !== 'undefined') {
      this.#resizeObserver = new ResizeObserver(() => {
        if (this.#zoomMode !== 'fixed') {
          this.#applyFit();
        }
      });
      this.#resizeObserver.observe(this);
    }
    this.#render();
  }

  disconnectedCallback(): void {
    this.#resizeObserver?.disconnect();
    this.#resizeObserver = null;
  }

  attributeChangedCallback(
    name: string, oldValue: string | null, newValue: string | null
  ): void {
    if (oldValue === newValue) {
      return;
    }
    if (name === 'view') {
      this.#view = newValue === 'source' ? 'source' : 'diagram';
    } else if (name === 'zoom' && newValue !== null) {
      this.zoom = newValue === 'fit-width' || newValue === 'fit-all'
        ? newValue
        : Number(newValue);
      return;
    }
    this.#render();
  }

  // -------------------------------------------------------------------
  // Propriétés du contrat
  // -------------------------------------------------------------------

  get view(): 'diagram' | 'source' {
    return this.#view;
  }

  set view(value: 'diagram' | 'source') {
    this.#view = value === 'source' ? 'source' : 'diagram';
    this.#render();
  }

  get readonly(): boolean {
    return this.hasAttribute('readonly');
  }

  set readonly(value: boolean) {
    this.toggleAttribute('readonly', value);
  }

  get toolbox(): 'default' | 'none' {
    return this.getAttribute('toolbox') === 'none' ? 'none' : 'default';
  }

  set toolbox(value: 'default' | 'none') {
    this.setAttribute('toolbox', value);
  }

  get structure(): 'component' | 'host' {
    return this.getAttribute('structure') === 'host'
      ? 'host'
      : 'component';
  }

  set structure(value: 'component' | 'host') {
    this.setAttribute('structure', value);
  }

  get grid(): number {
    const raw = Number(this.getAttribute('grid'));
    return Number.isFinite(raw) && this.hasAttribute('grid')
      ? Math.max(0, raw)
      : DEFAULT_GRID;
  }

  set grid(value: number) {
    this.setAttribute('grid', String(value));
  }

  get undoDepth(): number {
    const raw = Number(this.getAttribute('undo-depth'));
    return Number.isFinite(raw) && this.hasAttribute('undo-depth')
      ? Math.max(0, Math.floor(raw))
      : DEFAULT_UNDO_DEPTH;
  }

  set undoDepth(value: number) {
    this.setAttribute('undo-depth', String(value));
  }

  /** Délégués facultatifs (contrat : proprietes.delegates) :
   * `{ textEditor?, schemaResolver?, search? }`, comme urban-sequence.
   * Chaque délégué est lu au moment de servir ; changer de
   * schemaResolver relance la résolution des boîtes marquées. */
  get delegates(): UrbanClassDelegates {
    return this.#delegates;
  }

  set delegates(value: UrbanClassDelegates | null) {
    const resolver = this.schemaResolver;
    this.#delegates = value !== null && typeof value === 'object'
      ? value : {};
    this.#render();
    if (this.schemaResolver !== resolver) {
      this.#syncReferences({ force: true });
    }
  }

  /** Délégué facultatif (contrat : delegues.schemaResolver), posé une
   * fois par l'hôte : résout la `reference` d'annexe d'une boîte
   * marquée `contenu: reference` en objet JSON Schema. Raccourci de
   * delegates.schemaResolver. */
  get schemaResolver(): SchemaResolverDelegate | null {
    const resolver = this.#delegates.schemaResolver;
    return typeof resolver === 'function' ? resolver : null;
  }

  set schemaResolver(value: SchemaResolverDelegate | null) {
    this.#delegates = {
      ...this.#delegates,
      schemaResolver: typeof value === 'function' ? value : undefined
    };
    this.#syncReferences({ force: true });
  }

  /** Délégué facultatif (contrat : delegues.textEditor), posé par
   * l'hôte pour éditer la description Markdown dans la fenêtre de
   * propriétés ; absent, une zone de texte simple le remplace.
   * Raccourci de delegates.textEditor. */
  get textEditor(): TextEditorDelegate | null {
    const editor = this.#delegates.textEditor;
    return typeof editor === 'function' ? editor : null;
  }

  set textEditor(value: TextEditorDelegate | null) {
    this.#delegates = {
      ...this.#delegates,
      textEditor: typeof value === 'function' ? value : undefined
    };
    this.#render();
  }

  /** Outils d'objet injectés par l'hôte (contrat :
   * proprietes.itemTools) : un chevron au coin haut-droit d'une boîte
   * survolée ou sélectionnée les déplie — un clic émet
   * urban-class-tool, l'action appartient à l'hôte. */
  get itemTools(): ItemTool[] {
    return [ ...this.#itemTools ];
  }

  set itemTools(value: ItemTool[]) {
    this.#itemTools = Array.isArray(value)
      ? value
        .filter((tool) => typeof tool?.name === 'string'
          && typeof tool.label === 'string'
          && typeof tool.svg === 'string')
        .map((tool) => ({
          name: tool.name, label: tool.label, svg: tool.svg
        }))
      : [];
    if (this.#itemTools.length === 0) {
      this.#tools = null;
    }
    this.#render();
  }

  get canUndo(): boolean {
    return this.#undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.#redoStack.length > 0;
  }

  get zoom(): number | 'fit-width' | 'fit-all' {
    return this.#zoomMode === 'fixed'
      ? this.#zoom
      : this.#zoomMode;
  }

  set zoom(value: number | 'fit-width' | 'fit-all') {
    if (value === 'fit-width' || value === 'fit-all') {
      this.#zoomMode = value;
      this.#applyFit();
      return;
    }
    const level = Number(value);
    if (!Number.isFinite(level)) {
      return;
    }
    this.#zoomMode = 'fixed';
    this.#setZoomLevel(level);
  }

  // -------------------------------------------------------------------
  // Chargement et sources
  // -------------------------------------------------------------------

  /** Charge le diagramme et son annexe ; vide l'historique. */
  setSource(source: {
    mermaid: string;
    extend?: ClassExtend | string | null;
  }): void {
    // structure=host : l'hôte recharge le texte après chaque demande —
    // les boîtes encore là gardent leur place, la sélection ce qui
    // existe encore
    const host = this.structure === 'host';
    const carried = host ? this.#drawnPositions() : null;
    const selection = host ? [ ...this.#selection ] : [];
    this.#undoStack = [];
    this.#redoStack = [];
    this.#emittedOrphans = new Set();
    this.#selection = [];
    this.#inline = null;
    this.#connect = null;
    this.#drag = null;
    this.#tools = null;
    this.#armed = null;
    this.#hasSource = true;
    this.#text = source.mermaid;

    let extend: ClassExtend | null = null;
    try {
      extend = normalizeExtend(source.extend ?? null);
    } catch (error) {
      this.#emitError({
        code: 'PARSE_ERROR',
        message: `annexe illisible : ${ String(error) }`
      });
    }
    this.#carried = carried;
    try {
      this.#load(source.mermaid, extend, { emitChange: false });
      this.#snapshot = this.#doc?.getSource() ?? null;
      this.#emitHistory();
      // forcé : recharger le même texte re-résout (bouton
      // « Recharger » de l'hôte = re-setSource)
      this.#syncReferences({ force: true });
    } finally {
      this.#carried = null;
    }
    if (selection.length > 0 && this.#doc !== null) {
      const known = new Set(this.#itemsNow().map((item) => item.id));
      this.#selection = selection.filter((id) => known.has(id));
      this.#render();
    }
  }

  /** La place dessinée de chaque boîte et note (annexe ou mémoire —
   * pas une place provisoire, calculée sans le contenu). */
  #drawnPositions(): Map<string, Position> {
    const positions = new Map<string, Position>();
    const doc = this.#doc;
    if (doc === null) {
      return positions;
    }
    for (const id of this.#layoutTargets()) {
      const position = doc.placedPositionOf(id);
      if (position !== null) {
        positions.set(id, position);
      }
    }
    return positions;
  }

  /** → { mermaid, extend } — réécriture sans perte. */
  getSource(): ClassSource {
    if (this.#doc !== null) {
      return this.#doc.getSource();
    }
    return {
      mermaid: this.#text,
      extend: normalizeExtend(null)
    };
  }

  getModel(): ClassModel {
    const model = this.#modelNow();
    if (model === null) {
      throw new UrbanClassError(
        'UNSUPPORTED_DIAGRAM', 'aucun diagramme chargé');
    }
    return model;
  }

  /** Parse `text` et remplace le document ; rend true si chargé. */
  #load(
    text: string,
    extend: ClassExtend | null,
    options: { emitChange: boolean }
  ): boolean {
    const parsed = parseDiagram(text);
    if (!parsed.ok) {
      this.#sourceError = parsed.error;
      this.#doc = null;
      this.#layout = null;
      this.#emitError(parsed.error as ErrorDetail);
      this.#render();
      return false;
    }
    this.#sourceError = null;
    this.#doc = new UrbanClassDocument(parsed, extend);
    // un autoLayout() en attente visait le document remplacé
    this.#deferredLayout = null;
    if (this.#carried !== null) {
      // rechargement en structure=host : une boîte déjà dessinée que
      // l'annexe ne place pas reste où elle était (en mémoire)
      for (const id of this.#layoutTargets()) {
        const position = this.#carried.get(id);
        if (position !== undefined && this.#doc.extendOf(id).position
          === undefined) {
          this.#doc.rememberPosition(id, position);
        }
      }
    }
    for (const warning of parsed.warnings) {
      this.#emitError({
        code: 'DUPLICATE_ID',
        message: warning.message,
        id: warning.id,
        line: warning.line
      });
    }
    for (const orphan of this.#doc.orphanIds()) {
      if (!this.#emittedOrphans.has(orphan)) {
        this.#emittedOrphans.add(orphan);
        this.#emitError({
          code: 'ORPHAN_ITEM',
          message: `entrée d'annexe sans élément : ${ orphan }`,
          id: orphan
        });
      }
    }
    this.#text = text;
    if (options.emitChange) {
      this.#emitChange();
    }
    this.#render();
    return true;
  }

  // -------------------------------------------------------------------
  // Boîtes par référence (contrat : comportements.contenu_reference)
  // -------------------------------------------------------------------

  /** Vrai si la boîte tire son contenu de sa référence d'annexe. */
  #isReferenced(boxId: string): boolean {
    return this.#doc?.extendOf(boxId).contenu === 'reference';
  }

  /** L'état des boîtes marquées (ids + références) : quand il change,
   * tout se résout à nouveau. */
  #markedSignature(): string {
    if (this.#doc === null) {
      return '';
    }
    const marked: string[] = [];
    for (const box of this.#doc.getModel().boxes) {
      if (box.extend.contenu === 'reference') {
        marked.push(`${ box.id }\u0000${
          JSON.stringify(box.extend.reference ?? null) }`);
      }
    }
    return marked.sort().join('\n');
  }

  /** Relance la résolution si les boîtes marquées ont changé (appelé
   * après chaque chargement ou modification). */
  #syncReferences(options: { force?: boolean } = {}): void {
    const signature = this.#markedSignature();
    if (options.force !== true
      && signature === this.#referenceSignature) {
      return;
    }
    this.#referenceSignature = signature;
    this.#resolveReferences();
  }

  /** Résout toutes les boîtes marquées, sans bloquer : le dessin se
   * complète à l'arrivée des réponses ; les réponses d'un chargement
   * périmé sont ignorées (jeton de génération). */
  #resolveReferences(): void {
    const generation = ++this.#resolveGeneration;
    const hadContent = this.#resolved.size > 0;
    const wasPending = this.#referencesPending;
    this.#resolved = new Map();
    this.#referencesPending = false;
    const doc = this.#doc;
    if (doc === null) {
      this.#releaseWaiters();
      return;
    }
    doc.forgetProvisionalPositions();
    const model = doc.getModel();
    const marked = model.boxes
      .filter((box) => box.extend.contenu === 'reference');
    if (marked.length === 0) {
      if (this.#deferredLayout !== null) {
        this.#settleReferences();
      } else if (hadContent || wasPending) {
        this.#render();
      }
      this.#releaseWaiters();
      return;
    }
    const resolver = this.schemaResolver;
    if (resolver !== null) {
      // les places déjà calculées l'ont été sans le contenu (boîtes en
      // en-tête seul) : tant qu'elles ne sont pas écrites, elles sont
      // oubliées, et les boîtes sans position attendent le contenu
      // pour être placées d'après leur taille réelle
      this.#referencesPending = true;
      // sauf celles gardées d'un rechargement en structure=host :
      // calculées avec le contenu, elles sont justes
      doc.forgetMemoryPositions(
        new Set(this.#carried === null ? [] : this.#carried.keys()));
    }
    this.#render();
    const failed: string[] = [];
    if (resolver === null) {
      for (const box of marked) {
        failed.push(box.id);
        this.#emitError({
          code: 'REFERENCE_UNRESOLVED',
          message: 'aucun résolveur (schemaResolver) :'
            + ' contenu non résolu',
          id: box.id
        });
      }
      if (this.#deferredLayout !== null) {
        this.#settleReferences();
      }
      this.#emitResolved(failed);
      this.#releaseWaiters();
      return;
    }
    let waiting = marked.length;
    for (const box of marked) {
      const reference = box.extend.reference;
      Promise.resolve()
        .then(() => {
          if (reference === undefined) {
            throw new Error("l'entrée d'annexe n'a pas de reference");
          }
          return resolver(reference);
        })
        .then((schema) => {
          if (generation !== this.#resolveGeneration) {
            return;
          }
          this.#resolved.set(box.id,
            contentFromSchema(model.genre, box.id, schema));
        })
        .catch((error: unknown) => {
          if (generation !== this.#resolveGeneration) {
            return;
          }
          failed.push(box.id);
          this.#emitError({
            code: 'REFERENCE_UNRESOLVED',
            message: `référence non résolue : ${ String(error) }`,
            id: box.id
          });
        })
        .then(() => {
          if (generation !== this.#resolveGeneration) {
            return;
          }
          waiting--;
          if (waiting > 0) {
            this.#render();
            return;
          }
          this.#settleReferences();
          this.#emitResolved(failed);
        });
    }
  }

  /** Tout le contenu est arrivé (ou en échec) : les places
   * provisoires sont oubliées et les boîtes sans position replacées
   * une fois, d'après leur taille réelle ; un autoLayout() demandé
   * pendant l'attente s'applique maintenant. */
  #settleReferences(): void {
    this.#referencesPending = false;
    // les exports en attente reprennent après ce dessin (micro-tâche)
    this.#releaseWaiters();
    this.#doc?.forgetProvisionalPositions();
    const deferred = this.#deferredLayout;
    this.#deferredLayout = null;
    if (deferred !== null && this.#doc !== null && !this.readonly) {
      const known = new Set(this.#layoutTargets());
      const ids = deferred.ids === null
        ? undefined
        : deferred.ids.filter((id) => known.has(id));
      if (ids === undefined || ids.length > 0) {
        this.#modify(() => this.#placeAutomatically(ids));
        return;
      }
    }
    this.#render();
  }

  /** Une promesse tenue quand plus aucune résolution n'est attendue
   * (tout de suite s'il n'y en a pas) : un export demandé pendant la
   * résolution montre le contenu qui arrive (ticket 3e20ee3d). */
  #whenResolved(): Promise<void> {
    if (!this.#referencesPending) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.#resolveWaiters.push(resolve);
    });
  }

  #releaseWaiters(): void {
    if (this.#referencesPending || this.#resolveWaiters.length === 0) {
      return;
    }
    const waiters = this.#resolveWaiters;
    this.#resolveWaiters = [];
    for (const resolve of waiters) {
      resolve();
    }
  }

  /** Le modèle avec le contenu résolu des boîtes marquées — ce que
   * voient le dessin et getModel(). getSource(), lui, n'écrit jamais
   * ce contenu. */
  #modelNow(): ClassModel | null {
    if (this.#doc === null) {
      return null;
    }
    const model = this.#doc.getModel();
    if (this.#resolved.size === 0) {
      return model;
    }
    return {
      ...model,
      boxes: model.boxes.map((box) => {
        const content = this.#resolved.get(box.id);
        if (content === undefined) {
          return box;
        }
        return box.kind === 'class'
          ? {
            ...box,
            label: content.label ?? box.label,
            members: content.members
          }
          : {
            ...box,
            label: content.label ?? box.label,
            attributes: content.attributes
          };
      })
    };
  }

  /** Les items du modèle, contenu résolu compris (sélection). */
  #itemsNow(): Item[] {
    const model = this.#modelNow();
    if (model === null) {
      return [];
    }
    const items: Item[] = [];
    for (const box of model.boxes) {
      items.push(box);
      items.push(...box.kind === 'class' ? box.members : box.attributes);
    }
    items.push(...model.relations, ...model.notes);
    return items;
  }

  /** Refuse une modification du contenu résolu d'une boîte marquée
   * (il appartient au schéma référencé). */
  #assertNotLocked(id: string): void {
    const sharp = id.indexOf('#');
    const boxId = sharp === -1 ? null : id.slice(0, sharp);
    if (boxId !== null && this.#isReferenced(boxId)) {
      throw new UrbanClassError('REFERENCE_LOCKED',
        `le contenu de ${ boxId } appartient au schéma référencé`,
        { id });
    }
  }

  #emitResolved(failed: string[]): void {
    this.dispatchEvent(new CustomEvent(RESOLVED_EVENT, {
      detail: { failed: [ ...failed ] },
      bubbles: true,
      composed: true
    }));
  }

  // -------------------------------------------------------------------
  // Dessin
  // -------------------------------------------------------------------

  /** Mise en page courante (recalculée au besoin). */
  #layoutNow(): Layout | null {
    const model = this.#modelNow();
    if (this.#doc === null || model === null) {
      return null;
    }
    const positions = new Map<string, Position>();
    for (const box of model.boxes) {
      const position = this.#doc.positionOf(box.id);
      if (position !== null) {
        positions.set(box.id, position);
      }
    }
    for (const note of model.notes) {
      const position = this.#doc.positionOf(note.id);
      if (position !== null) {
        positions.set(note.id, position);
      }
    }
    // glissement en cours : les boîtes déplacées suivent le pointeur
    // (aimantées), leurs relations se retracent — rien n'est écrit
    const drag = this.#drag;
    if (drag !== null && drag.moved) {
      const dx = drag.at.x - drag.start.x;
      const dy = drag.at.y - drag.start.y;
      for (const id of drag.ids) {
        const origin = drag.origin.get(id);
        if (origin !== undefined) {
          positions.set(id, this.#snap(
            { x: origin.x + dx, y: origin.y + dy }));
        }
      }
    }
    const resolved = resolvedPalette(this);
    const { layout, computed } = layoutDiagram(
      model, positions, measure, resolved.fontFamily,
      resolved.fontFamilyMono);
    for (const [ id, position ] of computed) {
      if (this.#referencesPending) {
        this.#doc.rememberProvisionalPosition(id, position);
      } else {
        this.#doc.rememberPosition(id, position);
      }
    }
    this.#layout = layout;
    return layout;
  }

  /** Lignes non interprétées (repère discret du dessin). */
  #unknownCount(): number {
    if (this.#doc === null) {
      return 0;
    }
    let count = 0;
    for (const line of this.#doc.getMermaid().split('\n')) {
      const trimmed = line.trim();
      if (trimmed === '' || trimmed.startsWith('%%')) {
        continue;
      }
      if (/^(click|link|callback|style|classDef|cssClass)\b/.test(trimmed)
        || trimmed.includes(':::')) {
        count++;
      }
    }
    return count;
  }

  #render(): void {
    if (this.#root === null) {
      return;
    }
    let state: ViewState;
    if (!this.#hasSource) {
      state = {
        kind: 'waiting',
        svg: '',
        svgWidth: 0,
        svgHeight: 0,
        zoom: this.#zoom,
        sourceText: '',
        sourceError: null,
        readOnly: this.readonly,
        inline: null,
        connect: null,
        tools: null,
        toolbox: null,
        lasso: null,
        props: null,
        textEditor: null,
        canUndo: false,
        canRedo: false,
        hasSelection: false
      };
    } else if (this.#view === 'source') {
      state = {
        kind: 'source',
        svg: '',
        svgWidth: 0,
        svgHeight: 0,
        zoom: this.#zoom,
        sourceText: this.#pendingText ?? this.#currentText(),
        sourceError: this.#sourceError,
        // structure=host : le texte appartient à l'hôte
        readOnly: this.readonly || this.structure === 'host',
        inline: null,
        connect: null,
        tools: null,
        toolbox: null,
        lasso: null,
        props: null,
        textEditor: null,
        canUndo: false,
        canRedo: false,
        hasSelection: false
      };
    } else {
      const layout = this.#layoutNow();
      const model = this.#modelNow();
      state = {
        kind: 'diagram',
        svg: layout !== null && model !== null
          ? renderDiagram(model, layout, livePalette(),
            this.#unknownCount(), {
              selected: new Set(this.#selection),
              handles: !this.readonly,
              tools: !this.readonly && this.#itemTools.length > 0,
              hitAreas: true
            })
          : '',
        svgWidth: layout?.width ?? 0,
        svgHeight: layout?.height ?? 0,
        zoom: this.#zoom,
        sourceText: '',
        sourceError: this.#sourceError,
        readOnly: this.readonly,
        inline: this.#inlineView(layout, model),
        connect: this.#connectView(),
        tools: this.#toolsView(layout),
        toolbox: model !== null && !this.readonly
          && this.toolbox === 'default'
          ? { genre: model.genre, armed: this.#armed }
          : null,
        lasso: this.#lasso?.rect != null
          ? {
            left: this.#lasso.rect.x1 * this.#zoom,
            top: this.#lasso.rect.y1 * this.#zoom,
            width: (this.#lasso.rect.x2 - this.#lasso.rect.x1)
              * this.#zoom,
            height: (this.#lasso.rect.y2 - this.#lasso.rect.y1)
              * this.#zoom
          }
          : null,
        props: this.#propsWindowView(model),
        textEditor: this.textEditor,
        canUndo: this.canUndo,
        canRedo: this.canRedo,
        hasSelection: this.#selection.length > 0
      };
    }
    this.#root.render(
      <View
        state={state}
        onSourceInput={(text) => this.#onSourceInput(text)}
        onZoom={(action) => this.#onZoomAction(action)}
        onPick={(id, additive, at) => this.#pick(id, additive, at)}
        onEscape={() => this.#onEscape()}
        onEdit={(id) => this.#beginEdit(id)}
        onInlineCommit={(value, via, seq) => {
          if (this.#inline?.seq === seq) {
            this.#endEdit(value, via);
          }
        }}
        onInlineCancel={() => this.#endEdit(null)}
        onAddMember={(boxId) => this.#beginAddMember(boxId)}
        onMoveMember={(step) => this.#moveSelectedMember(step)}
        onCanvasDown={(event) => this.#canvasDown(event)}
        onCanvasMove={(event) => this.#canvasMove(event)}
        onCanvasUp={(event) => this.#canvasUp(event)}
        onCanvasCancel={() => this.#canvasCancel()}
        onNudge={(dx, dy, big) => this.#nudgeSelection(dx, dy, big)}
        onToolsToggle={(id) => this.#toggleTools(id)}
        onTool={(name, id) => this.#runTool(name, id)}
        onUndo={() => this.undo()}
        onRedo={() => this.redo()}
        onToolboxAction={(tool) => this.#toolboxAction(tool)}
        onPlace={(event) => this.#place(event)}
        onDeleteSelection={() => this.#deleteSelection()}
        onAutoLayout={() => this.#autoLayoutAction()}
        onApply={(id, patch) => this.#applyFromWindow(id, patch)}
        onDescription={(id, value) => this.update(id, {
          extend: { description: value.trim() === '' ? null : value }
        })}
        onCloseProps={() => {
          this.#propsWindow = null;
          this.#render();
        }}
      />
    );
  }

  /** La petite fenêtre de propriétés à dessiner : l'élément doit
   * exister encore (sinon elle se referme en silence). */
  #propsWindowView(model: ClassModel | null): PropsWindowView | null {
    const window = this.#propsWindow;
    if (window === null || model === null) {
      return null;
    }
    const item = this.#itemsNow()
      .find((candidate) => candidate.id === window.id);
    if (item === undefined) {
      this.#propsWindow = null;
      return null;
    }
    return { item, genre: model.genre, x: window.x, y: window.y };
  }

  /** Une modification venue de la petite fenêtre : les erreurs du
   * contrat partent en urban-class-error au lieu de casser le rendu. */
  #applyFromWindow(id: string, patch: Record<string, unknown>): void {
    try {
      this.update(id, patch);
    } catch (error) {
      if (error instanceof UrbanClassError) {
        this.#emitError({
          code: error.code, message: error.message, id: error.id
        });
        return;
      }
      throw error;
    }
  }

  /** Valide la ligne d'un membre (ou la ligne ajoutée) : le texte
   * Mermaid est analysé ; refusé, rien n'est écrit — Entrée garde le
   * champ ouvert et signalé, la sortie du champ le referme ; dans les
   * deux cas PARSE_ERROR est émis. Entrée sur une ligne ajoutée en
   * ouvre une suivante. Inchangé ou vide : rien. */
  #endMemberEdit(
    editing: InlineState,
    value: string,
    via: 'enter' | 'blur'
  ): void {
    const doc = this.#doc;
    const adding = editing.target === 'new-member';
    const before = adding ? '' : doc?.memberSource(editing.id) ?? null;
    if (doc === null || before === null || value.trim() === ''
      || value.trim() === before.trim()) {
      this.#inline = null;
      this.#render();
      return;
    }
    const parsed = parseMemberInput(doc.genre, value);
    if (!parsed.ok) {
      this.#inline = via === 'enter'
        ? { ...editing, invalid: parsed.message }
        : null;
      this.#render();
      this.#emitError({
        code: 'PARSE_ERROR',
        message: `membre refusé : ${ parsed.message }`,
        id: editing.id
      });
      return;
    }
    // les champs du modèle : ceux que prennent insertMember et update
    // (kind, propre au genre class, est ignoré par update)
    const fields = parsed.fields as unknown as Record<string, unknown>;
    try {
      this.#inline = null;
      if (adding) {
        this.insertMember(editing.id,
          fields as unknown as Parameters<UrbanClassElement['insertMember']>[1]);
        if (via === 'enter') {
          this.#openInline(editing.id, 'new-member');
          this.#render();
        }
      } else {
        this.update(editing.id, fields);
      }
    } catch (error) {
      this.#inline = null;
      this.#render();
      if (error instanceof UrbanClassError) {
        this.#emitError({
          code: error.code, message: error.message, id: error.id
        });
        return;
      }
      throw error;
    }
  }

  /** L'éditeur sur place à dessiner, aux coordonnées écran (zoom). */
  #inlineView(
    layout: Layout | null,
    model: ClassModel | null
  ): InlineEditView | null {
    const editing = this.#inline;
    if (editing === null || layout === null || model === null) {
      return null;
    }
    const zoomed = this.#zoom;
    if (editing.target === 'member' || editing.target === 'new-member') {
      const boxId = editing.target === 'member'
        ? this.#boxOf(editing.id)
        : editing.id;
      const boxLayout = boxId === null ? undefined : layout.boxes.get(boxId);
      const line = boxLayout === undefined ? null : memberLineRect(
        boxLayout, editing.target === 'member' ? editing.id : null);
      const value = editing.target === 'member'
        ? this.#doc?.memberSource(editing.id) ?? null
        : '';
      if (line === null || value === null) {
        this.#inline = null;
        return null;
      }
      return {
        id: editing.id,
        target: editing.target,
        seq: editing.seq,
        value,
        x: line.x * zoomed,
        y: line.y * zoomed,
        width: Math.max(160, line.width * zoomed),
        height: line.height * zoomed,
        fontSize: FONT_SIZE * zoomed,
        bold: false,
        mono: true,
        invalid: editing.invalid
      };
    }
    const target = layout.boxes.get(editing.id);
    const box = model.boxes.find(
      (candidate) => candidate.id === editing.id);
    const note = model.notes.find(
      (candidate) => candidate.id === editing.id);
    if (target === undefined || (box === undefined && note === undefined)) {
      this.#inline = null;
      return null;
    }
    const zoom = this.#zoom;
    const base = {
      id: editing.id,
      target: editing.target,
      seq: editing.seq,
      mono: false,
      invalid: editing.invalid,
      x: target.rect.x * zoom,
      y: target.rect.y * zoom,
      width: Math.max(90, target.rect.width * zoom)
    };
    return note !== undefined
      ? {
        ...base,
        value: note.text,
        height: target.rect.height * zoom,
        fontSize: FONT_SIZE * zoom,
        bold: false
      }
      : {
        ...base,
        value: editing.target === 'name' ? box!.id : box!.label,
        height: target.headerHeight * zoom,
        fontSize: NAME_FONT_SIZE * zoom,
        bold: true
      };
  }

  /** Double-clic sur le dessin : édition sur place du libellé d'une
   * boîte, du texte d'une note (contrat, comportements
   * repris_d_urban_sequence) ou d'une ligne de membre, en syntaxe
   * Mermaid (contrat, comportements.membres). Le contenu d'une boîte
   * par référence ne s'édite pas (REFERENCE_LOCKED). */
  #beginEdit(id: string | null): void {
    if (id === null || this.readonly || this.#doc === null) {
      return;
    }
    const model = this.#doc.getModel();
    const isBox = model.boxes.some((box) => box.id === id);
    const isNote = model.notes.some((note) => note.id === id);
    if (!isBox && !isNote) {
      const boxId = this.#boxOf(id);
      if (boxId !== null && boxId !== id && !this.#isReferenced(boxId)
        && this.#doc.memberSource(id) !== null) {
        this.#openInline(id, 'member');
        this.#render();
      }
      return;
    }
    this.#openInline(id, isNote ? 'text' : 'label');
    this.#render();
  }

  /** Ouvre une édition sur place (nouvelle : nouveau numéro). */
  #openInline(id: string, target: InlineTarget): void {
    this.#inline = { id, target, seq: ++this.#inlineSeq, invalid: null };
  }

  /** Bouton « + » d'une boîte sélectionnée : une ligne vide en
   * édition sous la boîte (contrat, comportements.membres). */
  #beginAddMember(boxId: string): void {
    if (this.readonly || this.#doc === null || this.#isReferenced(boxId)
      || !this.#doc.getModel().boxes.some((box) => box.id === boxId)) {
      return;
    }
    this.#openInline(boxId, 'new-member');
    this.#render();
  }

  /** Alt + ↑ / ↓ : monte ou descend le membre sélectionné dans sa
   * boîte — une action annulable ; la sélection le suit. */
  #moveSelectedMember(step: -1 | 1): void {
    if (this.readonly || this.#doc === null || this.#selection.length !== 1) {
      return;
    }
    const id = this.#selection[0];
    const boxId = this.#boxOf(id);
    if (boxId === null || boxId === id || this.#isReferenced(boxId)) {
      return;
    }
    const box = this.#doc.getModel().boxes.find((item) => item.id === boxId);
    const count = box === undefined
      ? 0
      : box.kind === 'class' ? box.members.length : box.attributes.length;
    const rank = Number(id.slice(id.lastIndexOf('#') + 1));
    const target = rank + step;
    if (!Number.isInteger(rank) || target < 0 || target >= count) {
      return;
    }
    this.update(id, { index: target });
  }

  /** Fin d'édition sur place : valide (`value`) ou abandonne (null) ;
   * `via` : Entrée ou sortie du champ. */
  #endEdit(value: string | null, via: 'enter' | 'blur' = 'blur'): void {
    const editing = this.#inline;
    if (editing !== null && value !== null
      && (editing.target === 'member' || editing.target === 'new-member')) {
      this.#endMemberEdit(editing, value, via);
      return;
    }
    this.#inline = null;
    if (editing === null) {
      return;
    }
    if (value === null) {
      this.#render();
      return;
    }
    const model = this.#doc?.getModel();
    const box = model?.boxes.find(
      (candidate) => candidate.id === editing.id);
    const note = model?.notes.find(
      (candidate) => candidate.id === editing.id);
    try {
      if (editing.target === 'text' && note !== undefined
        && value !== note.text) {
        this.update(editing.id, { text: value });
        return;
      }
      if (editing.target === 'name' && box !== undefined) {
        // nom tapé converti selon la règle du README ; vide ou
        // inchangé : rien ; pris → DUPLICATE_ID (message, rien ne
        // change)
        const name = sanitizeName(model!.genre, value);
        if (name !== null && name !== box.id) {
          this.update(editing.id, { id: name });
          return;
        }
      }
      if (editing.target === 'label' && box !== undefined) {
        const next = value.trim();
        const display = next === '' || next === box.id ? box.id : next;
        if (display !== box.label) {
          this.update(editing.id, { label: next });
          return;
        }
      }
      this.#render();
    } catch (error) {
      this.#render();
      if (error instanceof UrbanClassError) {
        this.#emitError({
          code: error.code,
          message: error.message,
          id: error.id
        });
      }
    }
  }

  // -------------------------------------------------------------------
  // Tracé de relation (contrat : urban-class-connect, annulable)
  // -------------------------------------------------------------------

  /** Coordonnées diagramme (indépendantes du zoom) d'un pointeur. */
  #diagramPoint(
    event: { clientX: number; clientY: number }
  ): Position | null {
    // le repère est le conteneur du dessin (.urban-class-content),
    // qui suit le défilement et le centrage (margin auto)
    const content = this.shadowRoot
      ?.querySelector('.urban-class-content');
    if (!(content instanceof HTMLElement)) {
      return null;
    }
    const rect = content.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) / this.#zoom,
      y: (event.clientY - rect.top) / this.#zoom
    };
  }

  /** L'id de boîte derrière un id d'item (`Boite#2` → `Boite`),
   * null si l'id ne désigne pas une boîte. */
  #boxOf(id: string): string | null {
    const model = this.#doc?.getModel();
    if (model === undefined) {
      return null;
    }
    const boxId = id.includes('#') ? id.slice(0, id.indexOf('#')) : id;
    return model.boxes.some((box) => box.id === boxId) ? boxId : null;
  }

  /** Départ d'un tracé : la poignée d'une boîte, ou Alt+appui sur la
   * boîte elle-même. readonly : inerte (pas de poignées non plus). */
  #connectDown(event: React.PointerEvent): void {
    this.#suppressClick = false;
    if (this.readonly || this.#doc === null || this.#view !== 'diagram') {
      return;
    }
    const target = event.target as Element;
    const armed = this.#armed === 'relation';
    let from = target.closest?.('.uc-handle')
      ?.getAttribute('data-connect-from') ?? null;
    if (from === null && (event.altKey || armed)) {
      const hit = target.closest?.('[data-item-id]');
      const id = hit?.getAttribute('data-item-id') ?? null;
      from = id === null ? null : this.#boxOf(id);
    }
    if (from === null) {
      return;
    }
    const at = this.#diagramPoint(event);
    if (at === null) {
      return;
    }
    event.preventDefault();
    try {
      (event.currentTarget as Element)
        .setPointerCapture(event.pointerId);
    } catch {
      // pointeur synthétique (tests) : pas de capture, les événements
      // arrivent quand même par bouillonnement
    }
    this.#connect = {
      from, pointerId: event.pointerId, start: at, at, moved: false,
      over: null, armed
    };
    this.#render();
  }

  /** La boîte cible sous le pointeur pendant un tracé : l'élément
   * visé directement ou, la capture ramenant tous les événements sur
   * le conteneur, celui sous les coordonnées écran. */
  #connectTarget(
    event: { clientX: number; clientY: number; target: EventTarget }
  ): string | null {
    const target = event.target as Element;
    let hit = target.closest?.('.uc-handle, [data-item-id]') ?? null;
    if (hit === null) {
      const under = this.shadowRoot
        ?.elementFromPoint(event.clientX, event.clientY) ?? null;
      hit = under?.closest?.('.uc-handle, [data-item-id]') ?? null;
    }
    const id = hit === null
      ? null
      : hit.getAttribute('data-connect-from')
        ?? hit.getAttribute('data-item-id');
    return id === null ? null : this.#boxOf(id);
  }

  #connectMove(event: React.PointerEvent): void {
    const connect = this.#connect;
    if (connect === null || event.pointerId !== connect.pointerId) {
      return;
    }
    const at = this.#diagramPoint(event);
    if (at === null) {
      return;
    }
    connect.at = at;
    connect.moved = true;
    // le curseur montre quand une cible est sous le pointeur
    connect.over = this.#connectTarget(event);
    this.#render();
  }

  /** Relâché : sur une boîte → urban-class-connect ; dans le vide →
   * rien. Le clic qui suit ne touche pas la sélection. */
  #connectUp(event: React.PointerEvent): void {
    const connect = this.#connect;
    if (connect === null || event.pointerId !== connect.pointerId) {
      return;
    }
    this.#connect = null;
    this.#suppressClick = true;
    const to = this.#connectTarget(event);
    if (connect.armed === true) {
      this.#armed = null;
    }
    this.#render();
    // outil « Relation » armé : un simple clic sur une boîte (sans
    // glisser) n'insère pas de relation réflexive
    const stillClick = connect.armed === true && !connect.moved
      && to === connect.from;
    if (to !== null && !stillClick) {
      this.#finishConnect(connect.from, to);
    }
  }

  #connectCancel(): void {
    if (this.#connect === null) {
      return;
    }
    if (this.#connect.armed === true) {
      this.#armed = null;
    }
    this.#connect = null;
    this.#suppressClick = true;
    this.#render();
  }

  // -------------------------------------------------------------------
  // Déplacement au glisser-déposer et au clavier (contrat :
  // comportements.deplacement)
  // -------------------------------------------------------------------

  /** Appui sur le dessin : d'abord le tracé de relation (poignée,
   * Alt ou outil « Relation » armé), sinon le déplacement d'une
   * boîte. Les deux ne coexistent jamais. */
  #canvasDown(event: React.PointerEvent): void {
    // le clic à ignorer est celui du geste qui finit : un drapeau
    // resté levé par un geste précédent (relâché sans clic) ne doit
    // pas avaler le clic de ce nouveau geste
    this.#suppressClick = false;
    this.#connectDown(event);
    if (this.#connect === null) {
      this.#dragDown(event);
    }
    if (this.#connect === null && this.#drag === null) {
      this.#lassoDown(event);
    }
  }

  #canvasMove(event: React.PointerEvent): void {
    this.#connectMove(event);
    this.#dragMove(event);
    this.#lassoMove(event);
  }

  #canvasUp(event: React.PointerEvent): void {
    this.#connectUp(event);
    this.#dragUp(event);
    this.#lassoUp(event);
  }

  #canvasCancel(): void {
    this.#connectCancel();
    this.#dragCancel();
    this.#lassoCancel();
  }

  /** La boîte ou la note déplaçable derrière un id d'item (un membre
   * → sa boîte), null sinon (relation, inconnu). */
  #movableOf(id: string): string | null {
    const boxId = this.#boxOf(id);
    if (boxId !== null) {
      return boxId;
    }
    const model = this.#doc?.getModel();
    return model !== undefined
      && model.notes.some((note) => note.id === id)
      ? id
      : null;
  }

  /** Appui sur une boîte ou une note (hors poignée et chevron) :
   * candidate au déplacement. Le glissement ne commence qu'au-delà
   * d'un petit seuil — en deçà, le relâchement reste un clic de
   * sélection. Si la boîte appartient à la sélection, tout le bloc
   * sélectionné se déplacera avec elle. Le pointeur n'est capturé
   * qu'au-delà du seuil : capturé dès l'appui, le clic serait livré
   * à la zone du dessin et non à la boîte, qui ne serait jamais
   * sélectionnée. */
  #dragDown(event: React.PointerEvent): void {
    if (this.readonly || this.#doc === null
      || this.#view !== 'diagram' || this.#armed !== null
      || event.altKey) {
      return;
    }
    const target = event.target as Element;
    if ((target.closest?.('.uc-tools-toggle') ?? null) !== null) {
      return;
    }
    const hit = target.closest?.('[data-item-id]');
    const id = hit?.getAttribute('data-item-id') ?? null;
    const grabbed = id === null ? null : this.#movableOf(id);
    const at = this.#diagramPoint(event);
    if (grabbed === null || at === null) {
      return;
    }
    const ids = this.#selection.some(
      (selected) => this.#movableOf(selected) === grabbed)
      ? [ ...new Set(this.#selection
        .map((selected) => this.#movableOf(selected))
        .filter((movable): movable is string => movable !== null)) ]
      : [ grabbed ];
    const origin = new Map<string, Position>();
    for (const moved of ids) {
      origin.set(moved, this.#doc.positionOf(moved) ?? { x: 0, y: 0 });
    }
    this.#drag = {
      pointerId: event.pointerId, ids, start: at, at, moved: false,
      startClientX: event.clientX, startClientY: event.clientY, origin
    };
  }

  #dragMove(event: React.PointerEvent): void {
    const drag = this.#drag;
    if (drag === null || event.pointerId !== drag.pointerId) {
      return;
    }
    const dx = event.clientX - drag.startClientX;
    const dy = event.clientY - drag.startClientY;
    drag.at = {
      x: drag.start.x + dx / this.#zoom,
      y: drag.start.y + dy / this.#zoom
    };
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) {
        return;
      }
      drag.moved = true;
      try {
        // suivre le glissement même hors de la zone
        (event.currentTarget as Element)
          .setPointerCapture(event.pointerId);
      } catch {
        // pointeur synthétique (tests) : les événements bouillonnent
      }
    }
    this.#render();
  }

  /** Relâché après glissement : écrit les positions aimantées dans
   * l'annexe — un seul urban-class-change, une seule annulation pour
   * tout le bloc — puis sélectionne la boîte déplacée si elle ne
   * l'était pas (les flèches agissent ensuite sur elle). Sous le
   * seuil : le clic de sélection suit son cours. */
  #dragUp(event: React.PointerEvent): void {
    const drag = this.#drag;
    if (drag === null || event.pointerId !== drag.pointerId) {
      return;
    }
    this.#drag = null;
    if (!drag.moved) {
      return;
    }
    this.#suppressClick = true;
    const dx = drag.at.x - drag.start.x;
    const dy = drag.at.y - drag.start.y;
    this.#modify(() => {
      const doc = this.#doc!;
      for (const id of drag.ids) {
        const origin = drag.origin.get(id) ?? { x: 0, y: 0 };
        doc.setPosition(id, this.#snap(
          { x: origin.x + dx, y: origin.y + dy }));
      }
    });
    const selected = new Set(this.#selection
      .map((id) => this.#movableOf(id)));
    if (!drag.ids.every((id) => selected.has(id))) {
      this.#setSelection(drag.ids, { emit: true });
    }
  }

  /** Échap ou pointeur perdu : chaque boîte revient à sa place,
   * rien n'est écrit. */
  #dragCancel(): void {
    const drag = this.#drag;
    if (drag === null) {
      return;
    }
    this.#drag = null;
    if (drag.moved) {
      this.#suppressClick = true;
      this.#render();
    }
  }

  /** Appui dans le vide : candidat lasso. Le rectangle n'apparaît
   * qu'au-delà du seuil de glissement — en deçà, le relâchement
   * reste un clic (désélection). Permis en lecture seule : la
   * sélection reste libre. */
  #lassoDown(event: React.PointerEvent): void {
    if (this.#doc === null || this.#view !== 'diagram'
      || this.#armed !== null || event.button !== 0) {
      return;
    }
    const target = event.target as Element;
    if ((target.closest?.('[data-item-id], button, input, textarea, '
      + 'select, .urban-class-inline, .urban-class-tools, '
      + '.urban-class-props, [data-add-member-for]') ?? null)
      !== null) {
      return;
    }
    this.#lasso = {
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      additive: event.shiftKey || event.ctrlKey || event.metaKey,
      rect: null
    };
  }

  #lassoMove(event: React.PointerEvent): void {
    const lasso = this.#lasso;
    if (lasso === null || event.pointerId !== lasso.pointerId) {
      return;
    }
    if (lasso.rect === null) {
      if (Math.hypot(event.clientX - lasso.startClientX,
        event.clientY - lasso.startClientY) < LASSO_THRESHOLD_PX) {
        return;
      }
      try {
        // suivre le glissement même hors de la zone
        (event.currentTarget as Element)
          .setPointerCapture(event.pointerId);
      } catch {
        // pointeur synthétique (tests) : les événements bouillonnent
      }
    }
    const start = this.#diagramPoint(
      { clientX: lasso.startClientX, clientY: lasso.startClientY });
    const at = this.#diagramPoint(event);
    if (start === null || at === null) {
      return;
    }
    lasso.rect = {
      x1: Math.min(start.x, at.x),
      y1: Math.min(start.y, at.y),
      x2: Math.max(start.x, at.x),
      y2: Math.max(start.y, at.y)
    };
    this.#render();
  }

  /** Relâché : les éléments entièrement couverts sont sélectionnés
   * (Maj/Ctrl : ajoutés à la sélection). Sous le seuil, le clic de
   * désélection suit son cours. */
  #lassoUp(event: React.PointerEvent): void {
    const lasso = this.#lasso;
    if (lasso === null || event.pointerId !== lasso.pointerId) {
      return;
    }
    this.#lasso = null;
    if (lasso.rect === null) {
      return;
    }
    this.#suppressClick = true;
    const hits = new Set(this.#lassoHits(lasso.rect));
    if (lasso.additive) {
      for (const id of this.#selection) {
        hits.add(id);
      }
    }
    const ids = this.#itemsNow()
      .map((item) => item.id)
      .filter((id) => hits.has(id));
    this.#setSelection(ids, { emit: true });
  }

  #lassoCancel(): void {
    if (this.#lasso === null) {
      return;
    }
    const drawn = this.#lasso.rect !== null;
    this.#lasso = null;
    if (drawn) {
      this.#suppressClick = true;
      this.#render();
    }
  }

  /** Éléments entièrement contenus dans le rectangle (coordonnées
   * diagramme) : boîtes et notes par leur cadre, relations par tous
   * les points de leur tracé. Les membres suivent leur boîte, ils ne
   * se prennent pas un à un au lasso. */
  #lassoHits(
    rect: { x1: number; y1: number; x2: number; y2: number }
  ): string[] {
    const layout = this.#layout;
    if (layout === null) {
      return [];
    }
    const inside = (x1: number, y1: number, x2: number, y2: number) =>
      x1 >= rect.x1 && x2 <= rect.x2 && y1 >= rect.y1 && y2 <= rect.y2;
    const hits: string[] = [];
    for (const box of layout.boxes.values()) {
      if (inside(box.rect.x, box.rect.y,
        box.rect.x + box.rect.width, box.rect.y + box.rect.height)) {
        hits.push(box.id);
      }
    }
    for (const edge of layout.edges) {
      if (edge.points.every((point) =>
        point.x >= rect.x1 && point.x <= rect.x2
        && point.y >= rect.y1 && point.y <= rect.y2)) {
        hits.push(edge.id);
      }
    }
    return hits;
  }

  /** Flèches : déplace les boîtes et notes de la sélection d'un pas
   * de grille (Maj : 4 pas ; grid 0 : pixel par pixel) — une seule
   * action annulable par appui. */
  #nudgeSelection(dx: number, dy: number, big: boolean): void {
    if (this.readonly || this.#doc === null) {
      return;
    }
    const ids = [ ...new Set(this.#selection
      .map((id) => this.#movableOf(id))
      .filter((movable): movable is string => movable !== null)) ];
    if (ids.length === 0) {
      return;
    }
    const step = (this.grid > 0 ? this.grid : 1) * (big ? 4 : 1);
    this.#modify(() => {
      const doc = this.#doc!;
      for (const id of ids) {
        const origin = doc.positionOf(id) ?? { x: 0, y: 0 };
        doc.setPosition(id, {
          x: origin.x + dx * step,
          y: origin.y + dy * step
        });
      }
    });
  }

  /** Échap : referme le panneau d'outils, sinon abandonne le tracé
   * ou le glissement en cours, sinon désarme la boîte à outils,
   * sinon vide la sélection. */
  #onEscape(): void {
    if (this.#tools !== null) {
      this.#tools = null;
      this.#render();
      return;
    }
    if (this.#connect !== null) {
      this.#connectCancel();
      return;
    }
    if (this.#drag !== null) {
      this.#dragCancel();
      return;
    }
    if (this.#lasso !== null) {
      this.#lassoCancel();
      return;
    }
    if (this.#armed !== null) {
      this.#armed = null;
      this.#render();
      return;
    }
    this.#clearSelection();
  }

  /** Fin d'un tracé réussi : émet urban-class-connect (annulable)
   * puis, par défaut, insère la relation du contrat — class :
   * association `From --> To` ; er : la boîte de départ est le côté
   * « plusieurs » (`FROM }o--|| TO`) — et la sélectionne. Un seul
   * urban-class-change. */
  #finishConnect(from: string, to: string): void {
    const genre = this.#doc?.getModel().genre;
    if (genre === undefined) {
      return;
    }
    const apply = (relation?: {
      type?: ClassRelationType;
      label?: string;
      cardinality?: { from?: string | null; to?: string | null };
      identifying?: boolean;
    }): string | null => {
      const id = this.insertRelation({ from, to, ...relation });
      if (id !== null) {
        this.#setSelection([ id ], { emit: false });
      }
      return id;
    };
    const accepted = this.dispatchEvent(new CustomEvent(CONNECT_EVENT, {
      detail: { from, to, genre, apply },
      cancelable: true,
      bubbles: true,
      composed: true
    }));
    if (!accepted) {
      // preventDefault : l'hôte complète (ex. colonnes d'une relation
      // Ossie) puis appelle apply, ou recharge le texte
      return;
    }
    try {
      apply(genre === 'er'
        ? { cardinality: { from: 'zero-or-more', to: 'exactly-one' } }
        : {});
    } catch (error) {
      if (error instanceof UrbanClassError) {
        this.#emitError({
          code: error.code, message: error.message, id: error.id
        });
        return;
      }
      throw error;
    }
  }

  /** La flèche provisoire à dessiner, en coordonnées écran. */
  #connectView(): ConnectView | null {
    const connect = this.#connect;
    if (connect === null || !connect.moved) {
      return null;
    }
    const zoom = this.#zoom;
    return {
      x1: connect.start.x * zoom,
      y1: connect.start.y * zoom,
      x2: connect.at.x * zoom,
      y2: connect.at.y * zoom,
      over: connect.over !== null
    };
  }

  // -------------------------------------------------------------------
  // Outils d'objet (proprietes.itemTools)
  // -------------------------------------------------------------------

  /** Clic sur le chevron : déplie le panneau d'outils de la boîte,
   * ou le replie s'il y est déjà. */
  #toggleTools(id: string): void {
    if (this.readonly || this.#itemTools.length === 0) {
      return;
    }
    this.#tools = this.#tools?.id === id ? null : { id };
    this.#render();
  }

  /** Clic sur un outil : referme le panneau puis émet
   * urban-class-tool — l'action appartient à l'hôte, le composant ne
   * fait rien d'autre. */
  #runTool(name: string, id: string): void {
    this.#tools = null;
    this.#render();
    this.dispatchEvent(new CustomEvent(TOOL_EVENT, {
      detail: { tool: name, id },
      bubbles: true,
      composed: true
    }));
  }

  // -------------------------------------------------------------------
  // Boîte à outils intégrée (contrat : comportements.boite_a_outils)
  // -------------------------------------------------------------------

  /** Clic sur un outil de la boîte à outils : l'arme (le prochain
   * geste sur le dessin l'applique) ou le désarme. */
  #toolboxAction(tool: ToolboxTool): void {
    if (this.readonly || this.#doc === null) {
      return;
    }
    this.#armed = this.#armed === tool ? null : tool;
    this.#render();
  }

  /** Clic sur le dessin avec un outil armé : pose la boîte ou la
   * note à cet endroit (position écrite dans l'annexe), la
   * sélectionne, et passe son nom (ou son texte) en édition sur
   * place. */
  #place(event: React.MouseEvent): void {
    const tool = this.#armed;
    this.#armed = null;
    const at = this.#diagramPoint(event);
    if (tool === null || at === null || this.#doc === null
      || this.readonly) {
      this.#render();
      return;
    }
    try {
      // structure=host : une demande part, rien n'est posé (id null)
      if (tool === 'note') {
        const id = this.insertNote({ text: 'Note', position: at });
        if (id !== null) {
          this.#setSelection([ id ], { emit: true });
          this.#openInline(id, 'text');
        }
      } else {
        const id = this.insertBox({
          id: this.#defaultBoxName(), position: at
        });
        if (id !== null) {
          this.#setSelection([ id ], { emit: true });
          this.#openInline(id, 'name');
        }
      }
      this.#render();
    } catch (error) {
      this.#render();
      if (error instanceof UrbanClassError) {
        this.#emitError({
          code: error.code, message: error.message, id: error.id
        });
        return;
      }
      throw error;
    }
  }

  /** Nom par défaut unique : Classe1, Classe2… (genre class),
   * ENTITE1… (genre er) — deux boîtes de même nom fusionneraient
   * dans Mermaid. */
  #defaultBoxName(): string {
    const base = this.#doc!.genre === 'class' ? 'Classe' : 'ENTITE';
    const taken = new Set(
      this.#doc!.getModel().boxes.map((box) => box.id));
    let rank = 1;
    while (taken.has(`${ base }${ rank }`)) {
      rank++;
    }
    return `${ base }${ rank }`;
  }

  /** Suppr ou Retour arrière : retire la sélection (une boîte part
   * avec ses relations et ses notes rattachées). */
  #deleteSelection(): void {
    if (this.readonly || this.#selection.length === 0) {
      return;
    }
    try {
      this.remove([ ...this.#selection ]);
    } catch (error) {
      if (error instanceof UrbanClassError) {
        this.#emitError({
          code: error.code, message: error.message, id: error.id
        });
        return;
      }
      throw error;
    }
  }

  /** Bouton « Réorganiser » de la barre : replace la sélection si
   * elle n'est pas vide (les autres boîtes ne bougent pas), sinon
   * tout le diagramme. */
  #autoLayoutAction(): void {
    if (this.readonly) {
      return;
    }
    const ids = [ ...new Set(this.#selection
      .map((id) => this.#movableOf(id))
      .filter((movable): movable is string => movable !== null)) ];
    try {
      this.autoLayout(ids.length > 0 ? ids : undefined);
    } catch (error) {
      if (error instanceof UrbanClassError) {
        this.#emitError({
          code: error.code, message: error.message, id: error.id
        });
        return;
      }
      throw error;
    }
  }

  /** Le panneau d'outils ouvert, aux coordonnées écran (zoom), à
   * droite de la boîte ; null si fermé ou boîte disparue. */
  #toolsView(layout: Layout | null): ToolsPanelView | null {
    const open = this.#tools;
    if (open === null || layout === null || this.readonly
      || this.#itemTools.length === 0) {
      return null;
    }
    const target = layout.boxes.get(open.id);
    if (target === undefined) {
      this.#tools = null;
      return null;
    }
    const zoom = this.#zoom;
    return {
      id: open.id,
      x: (target.rect.x + target.rect.width + 8) * zoom,
      y: target.rect.y * zoom,
      tools: this.#itemTools
    };
  }

  // -------------------------------------------------------------------
  // Vue source
  // -------------------------------------------------------------------

  /** Texte tapé non encore appliqué (possiblement invalide). */
  #pendingText: string | null = null;

  #currentText(): string {
    return this.#doc !== null ? this.#doc.getMermaid() : this.#text;
  }

  #onSourceInput(text: string): void {
    if (this.readonly || this.structure === 'host') {
      return;
    }
    this.#pendingText = text;
    this.#render();
    if (this.#applyTimer !== null) {
      clearTimeout(this.#applyTimer);
    }
    this.#applyTimer = setTimeout(() => {
      this.#applyTimer = null;
      this.#applySource();
    }, APPLY_DELAY_MS);
  }

  #applySource(): void {
    if (this.#pendingText === null) {
      return;
    }
    const text = this.#pendingText;
    const now = Date.now();
    const burst = now - this.#lastApplyAt < SOURCE_BURST_MS;
    this.#lastApplyAt = now;

    const extend = this.#doc?.getExtend() ?? null;
    const before = this.#snapshot;
    const parsed = parseDiagram(text);
    if (!parsed.ok) {
      this.#text = text;
      this.#sourceError = parsed.error;
      this.#emitError(parsed.error as ErrorDetail);
      this.#render();
      return;
    }
    if (!burst && before !== null) {
      this.#pushUndo(before);
    }
    this.#pendingText = text;
    this.#sourceError = null;
    this.#doc = new UrbanClassDocument(parsed, extend);
    this.#text = text;
    this.#snapshot = this.#doc.getSource();
    this.#emitChange();
    this.#render();
    this.#syncReferences();
  }

  // -------------------------------------------------------------------
  // Historique
  // -------------------------------------------------------------------

  #pushUndo(state: ClassSource): void {
    this.#undoStack.push(state);
    const depth = this.undoDepth;
    while (this.#undoStack.length > depth) {
      this.#undoStack.shift();
    }
    this.#redoStack = [];
    this.#emitHistory();
  }

  /** Encadre une modification : readonly, instantané, événements. */
  /** Les refus communs à toute modification. */
  #assertModifiable(): void {
    if (this.readonly) {
      throw new UrbanClassError(
        'READONLY', 'le composant est en lecture seule');
    }
    if (this.#doc === null) {
      throw new UrbanClassError(
        'UNSUPPORTED_DIAGRAM', 'aucun diagramme chargé');
    }
  }

  /** Applique une modification : une action annulable,
   * urban-class-change. Avec `request` (modification de structure) et
   * en structure=host, rien n'est appliqué : la modification est
   * répétée sur une copie du document — mêmes erreurs qu'en
   * structure=component — puis urban-class-request est émis. Rend
   * true si la modification a été appliquée. */
  #modify(action: () => void, request?: StructureRequest): boolean {
    this.#assertModifiable();
    if (this.#doc === null) {
      return false;
    }
    if (request !== undefined && this.structure === 'host'
      && this.#applyingRequest === 0) {
      this.#rehearse(action);
      this.#emitRequest(request);
      // le geste a pu changer l'état de l'élément (champ refermé…)
      this.#render();
      return false;
    }
    const before = this.#doc.getSource();
    action();
    this.#pushUndo(before);
    this.#pendingText = null;
    this.#snapshot = this.#doc.getSource();
    this.#emitChange();
    this.#render();
    this.#syncReferences();
    return true;
  }

  /** Joue `action` sur une copie du document, pour ses erreurs
   * seulement : le document et l'état de l'élément restent tels
   * quels. */
  #rehearse(action: () => void): void {
    const real = this.#doc!;
    const { mermaid, extend } = real.getSource();
    const parsed = parseDiagram(mermaid);
    if (!parsed.ok) {
      return;
    }
    this.#doc = new UrbanClassDocument(parsed, extend);
    this.#rehearsing = true;
    try {
      action();
    } finally {
      this.#doc = real;
      this.#rehearsing = false;
    }
  }

  /** Émet urban-class-request (structure=host) : l'hôte reçoit une
   * copie des arguments, et apply() pour faire exécuter la demande
   * par le composant, une seule fois. */
  #emitRequest(request: StructureRequest): void {
    let used = false;
    const detail: RequestDetail = {
      action: request.action,
      args: structuredClone(request.args),
      apply: () => {
        if (used) {
          return undefined;
        }
        used = true;
        this.#applyingRequest++;
        try {
          return request.run();
        } finally {
          this.#applyingRequest--;
        }
      }
    };
    this.dispatchEvent(new CustomEvent(REQUEST_EVENT, {
      detail,
      bubbles: true,
      composed: true
    }));
  }

  #restore(state: ClassSource): void {
    const parsed = parseDiagram(state.mermaid);
    if (!parsed.ok) {
      return;
    }
    this.#doc = new UrbanClassDocument(parsed, state.extend);
    this.#text = state.mermaid;
    this.#pendingText = null;
    this.#sourceError = null;
    this.#snapshot = this.#doc.getSource();
    this.#emitChange();
    this.#emitHistory();
    this.#render();
    this.#syncReferences();
  }

  undo(): void {
    const state = this.#undoStack.pop();
    if (state === undefined || this.#snapshot === null) {
      return;
    }
    this.#redoStack.push(this.#snapshot);
    this.#restore(state);
  }

  redo(): void {
    const state = this.#redoStack.pop();
    if (state === undefined || this.#snapshot === null) {
      return;
    }
    this.#undoStack.push(this.#snapshot);
    this.#restore(state);
  }

  // -------------------------------------------------------------------
  // Zoom
  // -------------------------------------------------------------------

  #setZoomLevel(level: number): void {
    const bounded = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, level));
    this.#zoom = bounded;
    this.#emitZoom();
    this.#render();
  }

  zoomIn(): void {
    this.#zoomMode = 'fixed';
    const next = ZOOM_LEVELS.find((level) => level > this.#zoom + 1e-9);
    this.#setZoomLevel(next ?? ZOOM_MAX);
  }

  zoomOut(): void {
    this.#zoomMode = 'fixed';
    const smaller = [ ...ZOOM_LEVELS ].reverse()
      .find((level) => level < this.#zoom - 1e-9);
    this.#setZoomLevel(smaller ?? ZOOM_MIN);
  }

  zoomTo(level: number): void {
    this.#zoomMode = 'fixed';
    this.#setZoomLevel(level);
  }

  /** Ajuste le zoom pour que le dessin soit consultable en entier
   * (`all`, défaut) ou sur sa largeur (`width`), et le recentre dans
   * la zone visible (contrat : fit). */
  fit(mode: 'width' | 'all' | 'fit-width' | 'fit-all' = 'all'): void {
    this.#zoomMode = mode === 'width' || mode === 'fit-width'
      ? 'fit-width'
      : 'fit-all';
    this.#applyFit();
    // après le dessin : ramène le défilement au centre quand le
    // contenu déborde encore (zoom borné) ; sinon margin auto centre
    requestAnimationFrame(() => {
      const scroller = this.shadowRoot
        ?.querySelector('.urban-class-scroll');
      if (scroller instanceof HTMLElement) {
        scroller.scrollLeft =
          (scroller.scrollWidth - scroller.clientWidth) / 2;
        scroller.scrollTop =
          (scroller.scrollHeight - scroller.clientHeight) / 2;
      }
    });
  }

  #applyFit(): void {
    const layout = this.#layout ?? this.#layoutNow();
    if (layout === null || layout.width === 0) {
      this.#render();
      return;
    }
    const scroller = this.shadowRoot
      ?.querySelector('.urban-class-scroll');
    const width = scroller?.clientWidth
      ?? this.clientWidth ?? layout.width;
    const height = scroller?.clientHeight
      ?? this.clientHeight ?? layout.height;
    const scale = this.#zoomMode === 'fit-width'
      ? width / layout.width
      : Math.min(width / layout.width, height / layout.height);
    const bounded = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN,
      Math.floor(scale * 100) / 100));
    if (Math.abs(bounded - this.#zoom) > 1e-3) {
      this.#zoom = bounded;
      this.#emitZoom();
    }
    this.#render();
  }

  #onZoomAction(
    action: 'in' | 'out' | '100' | 'fit-width' | 'fit-all'
  ): void {
    if (action === 'in') {
      this.zoomIn();
    } else if (action === 'out') {
      this.zoomOut();
    } else if (action === '100') {
      this.zoomTo(1);
    } else {
      this.fit(action);
    }
  }

  // -------------------------------------------------------------------
  // Méthodes d'édition (epic Socle : positions et annexe)
  // -------------------------------------------------------------------

  /** Modifie un item : champs du modèle et/ou entrée d'annexe. En
   * structure=host, seul un patch de position s'applique ; tout autre
   * patch devient une demande. */
  update(id: string, patch: Record<string, unknown>): void {
    let renames = new Map<string, string>();
    const positionOnly = Object.keys(patch)
      .every((key) => key === 'position');
    const applied = this.#modify(() => {
      this.#assertNotLocked(id);
      const doc = this.#doc!;
      const items = doc.getModelItems();
      const item = items.find((candidate) => candidate.id === id);
      if (item === undefined) {
        throw new UrbanClassError(
          'UNKNOWN_ID', `élément inconnu : ${ id }`, { id });
      }
      const {
        id: nextId, label, text, extend, position,
        type, cardinality, identifying,
        visibility, name, parameters, classifier, keys, comment, index,
        ...rest
      } = patch;
      void rest;
      if (index !== undefined
        && (typeof index !== 'number' || !Number.isFinite(index))) {
        throw new TypeError('patch.index doit être un nombre');
      }
      if (typeof label === 'string') {
        if (item.kind === 'relation') {
          doc.setRelationLabel(id, label);
        } else if (item.kind === 'class' || item.kind === 'entity') {
          doc.setBoxLabel(id, label);
        }
      }
      if (typeof text === 'string' && item.kind === 'note') {
        doc.setNoteText(id, text);
      }
      if (item.kind === 'relation'
        && (type !== undefined || cardinality !== undefined
          || identifying !== undefined)) {
        doc.setRelationShape(id, {
          type: type as ClassRelationType | undefined,
          cardinality: cardinality as
            { from?: string | null; to?: string | null } | undefined,
          identifying: identifying as boolean | undefined
        });
      }
      if ((item.kind === 'attribute' || item.kind === 'method')
        && (visibility !== undefined || name !== undefined
          || type !== undefined || parameters !== undefined
          || classifier !== undefined || keys !== undefined
          || comment !== undefined)) {
        doc.setMember(id, {
          visibility: visibility as Member['visibility'] | undefined,
          name: name as string | undefined,
          type: type as string | null | undefined,
          parameters: parameters as string | null | undefined,
          classifier: classifier as Member['classifier'] | undefined,
          keys: keys as string[] | undefined,
          comment: comment as string | null | undefined
        });
      }
      if (extend !== undefined && extend !== null
        && typeof extend === 'object') {
        doc.patchExtend(id, extend as Record<string, unknown>);
      }
      if (position !== undefined && position !== null
        && typeof position === 'object') {
        const at = position as { x?: number; y?: number };
        if (typeof at.x === 'number' && typeof at.y === 'number') {
          doc.setPosition(id, this.#snap({ x: at.x, y: at.y }));
        }
      }
      // un membre change de rang après ses autres champs (ils visent
      // son rang actuel) : les membres voisins se décalent
      if (index !== undefined
        && (item.kind === 'attribute' || item.kind === 'method')) {
        renames = doc.moveMember(id, index as number);
      }
      // en dernier : les autres champs du patch visent l'ancien nom
      if (typeof nextId === 'string'
        && (item.kind === 'class' || item.kind === 'entity')) {
        doc.rename(id, nextId);
        this.#afterRename(id, nextId);
      }
      doc.touch();
    }, positionOnly ? undefined : {
      action: 'update',
      args: { id, patch },
      run: () => this.update(id, patch)
    });
    if (applied && renames.size > 0) {
      this.#afterMemberMoves(renames);
    }
  }

  /** Après un changement de rang de membres : la sélection, l'édition
   * sur place et la petite fenêtre suivent leurs membres (nouveaux
   * ids `<boîte>#<rang>`) ; la sélection modifiée est annoncée. */
  #afterMemberMoves(renames: Map<string, string>): void {
    const moved = (id: string): string => renames.get(id) ?? id;
    if (this.#inline !== null) {
      this.#inline = { ...this.#inline, id: moved(this.#inline.id) };
    }
    if (this.#propsWindow !== null) {
      this.#propsWindow = {
        ...this.#propsWindow, id: moved(this.#propsWindow.id)
      };
    }
    const selection = this.#selection.map(moved);
    if (selection.some((id, at) => id !== this.#selection[at])) {
      this.#setSelection(selection, { emit: true });
    }
  }

  /** Après un renommage : la sélection, l'édition sur place, le
   * panneau d'outils et le contenu résolu suivent le nouveau nom. */
  #afterRename(oldId: string, newId: string): void {
    if (this.#rehearsing) {
      return;
    }
    const moved = (id: string): string => id === oldId
      ? newId
      : id.startsWith(`${ oldId }#`)
        ? `${ newId }${ id.slice(oldId.length) }`
        : id;
    this.#selection = this.#selection.map(moved);
    if (this.#inline !== null) {
      this.#inline = { ...this.#inline, id: moved(this.#inline.id) };
    }
    if (this.#tools !== null) {
      this.#tools = { id: moved(this.#tools.id) };
    }
    if (this.#propsWindow !== null) {
      this.#propsWindow = {
        ...this.#propsWindow, id: moved(this.#propsWindow.id)
      };
    }
    const resolved = this.#resolved.get(oldId);
    if (resolved !== undefined) {
      this.#resolved.delete(oldId);
      this.#resolved.set(newId, {
        ...resolved,
        members: resolved.members.map((member) => ({
          ...member, id: moved(member.id)
        })),
        attributes: resolved.attributes.map((attribute) => ({
          ...attribute, id: moved(attribute.id)
        }))
      });
    }
  }

  /** Écrit l'entrée d'annexe du diagramme entier. */
  updateDiagram(patch: { extend?: Record<string, unknown> }): void {
    this.#modify(() => {
      if (patch.extend !== undefined) {
        this.#doc!.patchDiagramExtend(patch.extend);
      }
    }, {
      action: 'updateDiagram',
      args: { ...patch },
      run: () => this.updateDiagram(patch)
    });
  }

  #snap(position: Position): Position {
    const grid = this.grid;
    if (grid <= 0) {
      return position;
    }
    return {
      x: Math.round(position.x / grid) * grid,
      y: Math.round(position.y / grid) * grid
    };
  }

  /** Position d'une boîte ou d'une note, aimantée sur grid. */
  moveTo(id: string, position: { x: number; y: number }): void {
    this.#modify(() => {
      const doc = this.#doc!;
      const model = doc.getModel();
      const known = model.boxes.some((box) => box.id === id)
        || model.notes.some((note) => note.id === id);
      if (!known) {
        throw new UrbanClassError(
          'UNKNOWN_ID', `boîte inconnue : ${ id }`, { id });
      }
      doc.setPosition(id, this.#snap(position));
    });
  }

  /** Replace automatiquement les boîtes et écrit leurs positions —
   * une seule action annulable. Les tailles sont celles du dessin
   * (contenu résolu compris) ; appelé pendant l'attente d'un contenu
   * par référence, il s'applique à l'arrivée de ce contenu. */
  autoLayout(ids?: string[]): void {
    this.#assertModifiable();
    if (ids !== undefined) {
      const known = new Set(this.#layoutTargets());
      for (const id of ids) {
        if (!known.has(id)) {
          throw new UrbanClassError(
            'UNKNOWN_ID', `boîte inconnue : ${ id }`, { id });
        }
      }
    }
    if (this.#referencesPending) {
      this.#deferredLayout = { ids: ids === undefined ? null : [ ...ids ] };
      return;
    }
    this.#modify(() => this.#placeAutomatically(ids));
  }

  /** Les ids que le placement automatique range : boîtes et notes. */
  #layoutTargets(): string[] {
    const model = this.#doc?.getModel();
    return model === undefined ? [] : [
      ...model.boxes.map((box) => box.id),
      ...model.notes.map((note) => note.id)
    ];
  }

  /** Place toutes les boîtes (ou `ids`, les autres restant où elles
   * sont) d'après le modèle dessiné, et écrit leurs positions. */
  #placeAutomatically(ids: string[] | undefined): void {
    const doc = this.#doc;
    const model = this.#modelNow();
    if (doc === null || model === null) {
      return;
    }
    const keep = new Map<string, Position>();
    if (ids !== undefined) {
      const subset = new Set(ids);
      for (const id of this.#layoutTargets()) {
        if (!subset.has(id)) {
          const position = doc.positionOf(id);
          if (position !== null) {
            keep.set(id, position);
          }
        }
      }
    }
    const resolved = resolvedPalette(this);
    const { computed } = layoutDiagram(
      model, keep, measure, resolved.fontFamily,
      resolved.fontFamilyMono);
    for (const [ id, position ] of computed) {
      doc.setPosition(id, position);
    }
  }

  // -------------------------------------------------------------------
  // Insertion et retrait (contrat, methodes)
  // -------------------------------------------------------------------

  /** Ajoute une boîte (classe ou entité), placée à `position` si
   * donnée (aimantée sur grid), automatiquement sinon. Rend son id ;
   * en structure=host, null (une demande est émise). */
  insertBox(spec: {
    id: string;
    label?: string;
    position?: { x: number; y: number };
  }): string | null {
    const applied = this.#modify(() => {
      const doc = this.#doc!;
      doc.insertBox(spec.id, spec.label ?? null);
      if (spec.position !== undefined) {
        doc.setPosition(spec.id, this.#snap(spec.position));
      }
    }, {
      action: 'insertBox',
      args: { ...spec },
      run: () => this.insertBox(spec)
    });
    return applied ? spec.id : null;
  }

  /** Ajoute un membre (class) ou un attribut (er) à une boîte, au rang
   * `index` (fin par défaut). Rend l'id du membre. */
  insertMember(
    boxId: string,
    member: { name: string } & Record<string, unknown>,
    index?: number
  ): string | null {
    let id = '';
    const applied = this.#modify(() => {
      if (this.#isReferenced(boxId)) {
        throw new UrbanClassError('REFERENCE_LOCKED',
          `le contenu de ${ boxId } appartient au schéma référencé`,
          { id: boxId });
      }
      id = this.#doc!.insertMember(
        boxId, member as Parameters<
          UrbanClassDocument['insertMember']>[1], index);
    }, {
      action: 'insertMember',
      args: index === undefined
        ? { boxId, member: { ...member } }
        : { boxId, member: { ...member }, index },
      run: () => this.insertMember(boxId, member, index)
    });
    return applied ? id : null;
  }

  /** Ajoute une relation entre deux boîtes existantes — nommées, ou
   * désignées par `{ cle }` (reference.cle d'annexe, unique). Défauts
   * du contrat : association (class), exactly-one → zero-or-more (er).
   * Rend l'id de la relation. */
  insertRelation(spec: {
    from: string | { cle: string };
    to: string | { cle: string };
    type?: ClassRelationType;
    label?: string;
    cardinality?: { from?: string | null; to?: string | null };
    identifying?: boolean;
  }): string | null {
    let id = '';
    const applied = this.#modify(() => {
      id = this.#doc!.insertRelation(spec);
    }, {
      action: 'insertRelation',
      args: { ...spec },
      run: () => this.insertRelation(spec)
    });
    return applied ? id : null;
  }

  /** Ajoute une note (genre class), libre ou rattachée à une boîte.
   * Rend son id. */
  insertNote(spec: {
    for?: string;
    text: string;
    position?: { x: number; y: number };
  }): string | null {
    let id = '';
    const applied = this.#modify(() => {
      const doc = this.#doc!;
      id = doc.insertNote({ for: spec.for, text: spec.text });
      if (spec.position !== undefined) {
        doc.setPosition(id, this.#snap(spec.position));
      }
    }, {
      action: 'insertNote',
      args: { ...spec },
      run: () => this.insertNote(spec)
    });
    return applied ? id : null;
  }

  /** Retire des items — une boîte part avec ses relations et ses
   * notes rattachées, et leurs entrées d'annexe. ATTENTION : sans
   * argument, c'est le remove() du DOM (l'élément se détache de la
   * page), car <urban-class> est un HTMLElement — même règle
   * qu'urban-sequence. */
  remove(ids?: string[]): void {
    if (ids === undefined) {
      super.remove();
      return;
    }
    this.#modify(() => {
      for (const id of ids) {
        this.#assertNotLocked(id);
      }
      this.#doc!.remove(ids);
    }, {
      action: 'remove',
      args: { ids: [ ...ids ] },
      run: () => this.remove(ids)
    });
    const kept = new Set(
      (this.#doc?.getModelItems() ?? []).map((item) => item.id));
    if (this.#selection.some((id) => !kept.has(id))) {
      this.#selection = this.#selection.filter((id) => kept.has(id));
      this.#render();
    }
  }

  /** Sélection programmatique (contrat : select) : un identifiant,
   * ou une liste. Sélectionne comme un clic — émet urban-class-select
   * (sans ouvrir la petite fenêtre) — et amène la sélection dans
   * l'écran sans changer le zoom. Rend false, sans rien changer, si un
   * identifiant est inconnu ou qu'aucun diagramme n'est chargé ; ne
   * modifie jamais le document (lecture seule comprise). */
  select(ids: string | string[]): boolean {
    const list = typeof ids === 'string' ? [ ids ] : ids;
    if (!Array.isArray(list)
      || list.some((id) => typeof id !== 'string')) {
      throw new TypeError(
        'select : un identifiant (chaîne) ou une liste d\'identifiants');
    }
    if (this.#doc === null) {
      return false;
    }
    const known = new Set(this.#itemsNow().map((item) => item.id));
    if (!list.every((id) => known.has(id))) {
      return false;
    }
    const unique = [ ...new Set(list) ];
    this.#setSelection(unique, { emit: true });
    this.#revealSelection();
    return true;
  }

  /** Amène les éléments sélectionnés dans la zone visible, zoom
   * inchangé : le défilement bouge le moins possible. Après le dessin
   * (requestAnimationFrame), le surlignage venant d'être rendu. */
  #revealSelection(): void {
    requestAnimationFrame(() => {
      const shadow = this.shadowRoot;
      const scroller = shadow?.querySelector('.urban-class-scroll');
      if (shadow === null || !(scroller instanceof HTMLElement)
        || this.#selection.length === 0) {
        return;
      }
      let box: { left: number; top: number; right: number;
        bottom: number } | null = null;
      for (const id of this.#selection) {
        const nodes = shadow.querySelectorAll(
          `[data-item-id="${ CSS.escape(id) }"]`);
        for (const node of nodes) {
          const rect = node.getBoundingClientRect();
          if (rect.width === 0 && rect.height === 0) {
            continue;
          }
          box = box === null
            ? { left: rect.left, top: rect.top,
              right: rect.right, bottom: rect.bottom }
            : { left: Math.min(box.left, rect.left),
              top: Math.min(box.top, rect.top),
              right: Math.max(box.right, rect.right),
              bottom: Math.max(box.bottom, rect.bottom) };
        }
      }
      if (box === null) {
        return;
      }
      const view = scroller.getBoundingClientRect();
      const margin = 16;
      const left = view.left + scroller.clientLeft;
      const top = view.top + scroller.clientTop;
      const shift = (start: number, end: number, from: number,
        size: number): number => {
        if (start < from + margin) {
          return start - from - margin;
        }
        if (end > from + size - margin) {
          // plus grand que la zone : le début reste visible
          return Math.min(end - from - size + margin,
            start - from - margin);
        }
        return 0;
      };
      scroller.scrollLeft += shift(box.left, box.right, left,
        scroller.clientWidth);
      scroller.scrollTop += shift(box.top, box.bottom, top,
        scroller.clientHeight);
    });
  }

  /** Recherche par libellé (contrat : search) : rend les boîtes et
   * relations dont le libellé contient le texte (casse, accents et
   * espaces répétés ignorés) — d'abord celles dont le libellé commence
   * par le texte, puis les autres, chaque groupe par ordre alphabétique
   * du libellé puis de l'identifiant ; texte vide : toutes. Avec le
   * délégué search, l'hôte reçoit TOUS les objets et choisit ce qui
   * est rendu. Lecture seule : ni document, ni sélection, ni
   * événement. */
  async search(texte: string): Promise<ObjectMatch[]> {
    if (typeof texte !== 'string') {
      throw new TypeError('search : le texte doit être une chaîne');
    }
    const model = this.#modelNow();
    if (model === null) {
      return [];
    }
    // instantané : candidats et libellés du moment de l'appel
    const objects = searchableObjects(model);
    const { found, others } = splitMatches(objects, texte);
    const delegate = this.#delegates.search;
    if (typeof delegate !== 'function') {
      return found.map(({ id, label }) => ({ id, label }));
    }
    const candidats: SearchCandidate[] = [
      ...found.map(({ id, label, objet }) =>
        ({ id, label, trouve: true, objet })),
      ...others.map(({ id, label, objet }) =>
        ({ id, label, trouve: false, objet }))
    ];
    const kept: unknown = await delegate(texte, candidats);
    if (!Array.isArray(kept)
      || kept.some((id) => typeof id !== 'string')) {
      throw new TypeError(
        'le délégué search doit rendre un tableau de chaînes');
    }
    const byId = new Map(objects.map((object) => [ object.id, object ]));
    const result: ObjectMatch[] = [];
    const seen = new Set<string>();
    for (const id of kept as string[]) {
      const object = byId.get(id);
      if (object !== undefined && !seen.has(id)) {
        seen.add(id);
        result.push({ id, label: object.label });
      }
    }
    return result;
  }

  /** Clic dans le dessin : id de l'élément le plus proche, ou null
   * dans le vide ; Ctrl/Cmd/Maj ajoute ou retire (contrat,
   * comportements.repris_d_urban_sequence). Un clic simple sur un
   * élément propose aussi la petite fenêtre de propriétés. */
  #pick(
    id: string | null,
    additive: boolean,
    at: { clientX: number; clientY: number } | null
  ): void {
    if (this.#suppressClick) {
      this.#suppressClick = false;
      return;
    }
    if (this.#tools !== null) {
      // un clic hors du panneau d'outils le referme
      this.#tools = null;
      this.#render();
    }
    if (id === null) {
      this.#propsWindow = null;
      this.#clearSelection();
      this.#render();
      return;
    }
    let next: string[];
    if (additive) {
      next = this.#selection.includes(id)
        ? this.#selection.filter((other) => other !== id)
        : [ ...this.#selection, id ];
    } else {
      next = [ id ];
    }
    this.#setSelection(next, {
      emit: true,
      windowAt: additive ? undefined : this.#windowPoint(at) ?? undefined
    });
  }

  /** Le coin haut-gauche de la petite fenêtre, en coordonnées
   * contenu, un peu à droite et sous le point cliqué. */
  #windowPoint(
    at: { clientX: number; clientY: number } | null
  ): { x: number; y: number } | null {
    if (at === null) {
      return null;
    }
    const point = this.#diagramPoint(at);
    if (point === null) {
      return null;
    }
    return {
      x: Math.max(4, point.x * this.#zoom + 10),
      y: Math.max(4, point.y * this.#zoom + 10)
    };
  }

  #clearSelection(): void {
    if (this.#selection.length === 0) {
      return;
    }
    this.#setSelection([], { emit: true });
  }

  #setSelection(
    ids: string[],
    options: {
      emit: boolean;
      windowAt?: { x: number; y: number };
    }
  ): void {
    this.#selection = [ ...ids ];
    // annulable : preventDefault() signifie « pas de petite fenêtre
    // intégrée, l'hôte affiche sa grille » (contrat,
    // evenements.urban-class-select)
    let showWindow = !options.emit;
    if (options.emit) {
      showWindow = this.dispatchEvent(new CustomEvent(SELECT_EVENT, {
        detail: {
          items: this.getSelection(),
          apply: (id: string, patch: Record<string, unknown>) =>
            this.update(id, patch)
        },
        cancelable: true,
        bubbles: true,
        composed: true
      }));
    }
    if (ids.length !== 1) {
      this.#propsWindow = null;
    } else if (showWindow && options.windowAt !== undefined) {
      this.#propsWindow = {
        id: ids[0], x: options.windowAt.x, y: options.windowAt.y
      };
    } else if (this.#propsWindow !== null
      && this.#propsWindow.id !== ids[0]) {
      this.#propsWindow = null;
    }
    this.#render();
  }

  getSelection(): Item[] {
    const items = this.#itemsNow();
    return this.#selection
      .map((id) => items.find((item) => item.id === id))
      .filter((item): item is Item => item !== undefined);
  }

  // -------------------------------------------------------------------
  // Export
  // -------------------------------------------------------------------

  /** SVG autonome du dessin, à 100 % (vignette : thème actif, repère
   * des lignes non interprétées compris). */
  async getDiagramSvg(): Promise<string> {
    await this.#whenResolved();
    const layout = this.#layoutNow();
    const model = this.#modelNow();
    if (layout === null || model === null) {
      throw new UrbanClassError(
        'UNSUPPORTED_DIAGRAM', 'aucun diagramme chargé');
    }
    return standaloneSvg(
      model, layout, resolvedPalette(this), this.#unknownCount());
  }

  /** SVG autonome au thème actif, à 100 % (contrat : exportSvg) —
   * polices génériques garanties, sans repères d'édition ; sans le
   * cadre ni le thème par défaut de l'export standard (standard, §7 :
   * comportement distinct de exportDiagram). */
  async exportSvg(): Promise<string> {
    await this.#whenResolved();
    const doc = this.#doc;
    const model = this.#modelNow();
    if (doc === null || model === null) {
      throw new UrbanClassError(
        'UNSUPPORTED_DIAGRAM', 'aucun diagramme chargé');
    }
    return svgDrawing(model, documentPositions(doc),
      resolvedPalette(this)).svg;
  }

  /** Le Mermaid pour un autre outil (contrat : exportMermaid) :
   * `withIds: false` retire les commentaires d'identifiants `%% @…`. */
  exportMermaid(options: { withIds?: boolean } = {}): string {
    const doc = this.#doc;
    if (doc === null) {
      throw new UrbanClassError(
        'UNSUPPORTED_DIAGRAM', 'aucun diagramme chargé');
    }
    return doc.exportMermaid(options.withIds ?? true);
  }

  /** PlantUML du diagramme (contrat : exportPlantUml) — genre class
   * seulement ; genre er ou aucun document : UNSUPPORTED_DIAGRAM. */
  exportPlantUml(): string {
    const doc = this.#doc;
    if (doc === null) {
      throw new UrbanClassError(
        'UNSUPPORTED_DIAGRAM', 'aucun diagramme chargé');
    }
    return plantUmlOfModel(doc.getModel(), doc.getMermaid());
  }

  /**
   * Importe un Mermaid écrit ailleurs (contrat : importMermaid) →
   * `{ warnings }`. Différences avec setSource : l'annexe repart de
   * zéro, les identifiants manquants sont écrits tout de suite (le
   * diagramme importé est considéré comme modifié — l'hôte reçoit un
   * urban-class-change à sauvegarder), l'historique repart de zéro,
   * et le résultat liste ce qui n'est pas éditable au dessin (lignes
   * inconnues conservées). Un texte illisible lève PARSE_ERROR ou
   * UNSUPPORTED_DIAGRAM sans remplacer le diagramme courant.
   */
  importMermaid(text: string): {
    warnings: Array<{ message: string; code?: string; line?: number }>;
  } {
    if (this.readonly) {
      const error = new UrbanClassError(
        'READONLY', 'import demandé alors que readonly');
      this.#emitError({ code: error.code, message: error.message });
      throw error;
    }
    const parsed = parseDiagram(text);
    if (!parsed.ok) {
      this.#emitError({
        code: parsed.error.code,
        message: parsed.error.message,
        line: parsed.error.line
      });
      throw new UrbanClassError(parsed.error.code, parsed.error.message,
        { line: parsed.error.line });
    }
    // lisible : remplacer le document (annexe vide, états remis,
    // historique à zéro — setSource fait déjà tout cela)
    this.setSource({ mermaid: text, extend: emptyExtend() });
    const doc = this.#doc!;
    doc.touch(); // les identifiants manquants s'écrivent tout de suite
    this.#snapshot = doc.getSource(); // l'historique repart d'ici
    this.#emitChange();

    const warnings: Array<{
      message: string; code?: string; line?: number;
    }> = parsed.warnings.map((warning) => ({
      code: warning.code,
      message: warning.message,
      line: warning.line
    }));
    for (const line of unknownLines(doc.getMermaid())) {
      warnings.push({
        message: 'ligne conservée telle quelle, non éditable au '
          + `dessin : « ${ line } »`
      });
    }
    return { warnings };
  }

  /**
   * Convertit un diagramme de classes PlantUML en Mermaid puis le
   * charge (contrat : importPlantUml) → `{ warnings }` — les
   * avertissements PLANTUML_UNSUPPORTED (ligne, motif) suivis de ceux
   * de l'import Mermaid. PLANTUML_PARSE_ERROR ou UNSUPPORTED_DIAGRAM
   * (séquence, entité-relation…) : le diagramme courant n'est pas
   * remplacé.
   */
  importPlantUml(text: string): {
    warnings: Array<{ message: string; code?: string; line?: number }>;
  } {
    if (this.readonly) {
      const error = new UrbanClassError(
        'READONLY', 'import demandé alors que readonly');
      this.#emitError({ code: error.code, message: error.message });
      throw error;
    }
    let converted: ReturnType<typeof fromPlantUml>;
    try {
      converted = fromPlantUml(text);
    } catch (error) {
      if (error instanceof UrbanClassError) {
        this.#emitError({
          code: error.code,
          message: error.message,
          line: error.line
        });
      }
      throw error;
    }
    for (const warning of converted.warnings) {
      this.#emitError({
        code: warning.code,
        message: warning.message,
        line: warning.line
      });
    }
    const result = this.importMermaid(converted.mermaid);
    return { warnings: [ ...converted.warnings, ...result.warnings ] };
  }

  /** Ce que le composant sait exporter (standard d'export urban-*,
   * version 1) : statique — même réponse avant tout chargement, et
   * identique au fichier jumeau export-capabilities.json du paquet. */
  getExportCapabilities(): Promise<ExportCapabilities> {
    return Promise.resolve(exportCapabilities(__URBAN_CLASS_VERSION__));
  }

  /** Export selon le standard urban-* (contrat :
   * import_export.standard) : produit du modèle, jamais du dessin
   * affiché — même résultat élément attaché ou non. */
  exportDiagram(request: ExportRequest): Promise<ExportResult> {
    // les boîtes par référence : l'image montre leur contenu résolu,
    // comme le dessin ; demandé pendant la résolution, l'export
    // l'attend (ticket 3e20ee3d)
    return this.#whenResolved().then(() =>
      runExport(this.#exportSource(), request, {
        palette: resolvedPalette(this)
      }));
  }

  /** La source de l'export standard : le document, ou pourquoi il
   * n'y en a pas. */
  #exportSource(): ExportSource {
    if (this.#doc !== null) {
      return {
        kind: 'document',
        doc: this.#doc,
        drawn: this.#modelNow() ?? undefined
      };
    }
    if (this.#hasSource && this.#sourceError !== null) {
      return {
        kind: 'invalid',
        error: new UrbanClassError(
          this.#sourceError.code, this.#sourceError.message,
          { line: this.#sourceError.line })
      };
    }
    return { kind: 'none' };
  }

  // -------------------------------------------------------------------
  // Événements
  // -------------------------------------------------------------------

  #emitError(detail: ErrorDetail): void {
    this.dispatchEvent(new CustomEvent(ERROR_EVENT, {
      detail, bubbles: true, composed: true
    }));
  }

  #emitChange(): void {
    if (this.#doc === null) {
      return;
    }
    const source = this.#doc.getSource();
    this.dispatchEvent(new CustomEvent(CHANGE_EVENT, {
      detail: source, bubbles: true, composed: true
    }));
  }

  #emitHistory(): void {
    this.dispatchEvent(new CustomEvent(HISTORY_EVENT, {
      detail: { canUndo: this.canUndo, canRedo: this.canRedo },
      bubbles: true,
      composed: true
    }));
  }

  #emitZoom(): void {
    this.dispatchEvent(new CustomEvent(ZOOM_EVENT, {
      detail: { zoom: this.#zoom, mode: this.#zoomMode },
      bubbles: true,
      composed: true
    }));
  }
}
