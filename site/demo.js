/**
 * Logique du site de démonstration, partagée entre la page statique
 * (GitHub Pages, site/main.ts) et la livraison FastAPI
 * (demo/index.html). `wire(mod, { fixturesBase })` construit la page
 * dans `#app` et branche le composant — la page n'a aucune autre
 * logique.
 */

/** Sérialisation YAML minimale de l'annexe (objet du contrat) :
 * uniquement des objets, tableaux, chaînes et nombres ; les
 * scalaires s'écrivent en JSON (sous-ensemble de YAML). Ordre :
 * version, diagram, items, puis le reste. */
function extendToYaml(extend) {
  const lines = [];
  const writeValue = (value, indent, key) => {
    if (Array.isArray(value)) {
      if (value.length === 0) {
        lines.push(indent + key + ': []');
        return;
      }
      lines.push(indent + key + ':');
      for (const item of value) {
        if (typeof item === 'object' && item !== null) {
          const entries = Object.entries(item);
          if (entries.length === 0) {
            lines.push(indent + '  - {}');
            continue;
          }
          const [ first, ...rest ] = entries;
          lines.push(indent + '  - ' + first[0] + ': '
            + JSON.stringify(first[1]));
          for (const [ k, v ] of rest) {
            writeValue(v, indent + '    ', k);
          }
        } else {
          lines.push(indent + '  - ' + JSON.stringify(item));
        }
      }
      return;
    }
    if (typeof value === 'object' && value !== null) {
      const entries = Object.entries(value);
      if (entries.length === 0) {
        lines.push(indent + key + ': {}');
        return;
      }
      lines.push(indent + key + ':');
      for (const [ k, v ] of entries) {
        writeValue(v, indent + '  ', k);
      }
      return;
    }
    if (typeof value === 'string' && /^[A-Za-z0-9 _.\-/]*$/.test(value)
      && value !== '') {
      lines.push(indent + key + ': ' + value);
      return;
    }
    lines.push(indent + key + ': ' + JSON.stringify(value));
  };
  lines.push('version: ' + (extend.version ?? 1));
  const { version, diagram, items, ...rest } = extend;
  void version;
  if (diagram !== undefined) {
    writeValue(diagram, '', 'diagram');
  }
  writeValue(items ?? {}, '', 'items');
  for (const [ key, value ] of Object.entries(rest)) {
    writeValue(value, '', key);
  }
  return lines.join('\n') + '\n';
}

const PAGE = `
  <header>
    <h1>urban-class</h1>
    <p class="note">Éditeur de diagrammes de <strong>classes</strong>
      (<code>classDiagram</code>) et
      <strong>entité-relation</strong> (<code>erDiagram</code>)
      stockés en Mermaid pur (<code>.mmd</code>) + annexe
      <code>.extend.yaml</code> (positions). Parseur, réécriture
      <strong>sans perte</strong>, rendu SVG maison et vue source en
      place.</p>
  </header>
  <main id="espace">
    <section class="cadre colonne" id="colonne-editeur">
      <div class="titre" id="titre-composant">Composant &lt;urban-class&gt;</div>
      <div class="commandes">
        <div class="actions">
          <span class="sep">Exemples :</span>
          <button data-exemple="classes" class="actif">Classes (commande)</button>
          <button data-exemple="datasets">Datasets (ER)</button>
          <button data-exemple="heritage">Héritage (auto)</button>
          <button data-exemple="constructions">Constructions</button>
          <label class="bouton">Fichier local…
            <input id="fichier-local" type="file" accept=".mmd,.txt" hidden>
          </label>
        </div>
        <div class="actions">
          <span class="sep">Vue :</span>
          <button data-view="diagram" class="actif">Dessin</button>
          <button data-view="source">Texte</button>
          <span class="sep">Thème :</span>
          <button data-theme="defaut" class="actif">Défaut</button>
          <button data-theme="ossie">Ossie</button>
          <span class="sep">Télécharger :</span>
          <button id="dl-mmd">.mmd</button>
          <button id="dl-yaml">.extend.yaml</button>
          <button id="dl-svg" title="exportSvg()">.svg</button>
        </div>
        <p class="aide">Les positions des boîtes vivent dans l'annexe
          <code>.extend.yaml</code>, jamais dans le Mermaid : une boîte
          sans position est placée automatiquement, une boîte placée ne
          bouge plus. L'onglet Annexe montre les positions s'y écrire.</p>
        <div id="messages" class="messages" aria-live="polite"></div>
      </div>
      <urban-class id="editeur"></urban-class>
    </section>
    <div class="separateur" id="separateur" role="separator"
      aria-orientation="vertical" tabindex="0"
      title="Glisser pour redimensionner (double-clic : réinitialiser)"
      aria-label="Largeur du composant"></div>
    <aside class="cadre sources panneau">
      <div class="onglets" role="tablist">
        <button type="button" role="tab" id="onglet-mermaid"
          data-onglet="mermaid" aria-selected="true">Mermaid</button>
        <button type="button" role="tab" id="onglet-annexe"
          data-onglet="annexe" aria-selected="false">Annexe</button>
        <button type="button" role="tab" id="onglet-modele"
          data-onglet="modele" aria-selected="false">Modèle</button>
      </div>
      <div class="onglet" role="tabpanel" data-panneau="mermaid"
        aria-labelledby="onglet-mermaid">
        <div class="legende">getSource().mermaid — réécriture sans perte</div>
        <pre id="source-mermaid"></pre>
      </div>
      <div class="onglet" role="tabpanel" data-panneau="annexe"
        aria-labelledby="onglet-annexe" hidden>
        <div class="legende">getSource().extend — .extend.yaml (positions)</div>
        <pre id="source-annexe"></pre>
      </div>
      <div class="onglet" role="tabpanel" data-panneau="modele"
        aria-labelledby="onglet-modele" hidden>
        <div class="legende">getModel()</div>
        <pre id="modele"></pre>
      </div>
    </aside>
  </main>
`;

