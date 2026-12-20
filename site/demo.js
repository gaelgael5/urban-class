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


/* ------------------------------------------------------------------
 * Grille de propriétés de l'hôte (onglet « Propriétés »), reprise
 * d'urban-sequence. Elle ne lit que la surface du contrat : les
 * Items de urban-class-select et de getSelection(), et modifie par
 * apply(id, patch). Les champs que le composant ne sait pas encore
 * réécrire (libellé d'une boîte, type d'une relation, champs d'un
 * membre) sont montrés en lecture seule.
 * ---------------------------------------------------------------- */

const KIND_LABELS = {
  class: 'Classe',
  entity: 'Entité',
  attribute: 'Attribut',
  method: 'Méthode',
  relation: 'Relation',
  note: 'Note'
};
const TYPE_CLASS_LABELS = {
  inheritance: 'Héritage',
  composition: 'Composition',
  aggregation: 'Agrégation',
  association: 'Association',
  dependency: 'Dépendance',
  realization: 'Réalisation',
  link: 'Lien',
  'link-dashed': 'Lien pointillé'
};
const CARDINALITY_ER_LABELS = {
  'zero-or-one': 'zéro ou un',
  'exactly-one': 'exactement un',
  'zero-or-more': 'zéro ou plus',
  'one-or-more': 'un ou plus'
};
const VISIBILITY_LABELS = {
  '+': '+ public',
  '-': '- privé',
  '#': '# protégé',
  '~': '~ paquet'
};

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

const EMPTY = 'Sélectionnez un élément du diagramme pour afficher '
  + 'ses propriétés.';

