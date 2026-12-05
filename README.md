# urban-class

Éditeur de diagrammes de **classes** et **entité-relation** en
composant web `<urban-class>`, stocké en **Mermaid pur** (`.mmd`)
plus une annexe `.extend.yaml` (positions, descriptions, références
vers les objets de l'hôte), livré en paquet Python
[`urban-class`](https://pypi.org/project/urban-class/).

Construit sur le modèle d'[`urban-sequence`](https://github.com/gaelgael5/urban-sequence) :
même organisation de dépôt, mêmes standards graphiques (ceux
d'Ossie-studio), même famille d'annexe et de références que
`urban-bpmn` et `urban-dmn`.

## Deux genres, un seul composant

| Genre | En-tête Mermaid | Usage |
|---|---|---|
| `class` | `classDiagram` | classes de code : héritage, attributs typés, méthodes |
| `er` | `erDiagram` | entités de données : attributs PK / FK / UK, cardinalités en pattes de corbeau |

Le genre se lit sur la première instruction du texte. Le moteur de
dessin (boîtes, liens, positions, sélection, zoom, historique) est
commun ; seuls le parseur et le dessin des boîtes et des extrémités
diffèrent.

## Intégration côté hôte

```python
import urban_class
urban_class.mount(app, "/api/class")   # FastAPI / Starlette
```

```html
<link rel="stylesheet" href="/api/class/urban-class.css">
<script type="module" src="/api/class/urban-class.js"></script>

<urban-class></urban-class>
```

```js
const element = document.querySelector('urban-class');
element.setSource({ mermaid, extend });   // extend : objet ou texte YAML
element.addEventListener('urban-class-change', (event) => {
  const { mermaid, extend } = event.detail; // réécriture sans perte
});
```

**La surface publique complète est figée par
[`docs/contrat.yaml`](docs/contrat.yaml)** — propriétés, méthodes,
événements, codes d'erreur, formats stockés. Les types TypeScript du
contrat sont servis sous `/api/class/types/`.

## Formats stockés

- **`.mmd`** : Mermaid pur (`classDiagram` ou `erDiagram`), lisible
  par n'importe quel outil Mermaid. Les relations et notes portent
  leur identifiant dans un commentaire `%% @r-…` / `%% @n-…` sur la
  ligne précédente ; les boîtes sont identifiées par leur nom, les
  membres par `<boîte>#<rang>`.
- **`.extend.yaml`** : ce qui ne rentre pas dans Mermaid — positions
  des boîtes (`items.<id>.position`), descriptions Markdown,
  références vers des objets de l'hôte. Les clés inconnues et les
  entrées orphelines sont conservées.

La réécriture est **sans perte** : commentaires, ordre, indentation
et lignes inconnues du texte d'origine sont conservés ; seules les
lignes modifiées changent.

### Noms de boîtes

Le nom d'une boîte est son identifiant Mermaid : il accepte lettres,
chiffres, `_` et `.` (genre `class`), ou lettres, chiffres, `_` et
`-` (genre `er`). Le libellé affiché, lui, accepte tout
(`class X["Libellé"]`). Un texte libre tapé comme nom (édition sur
place, grille) est converti : chaque séquence de caractères invalides
devient un `_`, et les `_` en bordure sont retirés — `Mon client` →
`Mon_client`. Un nom vide ou déjà pris est refusé. Renommer une boîte
réécrit toutes les lignes qui la citent et déplace ses entrées
d'annexe ; si une ligne non comprise par le parseur cite le nom
(ex. `style`), le renommage est refusé (`RENAME_BLOCKED`) plutôt que
de casser le document.

## Développement

```bash
npm ci          # Node 22
npm run all     # lint + typecheck + build + tests navigateur
```

Voir [`CLAUDE.md`](CLAUDE.md) pour le détail des commandes (smoke
tests, paquet Python, instance de dev `dev-deploy.sh`).

Le site de démonstration est publié par GitHub Pages à chaque poussée
(workflow `pages.yml`). Pages doit avoir été activé une fois sur le
dépôt : Settings → Pages → Source : **GitHub Actions**.

## Publication

La version vit dans `package.json` ; `npm run build:python` la
recopie dans le paquet. Pousser un tag `v<version>` déclenche la
publication PyPI (`publish.yml`, publication de confiance).
