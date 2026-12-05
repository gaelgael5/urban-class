# urban-class — instructions pour l'agent

Éditeur de diagrammes de **classes** (`classDiagram`) et
**entité-relation** (`erDiagram`) en composant web `<urban-class>`
(React + TypeScript), stocké en **Mermaid pur** (`.mmd`) plus une
annexe `.extend.yaml` (positions, descriptions, références), livré en
paquet Python `urban-class`
(`urban_class.mount(app, "/api/class")`).

Dépôt construit **sur le modèle d'`urban-sequence`**
(`gaelgael5/urban-sequence`) : même organisation, mêmes standards.

## Le contrat fait foi

**`docs/contrat.yaml` est la référence de toute la surface publique**
(propriétés, méthodes, événements, codes d'erreur, formats stockés,
délégués). Avant d'ajouter ou de modifier un comportement :

- ce qui figure au contrat s'implémente tel quel — noms, signatures,
  codes d'erreur compris ;
- ce qui n'y figure pas est interne et ne se promet pas à l'hôte ;
- une évolution incompatible du contrat est une rupture : version
  majeure, discutée avant, jamais en passant ;
- les libellés affichés et les messages d'erreur ne font pas partie
  du contrat — un hôte s'appuie sur les codes, jamais sur les textes.

## Commandes

```bash
npm ci                     # installer (Node 22)
npm run all                # lint + typecheck + build + tests (la CI exécute ceci)
npm test                   # tests navigateur seuls (vitest + Chromium headless)
npm run build              # dist/urban-class.js + .css + types/
npm run build:site         # site de démonstration → dist-site/
npm run build:python       # assemble python/urban_class/static/ et aligne la version
node scripts/smoke-package.mjs dist        # le module se charge dans une page vierge
node scripts/smoke-site.mjs dist-site      # le site construit s'affiche
```

Tests Python du paquet (après `npm run build:python`) :

```bash
python -m venv /tmp/venv && /tmp/venv/bin/pip install -e python/ fastapi httpx pytest
/tmp/venv/bin/python -m pytest python/tests -q
```

Dans le conteneur de dev, Chromium est préinstallé : poser
`CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium` avant `npm test`
et les smoke tests (la CI installe ses navigateurs normalement).

## Règles du dépôt

- La version vit dans `package.json` ; `npm run build:python` la
  recopie dans `python/urban_class/__init__.py`. Tag `v<version>`
  = publication PyPI (workflow `publish.yml`).
- Chaque ticket qui ajoute un comportement visible l'ajoute aussi au
  site de démonstration (`site/`), et le consigne dans `CHANGELOG.md`.
- Les **deux genres** partagent le moteur de dessin (boîtes, liens,
  positions, sélection, zoom, historique) : seuls le parseur et le
  dessin des boîtes et des extrémités diffèrent.
- Les **positions vivent dans l'annexe** (`items.<id>.position`),
  jamais dans le Mermaid. Une boîte placée ne bouge plus quand on
  modifie le reste ; une boîte sans position est placée
  automatiquement, en mémoire, et sa position n'est écrite qu'à la
  prochaine modification (même principe que les identifiants).
- Parseur et réécriture Mermaid : en TypeScript, dans le composant
  (le site Pages est statique). Le paquet Python **lit** seulement
  (`urban_class.parse`), mêmes identifiants FNV-1a que le parseur
  TypeScript (test de parité sur les fixtures partagées
  `test/fixtures/roundtrip/{class,er}/`) ; pas de réécriture Python
  en v1. Mermaid.js n'est **pas** une dépendance : parseur et rendu
  sont maison.