function createPropertyGrid(root) {
  let current = null; // { id, signature } ou { diagram: true }
  let committing = false; // modification venue de la grille elle-même
  let apply = null;
  let fields = []; // { control, sync(item) } — valeurs à resynchroniser
  let fieldCount = 0;

  const message = (text) => {
    current = null;
    fields = [];
    root.replaceChildren(el('p', { className: 'grille-vide' }, text));
  };

  const signature = (item) => [
    item.id, item.kind,
    item.members?.length ?? item.attributes?.length ?? 0
  ].join('|');

  const build = (item, editor) => {
    const readOnly = editor.readonly;
    current = { id: item.id, signature: signature(item) };
    fields = [];
    const rows = el('div', { className: 'grille-lignes' });
    const error = el('div', { className: 'grille-erreur' });

    const commit = (patch) => {
      error.textContent = '';
      try {
        apply(item.id, patch);
      } catch (failure) {
        error.textContent = '[' + (failure.code ?? 'erreur') + '] '
          + failure.message;
        refreshValues(editor);
      }
    };
    const row = (label, control) => {
      const id = 'grille-champ-' + (++fieldCount);
      control.id = id;
      rows.append(el('label', { htmlFor: id }, label), control);
      return control;
    };
    const text = (label, read, toPatch, { multiline = false } = {}) => {
      const control = multiline
        ? el('textarea', { rows: 3 })
        : el('input', { type: 'text' });
      control.disabled = readOnly;
      control.value = read(item);
      control.addEventListener('change',
        () => commit(toPatch(control.value)));
      fields.push({ control, sync: (it) => { control.value = read(it); } });
      return row(label, control);
    };
    const fixed = (label, value) =>
      row(label, el('code', { className: 'grille-fixe' }, value));
    // référence vers un objet de l'hôte (clé d'annexe `reference`,
    // mêmes champs qu'urban-sequence) : c'est ainsi que la grille
    // d'Ossie relie une boîte, un membre ou une relation à la carto
    const referenceFields = () => {
      const inputs = {
        cle: el('input', { type: 'text', disabled: readOnly,
          placeholder: 'ex. DS-COMMANDE' }),
        type: el('input', { type: 'text', disabled: readOnly,
          placeholder: 'ex. dataset' }),
        nom: el('input', { type: 'text', disabled: readOnly })
      };
      const read = (it) => it.extend?.reference ?? {};
      const sync = (it) => {
        for (const [ key, input ] of Object.entries(inputs)) {
          if (!input.contains(document.activeElement)) {
            input.value = read(it)[key] ?? '';
          }
        }
      };
      sync(item);
      const commitReference = () => {
        const cle = inputs.cle.value.trim();
        const type = inputs.type.value.trim();
        const nom = inputs.nom.value.trim();
        commit({ extend: { reference: cle === ''
          ? null : (nom === '' ? { cle, type } : { cle, type, nom }) } });
      };
      for (const input of Object.values(inputs)) {
        input.addEventListener('change', commitReference);
      }
      row('Référence (clé)', inputs.cle);
      row('Référence (type)', inputs.type);
      row('Référence (nom)', inputs.nom);
      fields.push({ control: inputs.cle, sync });
    };

    // propriétés affichées d'un objet référencé : les décochées sont
    // exclues du dessin (annexe proprietes_exclues), le document les
    // garde — l'objet peut montrer tout, ou tout sauf une liste
    const exclusionBlock = (members) => {
      if (members.length === 0 || item.extend?.reference === undefined) {
        return null;
      }
      const list = el('div', { className: 'grille-exclusions' });
      const read = (it) => new Set(it.extend?.proprietes_exclues ?? []);
      const commitExclusions = () => {
        const exclues = [ ...list.querySelectorAll('input') ]
          .filter((input) => !input.checked)
          .map((input) => input.dataset.nom);
        commit({ extend: {
          proprietes_exclues: exclues.length === 0 ? null : exclues
        } });
      };
      const excluded = read(item);
      for (const member of members) {
        const box = el('input', { type: 'checkbox', disabled: readOnly,
          checked: !excluded.has(member.name) });
        box.dataset.nom = member.name;
        box.addEventListener('change', commitExclusions);
        list.append(el('label', { className: 'grille-exclusion' },
          box, member.name));
      }
      fields.push({ control: list, sync: (it) => {
        const now = read(it);
        for (const input of list.querySelectorAll('input')) {
          if (!input.contains(document.activeElement)) {
            input.checked = !now.has(input.dataset.nom);
          }
        }
      } });
      return el('div', {},
        el('div', { className: 'grille-sous-titre' },
          'Propriétés affichées (les décochées restent dans le document)'),
        list);
    };
    let extra = null;

    if (item.kind === 'class' || item.kind === 'entity') {
      // le nom est l'identifiant Mermaid : le changer renomme la
      // boîte (update(id, { id }) — relations, notes et annexe
      // suivent ; nom pris → DUPLICATE_ID affiché)
      text('Nom', (it) => it.id, (value) => ({ id: value }));
    } else {
      fixed('Identifiant', item.id);
    }
    if (item.kind === 'class') {
      text('Libellé', (it) => it.label, (value) => ({ label: value }));
      if (item.annotation !== null) {
        fixed('Annotation', '«' + item.annotation + '»');
      }
      if (item.generic !== null) {
        fixed('Générique', '~' + item.generic + '~');
      }
      if (item.namespace !== null) {
        fixed('Espace de noms', item.namespace);
      }
      fixed('Membres', String(item.members.length));
      referenceFields();
      extra = exclusionBlock(item.members);
    } else if (item.kind === 'entity') {
      text('Libellé', (it) => it.label, (value) => ({ label: value }));
      fixed('Attributs', String(item.attributes.length));
      referenceFields();
      extra = exclusionBlock(item.attributes);
    } else if (item.kind === 'attribute' || item.kind === 'method') {
      if (item.visibility !== null && item.visibility !== undefined) {
        fixed('Visibilité',
          VISIBILITY_LABELS[item.visibility] ?? item.visibility);
      }
      fixed('Nom', item.name);
      if (item.type !== null) {
        fixed('Type', item.type);
      }
      if (item.kind === 'method') {
        fixed('Paramètres', item.parameters === ''
          ? '(aucun)' : item.parameters);
      }
      if (item.classifier !== null && item.classifier !== undefined) {
        fixed('Classificateur', item.classifier === 'static'
          ? 'statique ($)' : 'abstrait (*)');
      }
      if (item.keys !== undefined && item.keys.length > 0) {
        fixed('Clés', item.keys.join(', '));
      }
      if (item.comment !== null && item.comment !== undefined) {
        fixed('Commentaire', item.comment);
      }
      referenceFields();
    } else if (item.kind === 'relation') {
      fixed('De', item.from);
      fixed('Vers', item.to);
      if (item.type_class !== undefined) {
        fixed('Type', TYPE_CLASS_LABELS[item.type_class]
          ?? item.type_class);
        const cards = item.cardinality_class ?? {};
        if (cards.from !== null || cards.to !== null) {
          fixed('Cardinalités',
            (cards.from ?? '—') + ' → ' + (cards.to ?? '—'));
        }
      }
      if (item.cardinality_er !== undefined) {
        fixed('Cardinalités',
          CARDINALITY_ER_LABELS[item.cardinality_er.from] + ' → '
          + CARDINALITY_ER_LABELS[item.cardinality_er.to]);
        fixed('Identifiante', item.identifying ? 'oui (—)' : 'non (…)');
      }
      text('Libellé', (it) => it.label, (label) => ({ label }));
      referenceFields();
    } else if (item.kind === 'note') {
      if (item.for !== null) {
        fixed('Pour', item.for);
      }
      text('Texte', (it) => it.text, (value) => ({ text: value }),
        { multiline: true });
    }
    text('Description (Markdown)',
      (it) => it.extend?.description ?? '',
      (value) => ({ extend: { description: value === '' ? null : value } }),
      { multiline: true });

    const children = [
      el('div', { className: 'grille-titre' },
        KIND_LABELS[item.kind] ?? item.kind),
      rows
    ];
    if (extra !== null) {
      children.push(extra);
    }
    root.replaceChildren(...children, error);
  };

  /** Rien n'est sélectionné : propriétés du diagramme entier, ici
   * ses références vers des objets de l'hôte (annexe
   * `diagram.references`), écrites par updateDiagram — c'est le
   * chemin de la grille d'Ossie. */
  const buildDiagram = (editor) => {
    const readOnly = editor.readonly;
    current = { diagram: true };
    fields = [];
    const error = el('div', { className: 'grille-erreur' });
    const list = el('div', { className: 'grille-references' });

    const collect = () => [ ...list.querySelectorAll('.grille-reference') ]
      .map((line) => {
        const [ cle, type, nom ] = [ ...line.querySelectorAll('input') ]
          .map((input) => input.value.trim());
        return nom === '' ? { cle, type } : { cle, type, nom };
      })
      .filter((ref) => ref.cle !== '' || ref.type !== '');
    const commit = () => {
      error.textContent = '';
      const references = collect();
      committing = true; // la grille montre déjà ce qu'elle écrit
      try {
        editor.updateDiagram({ extend: {
          references: references.length === 0 ? null : references } });
      } catch (failure) {
        error.textContent = '[' + (failure.code ?? 'erreur') + '] '
          + failure.message;
      } finally {
        committing = false;
      }
    };
    const addLine = (reference = {}) => {
      const input = (key, label, placeholder) => {
        const control = el('input', { type: 'text', disabled: readOnly,
          placeholder, value: reference[key] ?? '' });
        control.setAttribute('aria-label', label);
        control.addEventListener('change', commit);
        return control;
      };
      const line = el('div', { className: 'grille-reference' },
        input('cle', 'Clé de l’objet', 'clé (ex. DOM-COMMANDE)'),
        input('type', 'Type de l’objet', 'type (ex. domaine)'),
        input('nom', 'Nom de l’objet', 'nom (facultatif)'));
      if (!readOnly) {
        const remove = el('button', { type: 'button',
          title: 'Retirer cette référence' }, '×');
        remove.setAttribute('aria-label', 'Retirer cette référence');
        remove.addEventListener('click', () => {
          line.remove();
          commit();
        });
        line.append(remove);
      }
      list.append(line);
      return line;
    };
    for (const reference of editor.getModel().extend.references ?? []) {
      addLine(reference);
    }
    const children = [
      el('div', { className: 'grille-titre' }, 'Diagramme'),
      el('p', { className: 'grille-vide' }, EMPTY),
      el('div', { className: 'grille-sous-titre' },
        'Objets de l’hôte rattachés'),
      list
    ];
    if (!readOnly) {
      const add = el('button', { type: 'button',
        className: 'grille-ajouter' }, '+ Rattacher un objet');
      add.addEventListener('click',
        () => addLine().querySelector('input').focus());
      children.push(add);
    }
    root.replaceChildren(...children, error);
  };

  const selectedItem = (editor) => (current === null || current.diagram
    ? null
    : editor.getSelection().find((item) => item.id === current.id)
      ?? null);

  /** Valeurs remises à jour sans reconstruire (le champ en cours de
   * saisie garde le focus). */
  const refreshValues = (editor) => {
    const item = selectedItem(editor);
    if (item === null) {
      return;
    }
    for (const { control, sync } of fields) {
      if (!control.contains(document.activeElement)) {
        sync(item);
      }
    }
  };

  message('Chargement…');

  return {
    show(items, applyFn, editor) {
      apply = applyFn;
      if (items.length === 0) {
        buildDiagram(editor);
      } else if (items.length > 1) {
        message(items.length + ' éléments sélectionnés ('
          + items.map((item) => item.id).join(', ')
          + ') — la grille modifie un élément à la fois.');
      } else {
        build(items[0], editor);
      }
    },
    /** Après chaque modification : valeurs à jour, ou reconstruction
     * si la forme de l'élément a changé. */
    refresh(editor) {
      if (current === null) {
        return;
      }
      if (current.diagram) {
        // reconstruite (annulation, autre écrivain…), sauf si la
        // modification vient d'elle ou pendant une saisie
        if (!committing && !root.contains(document.activeElement)) {
          buildDiagram(editor);
        }
        return;
      }
      const item = selectedItem(editor);
      if (item === null) {
        // l'élément a pu être renommé : la sélection du composant
        // suit le nouveau nom, la grille la rejoint
        const selection = editor.getSelection();
        if (selection.length === 1) {
          build(selection[0], editor);
        } else {
          buildDiagram(editor);
        }
      } else if (signature(item) !== current.signature) {
        build(item, editor);
      } else {
        refreshValues(editor);
      }
    },
    /** Après un chargement (setSource) : rien n'est sélectionné. */
    reload(editor) {
      buildDiagram(editor);
    }
  };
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
    <aside class="cadre outils" id="outils">
      <div class="titre">Boîte à outils</div>
      <input id="outils-filtre" type="search" placeholder="Filtrer…"
        aria-label="Filtrer les objets">
      <div class="outils-modes" role="group" aria-label="Mode de dépôt">
        <button id="mode-reference" class="actif"
          title="La boîte ne porte que la référence : le contenu se résout au chargement (schemaResolver), jamais écrit dans le Mermaid">Référence</button>
        <button id="mode-photo"
          title="Les champs du schéma sont copiés dans le document (insertMember)">Photo</button>
      </div>
      <div id="outils-liste" class="outils-liste"></div>
      <p class="aide">Objets de démonstration décrits en
        <strong>JSON Schema</strong>. Glissez un objet dans le
        diagramme (ou double-cliquez). Mode
        <strong>référence</strong> : la boîte pointe le schéma
        (<code>contenu: reference</code> dans l'annexe), le délégué
        <code>schemaResolver</code> fournit le contenu à la volée —
        « Recharger » le re-résout. Mode <strong>photo</strong> : les
        champs sont copiés par <code>insertMember</code>. Survolez une
        boîte : le chevron au coin haut-droit déplie les outils
        injectés (<code>itemTools</code>) — ici « Supprimer du
        diagramme » (<kbd>Ctrl+Z</kbd> ou ↶ annule).</p>
    </aside>
    <section class="cadre colonne" id="colonne-editeur">
      <div class="titre" id="titre-composant">Composant &lt;urban-class&gt;</div>
      <div class="commandes">
        <div class="actions">
          <span class="sep">Exemples :</span>
          <button data-exemple="classes" class="actif">Classes (commande)</button>
          <button data-exemple="datasets"
            title="Style des relations porté par l'annexe (items.<id>.style : couleur, trait, épaisseur) et légende (diagram.legende)">Datasets (ER)</button>
          <button data-exemple="heritage">Héritage (auto)</button>
          <button data-exemple="relations"
            title="Plusieurs relations d'une même classe, trois relations entre les deux mêmes boîtes (livraison, facturation, retour) et leurs cardinalités côte à côte, une relation réflexive, un titre long à côté de l'icône de référence">Relations (auto)</button>
          <button data-exemple="constructions">Constructions</button>
          <label class="bouton">Fichier local…
            <input id="fichier-local" type="file" accept=".mmd,.txt,.puml,.plantuml" hidden>
          </label>
          <button id="recharger"
            title="setSource(getSource()) : recharge le document, les références se re-résolvent">Recharger</button>
          <button id="recentrer"
            title="fit() : ajuste le zoom pour tout voir et recentre le dessin">Recentrer</button>
          <input id="recherche" type="search" list="recherche-resultats"
            placeholder="Rechercher…"
            title="search(texte) → Promise<[{ id, label }]> (boîtes et relations, par libellé) ; choisir un résultat appelle select(id)">
          <datalist id="recherche-resultats"></datalist>
          <label title="Pose le délégué search : il reçoit TOUS les objets (trouve: true ou false, objet = boîte ou relation) et rend les trouvés suivis des boîtes qui leur sont reliées.">
            <input id="recherche-voisins" type="checkbox">
            + voisins (délégué)
          </label>
        </div>
        <div class="actions">
          <label title="Sans preventDefault() sur urban-class-select : la petite fenêtre de propriétés du composant s'affiche au clic (description Markdown comprise). Décochée, la page annule l'événement et montre sa propre grille (chemin Ossie).">
            <input id="fenetre-integree" type="checkbox">
            Fenêtre intégrée
          </label>
          <span class="sep">Vue :</span>
          <button data-view="diagram" class="actif">Dessin</button>
          <button data-view="source">Texte</button>
          <span class="sep">Thème :</span>
          <button data-theme="defaut" class="actif">Défaut</button>
          <button data-theme="ossie">Ossie</button>
          <span class="sep">Télécharger :</span>
          <button id="dl-mmd">.mmd</button>
          <button id="dl-yaml">.extend.yaml</button>
          <button id="dl-puml"
            title="exportDiagram({ format: 'plantuml' }) — classes seulement">.puml</button>
          <button id="dl-svg"
            title="exportDiagram({ format: 'svg' }) — boîtes par référence : contenu résolu compris">.svg</button>
          <button id="dl-png"
            title="exportDiagram({ format: 'png' }) — PNG ×2">.png</button>
        </div>
        <p class="aide">Les positions des boîtes vivent dans l'annexe
          <code>.extend.yaml</code>, jamais dans le Mermaid : une boîte
          sans position est placée automatiquement, une boîte placée ne
          bouge plus. L'onglet Annexe montre les positions s'y écrire.
          Survolez une boîte et tirez sa poignée (ou Alt+appui) vers
          une autre : la démo annule
          <code>urban-class-connect</code> et ouvre une petite fenêtre
          (type, cardinalités) avant d'appeler
          <code>apply(relation)</code>. Double-cliquez une ligne de
          membre pour la réécrire en syntaxe Mermaid
          (<code>+payer(int montant) bool</code>,
          <code>string id PK</code>) ; le <strong>+</strong> sous une
          boîte sélectionnée ajoute des lignes à la suite ;
          <kbd>Alt+↑</kbd> / <kbd>Alt+↓</kbd> réordonne le membre
          sélectionné, <kbd>Suppr</kbd> le retire.</p>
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
        <button type="button" role="tab" id="onglet-proprietes"
          data-onglet="proprietes" aria-selected="true">Propriétés</button>
        <button type="button" role="tab" id="onglet-mermaid"
          data-onglet="mermaid" aria-selected="false">Mermaid</button>
        <button type="button" role="tab" id="onglet-annexe"
          data-onglet="annexe" aria-selected="false">Annexe</button>
        <button type="button" role="tab" id="onglet-modele"
          data-onglet="modele" aria-selected="false">Modèle</button>
        <button type="button" role="tab" id="onglet-hote"
          data-onglet="hote" aria-selected="false">Hôte</button>
      </div>
      <div class="onglet" role="tabpanel" data-panneau="proprietes"
        aria-labelledby="onglet-proprietes">
        <div class="legende">urban-class-select → apply(id, patch)</div>
        <div id="grille" class="grille"></div>
      </div>
      <div class="onglet" role="tabpanel" data-panneau="mermaid"
        aria-labelledby="onglet-mermaid" hidden>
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
      <div class="onglet" role="tabpanel" data-panneau="hote"
        aria-labelledby="onglet-hote" hidden>
        <div class="legende">structure="host" → urban-class-request
          { action, args, apply }</div>
        <label class="hote-mode">
          <input id="structure-hote" type="checkbox">
          Structure tenue par l'hôte
        </label>
        <p class="aide">Cochée, le composant ne change plus lui-même
          la structure : ajouter, renommer, supprimer, éditer un
          membre ou tracer une relation envoie une
          <strong>demande</strong>, listée ci-dessous, et le dessin ne
          bouge pas. Cet hôte factice l'exécute après confirmation
          (<code>detail.apply()</code>) ou la refuse. Déplacer une
          boîte, sélectionner et zoomer restent directs.</p>
        <div id="demandes" class="demandes"></div>
      </div>
    </aside>
  </main>
  <dialog id="relation-dialogue" class="relation-dialogue">
    <form method="dialog">
      <div class="titre" id="relation-titre"></div>
      <div id="relation-champs" class="grille-lignes"></div>
      <div class="actions relation-actions">
        <button value="ok" id="relation-ok">Insérer</button>
        <button value="annuler" formnovalidate>Annuler</button>
      </div>
    </form>
  </dialog>
`;

/** Types de relation du genre class (popup de démo). */
const CLASS_TYPES = [
  [ 'association', 'association (-->)' ],
  [ 'inheritance', 'héritage (--|>)' ],
  [ 'realization', 'réalisation (..|>)' ],
  [ 'composition', 'composition (*--)' ],
  [ 'aggregation', 'agrégation (o--)' ],
  [ 'dependency', 'dépendance (..>)' ],
  [ 'link', 'lien (--)' ],
  [ 'link-dashed', 'lien pointillé (..)' ]
];

/** Cardinalités du genre er (popup de démo). */
const ER_CARDS = [
  [ 'zero-or-more', 'plusieurs (0..n)' ],
  [ 'one-or-more', 'au moins un (1..n)' ],
  [ 'exactly-one', 'exactement un (1)' ],
  [ 'zero-or-one', 'au plus un (0..1)' ]
];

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

  // Tracer un lien d'une boîte à une autre : la démo annule
  // l'événement et demande type / cardinalités / libellé dans une
  // petite fenêtre avant d'appeler apply — chez Ossie, c'est le
  // formulaire de relationship qui joue ce rôle (preventDefault,
  // choix des colonnes, puis écriture du domaine).
  const relationDialog = document.getElementById('relation-dialogue');
  const openRelationDialog = ({ from, to, genre, apply }) => {
    document.getElementById('relation-titre').textContent =
      `Relation ${ from } → ${ to }`;
    const champs = document.getElementById('relation-champs');
    champs.replaceChildren();
    const field = (labelText, control, id) => {
      const label = document.createElement('label');
      label.textContent = labelText;
      label.htmlFor = id;
      control.id = id;
      champs.append(label, control);
      return control;
    };
    const choice = (options, value) => {
      const control = document.createElement('select');
      for (const [ key, text ] of options) {
        const option = document.createElement('option');
        option.value = key;
        option.textContent = text;
        control.append(option);
      }
      control.value = value;
      return control;
    };
    const text = () => {
      const control = document.createElement('input');
      control.type = 'text';
      return control;
    };
    const asLabel = (value) =>
      value.trim() === '' ? undefined : value.trim();
    let read;
    if (genre === 'class') {
      const type = field('Type',
        choice(CLASS_TYPES, 'association'), 'relation-type');
      const libelle = field('Libellé', text(), 'relation-libelle');
      const cardFrom = field(`Cardinalité ${ from }`, text(),
        'relation-card-from');
      const cardTo = field(`Cardinalité ${ to }`, text(),
        'relation-card-to');
      read = () => ({
        type: type.value,
        label: asLabel(libelle.value),
        cardinality: {
          from: asLabel(cardFrom.value) ?? null,
          to: asLabel(cardTo.value) ?? null
        }
      });
    } else {
      // la boîte de départ est le côté « plusieurs » (contrat)
      const cardFrom = field(`Côté ${ from }`,
        choice(ER_CARDS, 'zero-or-more'), 'relation-card-from');
      const cardTo = field(`Côté ${ to }`,
        choice(ER_CARDS, 'exactly-one'), 'relation-card-to');
      const libelle = field('Libellé', text(), 'relation-libelle');
      const identifying = document.createElement('input');
      identifying.type = 'checkbox';
      identifying.checked = true;
      field('Identifiante', identifying, 'relation-identifiante');
      read = () => ({
        cardinality: { from: cardFrom.value, to: cardTo.value },
        label: asLabel(libelle.value),
        identifying: identifying.checked
      });
    }
    relationDialog.onclose = () => {
      relationDialog.onclose = null;
      if (relationDialog.returnValue !== 'ok') {
        say('tracé abandonné : rien n’est inséré');
        return;
      }
      try {
        apply(read());
        say(`relation insérée : ${ from } → ${ to }`
          + ' (urban-class-connect → apply)');
      } catch (error) {
        say(`${ error.code ?? 'erreur' } : ${ error.message }`, true);
      }
    };
    relationDialog.returnValue = '';
    relationDialog.showModal();
  };
  editor.addEventListener('urban-class-connect', (event) => {
    event.preventDefault();
    openRelationDialog(event.detail);
  });

  // délégué du contrat (delegues.schemaResolver), posé une fois :
  // résout la référence d'une boîte « contenu: reference » en JSON
  // Schema — la démo lit ses fichiers, Ossie lira ses datasets
  editor.schemaResolver = async (reference) => {
    const response = await fetch(
      fixturesBase + 'schemas/' + reference.cle + '.json');
    if (!response.ok) {
      throw new Error(`schéma introuvable : ${ reference.cle }`);
    }
    return response.json();
  };
  // le contenu résolu n'est pas une modification du document : il
  // faut rafraîchir l'onglet Modèle quand il arrive
  editor.addEventListener('urban-class-resolved', refreshPanels);

  // outils d'objet injectés (proprietes.itemTools) : le chevron au
  // coin haut-droit d'une boîte déplie ces icônes SVG — la démo n'en
  // pose qu'une (Supprimer), Ossie injectera les siennes
  editor.itemTools = [ {
    name: 'supprimer',
    label: 'Supprimer du diagramme',
    svg: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor"'
      + ' stroke-width="1.5" stroke-linecap="round"'
      + ' stroke-linejoin="round">'
      + '<path d="M3 4.5h10M6.5 4.5V3h3v1.5M5 4.5l.7 8.5h4.6l.7-8.5"/>'
      + '<path d="M6.8 7v4M9.2 7v4"/></svg>'
  } ];
  editor.addEventListener('urban-class-tool', (event) => {
    const { tool, id } = event.detail;
    if (tool !== 'supprimer') {
      return;
    }
    try {
      editor.remove([ id ]);
      say(`« ${ id } » supprimé du diagramme (urban-class-tool) — `
        + 'Ctrl+Z ou ↶ pour annuler');
    } catch (error) {
      say(`${ error.code ?? 'erreur' } : ${ error.message }`, true);
    }
  });

  document.getElementById('recharger').addEventListener('click', () => {
    try {
      editor.setSource(editor.getSource());
      say('document rechargé : les références se re-résolvent');
    } catch {
      say('aucun document à recharger', true);
    }
  });

  document.getElementById('recentrer').addEventListener('click', () => {
    editor.fit();
    say('fit() : zoom ajusté, dessin recentré');
  });

  // Recherche par libellé : search(texte) alimente la liste (id +
  // libellé) ; choisir un résultat appelle select(id).
  const rechercheInput = document.getElementById('recherche');
  const rechercheListe = document.getElementById('recherche-resultats');
  const rechercheVoisins = document.getElementById('recherche-voisins');
  // délégué search (contrat : delegues.search) : l'hôte reprend la
  // main — ici, les trouvés puis les boîtes qui leur sont reliées
  // (les relations parmi les candidats portent from et to)
  const voisins = (texte, candidats) => {
    const trouves = candidats.filter((c) => c.trouve).map((c) => c.id);
    const retenus = new Set(trouves);
    const relie = (id) => candidats.some(({ objet: r }) =>
      r.kind === 'relation'
      && ((r.from === id && retenus.has(r.to))
        || (r.to === id && retenus.has(r.from))));
    const relies = candidats.filter(({ id, objet }) =>
      objet.kind !== 'relation' && !retenus.has(id) && relie(id));
    return [ ...trouves, ...relies.map((c) => c.id) ];
  };
  rechercheVoisins.addEventListener('change', () => {
    editor.delegates = rechercheVoisins.checked
      ? { ...editor.delegates, search: voisins }
      : { ...editor.delegates, search: undefined };
    say(rechercheVoisins.checked
      ? 'délégué search posé : trouvés + boîtes reliées'
      : 'délégué search retiré : recherche du composant');
    rechercheInput.dispatchEvent(new Event('input'));
  });
  let rechercheTour = 0;
  rechercheInput.addEventListener('input', async () => {
    const tour = ++rechercheTour;
    const resultats = await editor.search(rechercheInput.value);
    if (tour !== rechercheTour) {
      return; // une frappe plus récente a déjà relancé la recherche
    }
    rechercheListe.replaceChildren(
      ...resultats.slice(0, 20).map((resultat) => {
        const option = document.createElement('option');
        option.value = resultat.id;
        option.label = resultat.label;
        return option;
      }));
    const exact = resultats.find(
      (resultat) => resultat.id === rechercheInput.value);
    if (exact && editor.select(exact.id)) {
      say(`select('${ exact.id }') : « ${ exact.label } » sélectionné`);
    }
  });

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
    grid.reload(editor);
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
      const plantUml = /\.(puml|plantuml)$/i.test(file.name);
      const text = await file.text();
      try {
        const { warnings } = plantUml
          ? editor.importPlantUml(text)
          : editor.importMermaid(text);
        currentName = file.name.replace(/\.(mmd|txt|puml|plantuml)$/i, '');
        say(`${ file.name } importé`
          + (warnings.length > 0
            ? ` — ${ warnings.length } avertissement(s), voir la console`
            : ''));
        for (const warning of warnings) {
          console.warn('[import]', warning.message);
        }
      } catch (error) {
        say(`import refusé : ${ error.message }`, true);
        return;
      } finally {
        event.target.value = '';
      }
      refreshPanels();
      grid.reload(editor);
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
  // standard d'export urban-* : exportDiagram({ format }) rend le
  // contenu (texte ou octets), le nom de fichier et le type MIME ;
  // chaque avertissement porte un code stable
  const downloadExport = async (format) => {
    try {
      const result = await editor.exportDiagram({ format });
      for (const warning of result.warnings) {
        say(`${ warning.code } : ${ warning.message }`, true);
      }
      download(currentName + '.' + result.filename.split('.').pop(),
        result.content, result.mediaType);
    } catch (error) {
      say(`${ error.code ?? error.name } : ${ error.message }`, true);
    }
  };
  document.getElementById('dl-puml').addEventListener('click',
    () => downloadExport('plantuml'));
  document.getElementById('dl-svg').addEventListener('click',
    () => downloadExport('svg'));
  document.getElementById('dl-png').addEventListener('click',
    () => downloadExport('png'));

  const showTab = (name) => {
    for (const other of app.querySelectorAll('[data-onglet]')) {
      other.setAttribute('aria-selected',
        other.dataset.onglet === name ? 'true' : 'false');
    }
    for (const panel of app.querySelectorAll('[data-panneau]')) {
      panel.hidden = panel.dataset.panneau !== name;
    }
  };
  for (const tab of app.querySelectorAll('[data-onglet]')) {
    tab.addEventListener('click', () => showTab(tab.dataset.onglet));
  }

  // Onglet « Hôte » : structure tenue par l'hôte (structure="host").
  // Chaque modification de structure arrive en urban-class-request ;
  // cet hôte factice la montre et l'exécute après confirmation par
  // detail.apply() (Ossie, lui, l'exécute sur son domaine puis
  // recharge le texte par setSource).
  const demandes = document.getElementById('demandes');
  document.getElementById('structure-hote').addEventListener('change',
    (event) => {
      editor.structure = event.target.checked ? 'host' : 'component';
      say(`structure = "${ editor.structure }"`);
    });
  editor.addEventListener('urban-class-request', (event) => {
    const { action, args, apply } = event.detail;
    const card = document.createElement('div');
    card.className = 'demande';
    const title = document.createElement('div');
    title.className = 'demande-titre';
    title.textContent = action;
    const body = document.createElement('pre');
    body.textContent = JSON.stringify(args, null, 2);
    const buttons = document.createElement('div');
    buttons.className = 'actions';
    const accept = document.createElement('button');
    accept.textContent = 'Appliquer';
    const refuse = document.createElement('button');
    refuse.textContent = 'Refuser';
    buttons.append(accept, refuse);
    card.append(title, body, buttons);
    demandes.prepend(card);
    showTab('hote');
    accept.addEventListener('click', () => {
      card.remove();
      try {
        apply();
        say(`${ action } appliquée par l'hôte (apply)`);
      } catch (error) {
        say(`${ action } : ${ error.code ?? error.name } — ${
          error.message }`, true);
      }
    });
    refuse.addEventListener('click', () => {
      card.remove();
      say(`${ action } refusée par l'hôte : rien ne change`);
    });
  });

  // Grille de propriétés de l'HÔTE, dans l'onglet « Propriétés » :
  // la page appelle preventDefault() sur urban-class-select et
  // modifie par apply() — c'est le chemin de la property grid
  // d'Ossie.
  const grid = createPropertyGrid(document.getElementById('grille'));
  const integree = document.getElementById('fenetre-integree');
  editor.addEventListener('urban-class-select', (event) => {
    if (integree.checked) {
      // pas de preventDefault : la petite fenêtre de propriétés du
      // composant s'affiche au clic ; la grille suit quand même
      grid.show(event.detail.items, event.detail.apply, editor);
      return;
    }
    event.preventDefault();
    grid.show(event.detail.items, event.detail.apply, editor);
    if (event.detail.items.length > 0) {
      showTab('proprietes');
    }
  });
  editor.addEventListener('urban-class-change', () => {
    grid.refresh(editor);
  });
  // le contenu résolu change la forme d'une boîte référencée : la
  // grille se reconstruit à son arrivée
  editor.addEventListener('urban-class-resolved', () => {
    grid.refresh(editor);
  });

  // ------------------------------------------------------------------
  // Boîte à outils (démo seulement) : des objets décrits en JSON
  // Schema (site/public/schemas/), filtrables, à glisser dans le
  // diagramme. Le dépôt n'utilise que le contrat : insertBox +
  // insertMember, puis update(id, { extend: { reference } }) pour
  // garder le schéma d'origine en référence d'annexe.
  // ------------------------------------------------------------------

  /** `type`/`format` JSON Schema → type affiché dans le diagramme. */
  const schemaTypeOf = (property = {}) => {
    if (property.format === 'date') {
      return 'date';
    }
    if (property.format === 'date-time') {
      return 'datetime';
    }
    if (property.format === 'uuid') {
      return 'uuid';
    }
    return { integer: 'int', number: 'decimal', boolean: 'bool',
      string: 'string', array: 'list', object: 'object'
    }[property.type] ?? 'string';
  };

  /** Nom Mermaid d'une boîte selon le genre : PascalCase (class) ou
   * MAJUSCULES_SOULIGNÉES (er), sans accents. */
  const boxNameOf = (title, genre) => {
    const words = title.normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .split(/[^A-Za-z0-9]+/)
      .filter((word) => word !== '');
    return genre === 'er'
      ? words.join('_').toUpperCase()
      : words.map((word) =>
        word[0].toUpperCase() + word.slice(1)).join('');
  };

  /** Mode de dépôt : « reference » (le contenu vit dans le schéma,
   * résolu au chargement) ou « photo » (champs copiés). */
  let modeOutils = 'reference';

  const insertFromSchema = (schema, fichier) => {
    const genre = editor.getModel().genre;
    const id = boxNameOf(schema.title ?? 'Objet', genre);
    try {
      editor.insertBox({ id, label: schema.title });
    } catch (failure) {
      if (failure.code === 'DUPLICATE_ID') {
        say(`« ${ schema.title } » est déjà dans le diagramme (${ id })`);
        // select émet urban-class-select : la grille suit
        editor.select([ id ]);
        showTab('proprietes');
        return;
      }
      throw failure;
    }
    if (modeOutils === 'reference') {
      // la boîte ne porte que la référence (contenu: reference) :
      // le Mermaid reste sans attributs, le délégué schemaResolver
      // fournit le contenu à la volée
      editor.update(id, { extend: {
        contenu: 'reference',
        reference: { cle: fichier, type: 'json-schema',
          nom: schema.title }
      } });
    } else {
      for (const [ name, property ] of
        Object.entries(schema.properties ?? {})) {
        if (genre === 'er') {
          editor.insertMember(id, {
            kind: 'attribute',
            type: schemaTypeOf(property),
            name,
            keys: property['x-keys'] ?? [],
            comment: property.description ?? null
          });
        } else {
          editor.insertMember(id, {
            kind: 'attribute',
            visibility: '+',
            name,
            type: schemaTypeOf(property)
          });
        }
      }
      // le schéma d'origine reste accroché à la boîte (annexe
      // `reference` du contrat) — c'est la clé que l'hôte exploitera
      editor.update(id, { extend: { reference: {
        cle: schema.$id ?? schema.title, type: 'json-schema',
        nom: schema.title
      } } });
    }
    editor.select([ id ]);
    showTab('proprietes');
    say(modeOutils === 'reference'
      ? `« ${ schema.title } » inséré en référence`
        + ' (contenu résolu au chargement)'
      : `« ${ schema.title } » inséré (${
        Object.keys(schema.properties ?? {}).length } champs copiés)`);
  };

  for (const mode of [ 'reference', 'photo' ]) {
    document.getElementById('mode-' + mode)
      .addEventListener('click', () => {
        modeOutils = mode;
        document.getElementById('mode-reference').classList
          .toggle('actif', mode === 'reference');
        document.getElementById('mode-photo').classList
          .toggle('actif', mode === 'photo');
      });
  }

  const outilsListe = document.getElementById('outils-liste');
  const outilsFiltre = document.getElementById('outils-filtre');
  const schemas = new Map();

  const renderOutils = () => {
    const filtre = outilsFiltre.value.trim().toLowerCase();
    outilsListe.replaceChildren();
    for (const [ name, schema ] of schemas) {
      const champs = Object.keys(schema.properties ?? {});
      const matiere = (schema.title + ' ' + champs.join(' '))
        .toLowerCase();
      if (filtre !== '' && !matiere.includes(filtre)) {
        continue;
      }
      const item = el('div', {
        className: 'outil', draggable: true,
        title: schema.description ?? ''
      },
      el('div', { className: 'outil-nom' }, schema.title),
      el('div', { className: 'outil-champs' }, champs.join(', ')));
      item.dataset.outil = name;
      item.addEventListener('dragstart', (event) => {
        event.dataTransfer.setData('text/plain', name);
        event.dataTransfer.effectAllowed = 'copy';
      });
      item.addEventListener('dblclick',
        () => insertFromSchema(schema, name));
      outilsListe.append(item);
    }
    if (outilsListe.children.length === 0) {
      outilsListe.append(el('p', { className: 'grille-vide' },
        'Aucun objet ne correspond au filtre.'));
    }
  };

  outilsFiltre.addEventListener('input', renderOutils);

  editor.addEventListener('dragover', (event) => {
    if (event.dataTransfer?.types.includes('text/plain')) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    }
  });
  editor.addEventListener('drop', (event) => {
    const name = event.dataTransfer?.getData('text/plain');
    const schema = schemas.get(name);
    if (schema === undefined) {
      return;
    }
    event.preventDefault();
    insertFromSchema(schema, name);
  });

  (async () => {
    try {
      const index = await fetch(fixturesBase + 'schemas/index.json');
      if (!index.ok) {
        return;
      }
      for (const name of await index.json()) {
        const response = await fetch(
          fixturesBase + 'schemas/' + name + '.json');
        if (response.ok) {
          schemas.set(name, await response.json());
        }
      }
      renderOutils();
    } catch {
      outilsListe.replaceChildren(el('p', { className: 'grille-vide' },
        'Objets de démonstration indisponibles.'));
    }
  })();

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