/** Thème « Ossie » : valeurs des tokens d'Ossie-studio, posées sur
 * l'élément par les variables --urban-class-* du contrat. */
const OSSIE_THEME = {
  '--urban-class-font-family': "'IBM Plex Sans', system-ui, sans-serif",
  '--urban-class-font-family-mono': "'IBM Plex Mono', ui-monospace, monospace",
  '--urban-class-text': '#1a2b3c',
  '--urban-class-muted': '#5c6f7f',
  '--urban-class-accent': '#0f5c55',
  '--urban-class-surface': '#fbfcfc',
  '--urban-class-border': '#aebfc7',
  '--urban-class-note-background': '#f6f1dc',
  '--urban-class-note-border': '#cdbd82'
};

export function wire(mod, { fixturesBase = './' } = {}) {
  const app = document.getElementById('app') ?? document.body;
  app.innerHTML = PAGE;

  const editor = document.getElementById('editeur');
  const messages = document.getElementById('messages');
  const mermaidPanel = document.getElementById('source-mermaid');
  const annexePanel = document.getElementById('source-annexe');
  const modelePanel = document.getElementById('modele');

  let currentName = 'classes';

  const say = (text, isError) => {
    const line = document.createElement('div');
    line.className = isError ? 'message erreur' : 'message';
    line.textContent = text;
    messages.prepend(line);
    while (messages.children.length > 4) {
      messages.lastChild.remove();
    }
  };

  const refreshPanels = () => {
    try {
      const source = editor.getSource();
      mermaidPanel.textContent = source.mermaid;
      annexePanel.textContent = extendToYaml(source.extend);
      modelePanel.textContent = JSON.stringify(editor.getModel(), null, 2);
    } catch {
      // pas encore de document chargé
    }
  };

  editor.addEventListener('urban-class-change', refreshPanels);
  editor.addEventListener('urban-class-error', (event) => {
    const { code, message, line } = event.detail;
    const where = line !== undefined ? ` (ligne ${ line })` : '';
    say(`${ code }${ where } : ${ message }`, true);
  });

  const fetchText = async (name) => {
    const response = await fetch(fixturesBase + name);
    if (!response.ok) {
      return null;
    }
    return response.text();
  };

  const loadExample = async (name) => {
    const mermaid = await fetchText(name + '.mmd');
    if (mermaid === null) {
      say(`exemple introuvable : ${ name }.mmd`, true);
      return;
    }
    const extend = await fetchText(name + '.extend.yaml');
    currentName = name;
    editor.setSource({ mermaid, extend: extend ?? undefined });
    refreshPanels();
  };

  for (const button of app.querySelectorAll('[data-exemple]')) {
    button.addEventListener('click', () => {
      for (const other of app.querySelectorAll('[data-exemple]')) {
        other.classList.toggle('actif', other === button);
      }
      loadExample(button.dataset.exemple);
    });
  }

  document.getElementById('fichier-local')
    .addEventListener('change', async (event) => {
      const file = event.target.files?.[0];
      if (file === undefined) {
        return;
      }
      currentName = file.name.replace(/\.(mmd|txt)$/, '');
      editor.setSource({ mermaid: await file.text() });
      refreshPanels();
    });

  for (const button of app.querySelectorAll('[data-view]')) {
    button.addEventListener('click', () => {
      for (const other of app.querySelectorAll('[data-view]')) {
        other.classList.toggle('actif', other === button);
      }
      editor.view = button.dataset.view;
    });
  }

  for (const button of app.querySelectorAll('[data-theme]')) {
    button.addEventListener('click', () => {
      for (const other of app.querySelectorAll('[data-theme]')) {
        other.classList.toggle('actif', other === button);
      }
      const ossie = button.dataset.theme === 'ossie';
      for (const [ name, value ] of Object.entries(OSSIE_THEME)) {
        if (ossie) {
          editor.style.setProperty(name, value);
        } else {
          editor.style.removeProperty(name);
        }
      }
    });
  }

  const download = (name, text, type) => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([ text ], { type }));
    link.download = name;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  document.getElementById('dl-mmd').addEventListener('click', () => {
    download(currentName + '.mmd',
      editor.getSource().mermaid, 'text/plain');
  });
  document.getElementById('dl-yaml').addEventListener('click', () => {
    download(currentName + '.extend.yaml',
      extendToYaml(editor.getSource().extend), 'text/yaml');
  });
  document.getElementById('dl-svg').addEventListener('click', async () => {
    download(currentName + '.svg',
      await editor.exportSvg(), 'image/svg+xml');
  });

  for (const tab of app.querySelectorAll('[data-onglet]')) {
    tab.addEventListener('click', () => {
      for (const other of app.querySelectorAll('[data-onglet]')) {
        other.setAttribute('aria-selected',
          other === tab ? 'true' : 'false');
      }
      for (const panel of app.querySelectorAll('[data-panneau]')) {
        panel.hidden = panel.dataset.panneau !== tab.dataset.onglet;
      }
    });
  }

  // barre de séparation : glisser (ou flèches) pour répartir la
  // largeur entre le composant et le panneau ; double-clic remet la
  // répartition par défaut (flex 3 / 2)
  const colonne = document.getElementById('colonne-editeur');
  const separateur = document.getElementById('separateur');
  const panneau = app.querySelector('.panneau');
  const MIN_LARGEUR = 260;

  const poserLargeur = (largeur) => {
    // la somme des deux blocs est constante pendant le glissement
    const disponible = colonne.getBoundingClientRect().width
      + panneau.getBoundingClientRect().width;
    const bornee = Math.min(disponible - MIN_LARGEUR,
      Math.max(MIN_LARGEUR, largeur));
    colonne.style.flex = `0 0 ${ bornee }px`;
    panneau.style.flex = '1 1 0';
    panneau.style.maxWidth = 'none';
    separateur.setAttribute('aria-valuenow',
      String(Math.round((bornee / disponible) * 100)));
  };

  separateur.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    separateur.setPointerCapture(event.pointerId);
    const depart = event.clientX;
    const largeurDepart = colonne.getBoundingClientRect().width;
    const bouger = (move) => {
      poserLargeur(largeurDepart + (move.clientX - depart));
    };
    const lacher = () => {
      separateur.removeEventListener('pointermove', bouger);
      separateur.removeEventListener('pointerup', lacher);
      separateur.removeEventListener('pointercancel', lacher);
    };
    separateur.addEventListener('pointermove', bouger);
    separateur.addEventListener('pointerup', lacher);
    separateur.addEventListener('pointercancel', lacher);
  });

  separateur.addEventListener('keydown', (event) => {
    const pas = event.key === 'ArrowLeft' ? -24
      : event.key === 'ArrowRight' ? 24 : 0;
    if (pas !== 0) {
      event.preventDefault();
      poserLargeur(colonne.getBoundingClientRect().width + pas);
    }
  });

  separateur.addEventListener('dblclick', () => {
    colonne.style.flex = '';
    panneau.style.flex = '';
    panneau.style.maxWidth = '';
    separateur.removeAttribute('aria-valuenow');
  });

  loadExample('classes');
  // expose pour les tests du site
  window.__urbanClassDemo = { editor, refreshPanels, mod };
}
