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

## Recherche et sélection

`search(texte)` rend une promesse de `[{ id, label }]` : les boîtes
et les relations dont le **libellé** contient le texte (casse,
accents et espaces répétés ignorés). D'abord les libellés qui
commencent par le texte, puis les autres, chacun par ordre
alphabétique. Un texte vide rend tout. `select(id)` sélectionne
l'objet comme un clic (événement `urban-class-select`), l'amène dans
l'écran sans changer le zoom, et rend `false` si l'id est inconnu.

```js
const [ premier ] = await element.search('client');
if (premier) element.select(premier.id);
```

Le **délégué `search`** (même contrat que les autres composants
urban-*) laisse l'hôte décider du résultat. Il reçoit **tous** les
objets du diagramme : `{ id, label, trouve, objet }`, où `trouve`
est le verdict du composant et `objet` la boîte ou la relation du
modèle (une relation porte `from` et `to`, chaque objet son `extend`).
Il rend les `id` à garder, dans l'ordre voulu. Exemple : les boîtes
trouvées qui sont reliées à une boîte dont le responsable est X (clé
`responsable` posée par l'hôte dans l'annexe) :

```js
element.delegates = {
  search(texte, candidats) {
    const parId = new Map(candidats.map((c) => [ c.id, c.objet ]));
    const responsableX = (id) => parId.get(id)?.extend?.responsable === 'X';
    const relieAX = (id) => candidats.some(({ objet: r }) =>
      r.kind === 'relation'
      && ((r.from === id && responsableX(r.to))
        || (r.to === id && responsableX(r.from))));
    return candidats
      .filter((c) => c.trouve && relieAX(c.id))
      .map((c) => c.id);
  }
};
```

Le délégué peut être asynchrone (aller chercher les données de
l'hôte, par exemple via `objet.extend.reference.cle`). S'il rejette,
`search` rejette avec la même erreur ; s'il ne rend pas un tableau de
chaînes, `search` rejette une `TypeError`. Les règles complètes sont
dans [`docs/contrat.yaml`](docs/contrat.yaml) (`delegues.search`).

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

## Import PlantUML

`importPlantUml(text)` (ou la fonction pure `fromPlantUml(text)`)
convertit un **diagramme de classes** PlantUML en `classDiagram`
Mermaid. Un PlantUML d'un autre genre (séquence, entité-relation…)
est refusé (`UNSUPPORTED_DIAGRAM`), un texte cassé aussi
(`PLANTUML_PARSE_ERROR`) ; dans les deux cas le diagramme courant
n'est pas remplacé. **Aucune perte silencieuse** : chaque ligne non
convertie produit un avertissement `PLANTUML_UNSUPPORTED` avec sa
ligne et son motif.

| PlantUML | Mermaid |
|---|---|
| `class` / `abstract class` / `interface` / `enum` / `annotation` | `class` + annotation `<<abstract>>`, `<<interface>>`, `<<enumeration>>`, `<<annotation>>` |
| stéréotype `<<service>>` | annotation (une seule par classe ; les suivantes sont signalées) |
| `class "Libellé" as Id` | `class Id["Libellé"]` |
| générique `class Cache<K, V>` | `class Cache~K, V~` (aussi dans les types : `List<int>` → `List~int~`) |
| `class X extends Y` / `implements A,B` | relations `X --|> Y` / `X ..|> A` + `X ..|> B` |
| membres `+nom : type`, `{static}`, `{abstract}` | `+type nom`, classificateurs `$` / `*` |
| membres style Java (`TestReport run(Task);`, `public`, `private static`…) | type de retour après la signature, visibilités traduites (`;`, initialiseurs `= …` et `throws …` retirés, signalés) |
| flèches (`<\|--`, `*--`, `o--`, `-->`, `..>`, `..\|>`, `--`, `..`, formes inversées) | les mêmes ; couleur `-[#red]->` et direction `-up->` retirées |
| cardinalités `"1" --> "0..*"` et libellé `: texte` | les mêmes (chevron d'orientation du libellé retiré) |
| `package` / `namespace` (un niveau) | `namespace` ; relations et notes remontées à la racine |
| `note right of X : …`, `note "…" as N`, blocs `… end note` | `note for X "…"`, `note "…"` (multi-lignes joint par `<br/>`) |
| commentaires `' …` (dont les identifiants `' @…` d'un export) | `%% …` (les identifiants redeviennent des identifiants) |
| `left to right direction` | `direction LR` |
| `skinparam`, `hide` / `show`, `title`, `!…`, `scale`, séparateurs `--` de compartiments… | ignorés avec avertissement |

L'aller-retour est garanti : import PlantUML → `exportPlantUml()` →
import redonne le même modèle, identifiants compris (testé sur un
corpus réel).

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
