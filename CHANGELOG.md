# Changelog

Toutes les évolutions notables de ce dépôt, les plus récentes en
premier. Le composant suit le contrat `docs/contrat.yaml` (semver :
une rupture du contrat est une version majeure).

## [Unreleased]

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
