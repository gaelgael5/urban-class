# Changelog

Toutes les évolutions notables de ce dépôt, les plus récentes en
premier. Le composant suit le contrat `docs/contrat.yaml` (semver :
une rupture du contrat est une version majeure).

## [Unreleased]

### Parseurs classDiagram et erDiagram, réécriture sans perte
(tickets « Parseur classDiagram » et « Parseur erDiagram »)

- Parseur CST des deux genres : chaque ligne d'origine est conservée
  (`raw`), la réécriture sans modification rend exactement le texte
  d'entrée — 16 fixtures `class/` et 11 fixtures `er/` en roundtrip,
  CRLF, indentation irrégulière et fin de fichier compris.
- Genre class : `class X` (bloc, libellé `["…"]`, générique `~T~`),
  membres (visibilités `+ - # ~`, classificateurs `$` statique et
  `*` abstrait, types de retour), membres en ligne `X : …`,
  annotations `<<…>>` (dans le bloc ou à part), `namespace`, les 8
  relations du contrat avec cardinalités et libellé, `note` /
  `note for`, `direction`, commentaires.
- Genre er : entités (bloc d'attributs `type nom PK, FK "commentaire"`,
  alias `e["Libellé"]` et `e[Libellé]`), relations en notation
  symbolique et textuelle (la forme d'origine est conservée à la
  réécriture), identifiante `--` / non identifiante `..`.
- Orientation canonique des relations class : héritage et réalisation
  de l'enfant vers le parent (triangle côté `to`), association et
  dépendance de la source vers la cible, composition et agrégation du
  tout (losange, `from`) vers la partie.
- Identifiants stables : boîtes par leur nom, membres par
  `<boîte>#<rang>`, relations et notes par `%% @r-…` / `%% @n-…` —
  génération déterministe FNV-1a, doublons régénérés (DUPLICATE_ID),
  écrits à la première modification seulement.
- Lignes inconnues (`click`, `link`, `style`, `classDef`, `:::`…)
  conservées telles quelles à leur place.
- Annexe `.extend.yaml` : positions lues et exposées sur le modèle,
  entrées orphelines conservées et signalées (ORPHAN_ITEM), clés
  inconnues de l'hôte conservées (item, diagram, racine), positions
  calculées écrites à la prochaine modification seulement.
- Erreurs : PARSE_ERROR (avec ligne, texte jamais perdu),
  UNSUPPORTED_DIAGRAM (texte vide, flowchart, sequenceDiagram),
  UNKNOWN_ID.

### Squelette du dépôt (ticket « Squelette du dépôt »)

- Organisation reprise d'`urban-sequence` : composant web React +
  TypeScript construit par Vite (`dist/urban-class.js` + `.css` +
  `types/`), paquet Python `urban-class` qui sert ces artefacts par
  `urban_class.mount(app, "/api/class")`, workflows `ci.yml` /
  `pages.yml` / `publish.yml`, instance de dev `dev-deploy.sh` +
  `scripts/deploy-demo.sh` + `demo/docker-compose.dev.yml`.
- `docs/contrat.yaml` : contrat v1 du composant, recopié tel quel du
  document de cadrage (docflow urban-class, bloc Documentation).
- L'élément `<urban-class>` se définit et affiche un texte d'attente ;
  le rendu arrive avec le ticket « Rendu SVG du diagramme de
  classes ».
- Smoke tests : le module construit se charge dans une page vierge
  sans bundler (`scripts/smoke-package.mjs`), le site de
  démonstration construit s'affiche (`scripts/smoke-site.mjs`).
