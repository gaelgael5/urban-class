import * as React from 'react';
import { createRoot, type Root } from 'react-dom/client';

/**
 * `<urban-class>` — éditeur de diagrammes de classes et
 * entité-relation stockés en Mermaid pur (`.mmd`) plus une annexe
 * `.extend.yaml`.
 *
 * La surface publique est figée par `docs/contrat.yaml`. À ce stade
 * (ticket « Squelette du dépôt »), l'élément n'affiche qu'un texte
 * d'attente : le rendu arrive avec le ticket « Rendu SVG du
 * diagramme de classes ».
 */

const STYLE = `
:host, .urban-class-root {
  display: block;
  height: 100%;
}
.urban-class-waiting {
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: center;
  justify-content: center;
  min-height: 120px;
  height: 100%;
  font-family: var(--urban-class-font-family,
    system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif);
  color: var(--urban-class-muted, #64727b);
  text-align: center;
  padding: 16px;
  box-sizing: border-box;
}
.urban-class-waiting strong {
  color: var(--urban-class-text, #13232e);
}
.urban-class-waiting code {
  font-family: var(--urban-class-font-family-mono,
    ui-monospace, 'SF Mono', Menlo, Consolas, monospace);
}
`;

function Waiting(): React.JSX.Element {
  return (
    <div className="urban-class-waiting">
      <strong>&lt;urban-class&gt;</strong>
      <span>
        Éditeur de diagrammes de classes et entité-relation — chargez
        un diagramme avec
        <code> setSource(&#123; mermaid &#125;)</code>.
      </span>
    </div>
  );
}

export class UrbanClassElement extends HTMLElement {
  static readonly observedAttributes = [
    'view', 'readonly', 'toolbox', 'structure', 'grid', 'undo-depth',
    'zoom'
  ];

  #container: HTMLDivElement;
  #root: Root | null = null;

  constructor() {
    super();
    const shadow = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = STYLE;
    shadow.appendChild(style);
    this.#container = document.createElement('div');
    this.#container.className = 'urban-class-root';
    shadow.appendChild(this.#container);
  }

  connectedCallback(): void {
    if (this.#root === null) {
      this.#root = createRoot(this.#container);
    }
    this.#render();
  }

  disconnectedCallback(): void {
    // le root React survit à un détachement / rattachement
  }

  attributeChangedCallback(): void {
    this.#render();
  }

  #render(): void {
    this.#root?.render(<Waiting />);
  }
}
