# Changelog

Toutes les évolutions notables de ce dépôt, les plus récentes en
premier. Le composant suit le contrat `docs/contrat.yaml` (semver :
une rupture du contrat est une version majeure).

## [1.2.4] — 2026-12-21

### Corrections

- **Cardinalités de relations voisines** (ticket ec74ab86, genre
  class) : quand plusieurs relations quittent le même côté d'une
  boîte (deux relations entre les deux mêmes boîtes, ou une boîte
  reliée à plusieurs autres de la même rangée), leurs points d'attache
  étaient à 16 px les uns des autres. Une cardinalité de quatre
  caractères (« 0..1 », « 0..* ») recouvrait la cardinalité voisine, et
  le tracé voisin la traversait ; une cardinalité « 1 » était plus près
  du tracé voisin que du sien. Désormais :
  - les points d'attache s'écartent juste assez pour que chaque
    cardinalité tienne entre son tracé et le tracé voisin, plus près du
    sien, sans toucher la cardinalité ni le marqueur voisins ;
  - sans cardinalité, l'écart reste de 16 px ; une relation seule sur
    son côté de boîte garde ses cardinalités au même endroit ; le genre
    er ne change pas ;
  - un côté de boîte trop court resserre les points d'attache, sans
    déplacer de boîte ni écrire dans l'annexe ;
  - l'export SVG place les cardinalités comme le dessin.
- Démo : dans l'exemple « Relations (auto) », les trois relations entre
  Commande et Adresse portent chacune la cardinalité « 0..1 ».

## [1.2.3] — 2026-12-21

### Corrections

- **Citation bornée dans les messages** : un avertissement qui cite un
  texte venu du fichier (ligne PlantUML non reconnue, flèche non
  convertie, ligne gardée en commentaire ou absente du dessin à
  l'export, nom d'un bloc jamais refermé…) n'en garde plus que les
  120 premiers caractères, suivis de « … » quand le texte a été coupé.
  Une ligne de 200 000 caractères sans espace donnait jusqu'ici un
  message aussi long, illisible, qui élargissait la page de l'hôte
  qui l'affiche.
  - Un texte plus court que la borne donne exactement le même message
    qu'avant ; la coupe ne sépare jamais un caractère hors du plan de
    base (emoji).
  - Seul le message est coupé : à l'export, la ligne gardée en
    commentaire reste entière dans le fichier produit.
  - Codes et forme des avertissements inchangés : aucun changement de
    contrat.

## [1.2.2] — 2026-12-20

### Corrections

- **Trois relations ou plus entre les deux mêmes boîtes** (ticket
  a58bd4df) : leurs tracés passaient côte à côte, sans place pour les
  libellés du milieu ; un libellé traversait le tracé voisin, un autre
  recouvrait le marqueur d'extrémité. Désormais, dès qu'une de ces
  relations a un libellé :
  - chaque tracé a son propre couloir horizontal, et deux couloirs
    voisins sont écartés de quoi poser un libellé entre eux ;
  - entre une boîte et celle placée sous elle, les tracés font un Z
    (points d'attache décalés de l'une à l'autre) dont le segment
    horizontal porte le libellé ; entre deux boîtes d'une même
    rangée, ils passent dessous, en U ;
  - un couloir partagé avec d'autres relations (vers une autre boîte de
    la rangée, ou vers la rangée suivante) est écarté de la même façon ;
  - le placement automatique laisse la place de ces couloirs entre les
    rangées (`autoLayout()` aussi) ; les couloirs restent assez loin
    des boîtes pour que libellés et marqueurs ne se touchent pas.
  - Des boîtes placées par l'annexe ne bougent jamais. Trop proches pour
    loger les couloirs, leurs tracés restent droits : aucun libellé
    n'en recouvre un autre, mais un libellé peut toucher un tracé.
  - Une ou deux relations entre deux boîtes gardent leurs tracés et
    leurs libellés.
- Démo : l'exemple « Relations (auto) » montre trois relations entre
  les deux mêmes boîtes.

## [1.2.1] — 2026-12-20

Correctif de sécurité : un fichier PlantUML piégé ne bloque plus
l'import. Aucun changement de contrat.

### Corrections

- **Import PlantUML en temps linéaire** (`fromPlantUml`) : les
  lignes de relation, de note, de membre (méthode, `throws`,
  attribut), de déclaration de classe (héritage, accolade finale) et
  les libellés de relation se lisent en un seul passage. Jusqu'ici,
  une longue suite de points, de blancs ou de caractères de flèche
  dans l'une de ces lignes (par exemple `A`, quelques milliers de
  points, puis `!`) bloquait la conversion plusieurs minutes. Un hôte
  qui convertit des fichiers venus d'ailleurs, à l'affichage d'un
  dépôt par exemple, pouvait ainsi être bloqué par un seul fichier.
  Une ligne de 200 000 caractères se convertit maintenant en moins
  d'une seconde.
  - La grammaire ne change pas. Les anciennes expressions restent
    dans les tests comme référence
    (`test/browser/plantuml-linear.spec.js`). La nouvelle lecture
    rend les mêmes résultats qu'elles sur toutes les lignes courtes
    d'un alphabet piégeux et sur des lignes tirées au hasard.
- **Noms faits de `_`** : le nettoyage d'un nom de boîte
  (`sanitizeName`, utilisé aussi par l'import) retire les `_` des
  bords sans expression. Sur un nom fait de milliers de `_`, son
  coût croissait avec le carré de la longueur.
- **Gros fichiers** : un fichier de quelques centaines de milliers
  de membres, de relations, de notes ou d'héritages faisait échouer
  la conversion faute de pile. 100 000 lignes se convertissent
  maintenant en quelques secondes au plus.

## [1.2.0] — 2026-12-20

### Ajouts

- **Style d'une relation porté par l'annexe** (ticket 5d462997,
  demandé pour Ossie-studio) : `items.<id de relation>.style` donne à
  une relation sa couleur, son trait et son épaisseur, pour
  distinguer plusieurs natures de liens dans un même diagramme. Le
  texte Mermaid ne change pas.
  - `couleur` : un jeton du thème (`accent`, `muted`, `text`…, aussi
    écrit `--urban-class-accent` ou `var(--urban-class-accent)`),
    qui suit le thème, sombre compris ; ou une couleur CSS
    (`#c0392b`, `rebeccapurple`, `hsl(…)`), sans `var()`.
  - `trait` : `plein`, `tirets` ou `pointilles` ; `epaisseur` : de
    0,5 à 6 px.
  - Le style l'emporte sur le trait par défaut du genre et s'applique
    aussi aux marqueurs (triangle, losange, flèche, pattes de
    corbeau). Libellé et cardinalités gardent la couleur du texte.
  - Une valeur invalide est ignorée : le trait par défaut reste.
  - Lecture seule et exports (SVG, PNG, `toSvg`) dessinent le même
    style.
- **Légende** (facultative) : `diagram.legende`, une liste
  `{ libelle, style }`, s'affiche dans un encadré en bas à gauche,
  sous le diagramme, avec un échantillon de chaque trait. Elle est
  aussi dans les exports.
- Démo : l'exemple « Datasets (ER) » montre trois natures de liens et
  leur légende.

### Corrections

- **Export des boîtes par référence** (ticket 3e20ee3d, demandé pour
  Ossie-studio) : l'image exportée (`exportDiagram`, SVG et PNG) ne
  montrait que le titre de ces boîtes, sans les attributs ou membres
  venus de `schemaResolver` que le dessin affiche. Elle montre
  maintenant le même contenu que le dessin.
  - Un export demandé pendant la résolution l'attend, puis montre le
    contenu arrivé.
  - Une boîte dont la résolution a échoué sort avec son titre seul,
    comme à l'écran.
  - `exportSvg()` et `getDiagramSvg()` suivent la même règle.
  - Les exports texte (Mermaid, PlantUML) ne changent pas : ils
    reprennent le document, qui n'écrit jamais ce contenu.
  - `exportDocument`, sans élément donc sans résolveur, ne change pas :
    titres seuls.

## [1.1.2] — 2026-12-19

Correctif de sécurité : une ligne piégée ne bloque plus la lecture.
Aucun changement de contrat.

### Corrections

- **Lecture en temps linéaire** : les lignes de déclaration de
  classe, d'annotation, de membre, de relation, d'entité et
  d'attribut se lisent en un seul passage, côté navigateur
  (`parseDiagram`, `parseAttributeText`) comme côté Python
  (`urban_class.parse`). Jusqu'ici, certaines longues lignes
  bloquaient la lecture plusieurs minutes, ou sans fin :
  - une suite de blancs (`<<` suivi de quelques milliers de blancs,
    `class A` puis des blancs puis `x`, une entité `A[` non fermée) ;
  - un nom fait de points dans une relation (`A........!`) ;
  - un attribut d'entité suivi de nombreuses clés (`string id PK PK
    PK …!`).

  Un hôte qui lit des diagrammes venus d'ailleurs pouvait ainsi être
  bloqué par un seul fichier. Une ligne piégée de 200 000 caractères
  se lit maintenant en moins d'une seconde.
  - La grammaire ne change pas. Les anciennes expressions restent
    dans les tests comme référence (`test/browser/parse-linear.spec.js`,
    `python/tests/test_parse_linear.py`). La nouvelle lecture rend les
    mêmes résultats qu'elles sur toutes les lignes courtes d'un
    alphabet piégeux et sur des lignes tirées au hasard.
  - Un seul écart, côté TypeScript : dans le texte d'un membre sur
    une ligne (`A : texte`) et dans le libellé d'une relation, `\r`,
    U+2028 et U+2029 sont désormais des caractères ordinaires, comme
    en Python. Avant, une telle ligne n'était pas reconnue côté
    TypeScript alors qu'elle l'était côté Python.

## [1.1.1] — 2026-12-10

### Corrections

- **Plusieurs relations partant d'une même boîte** (ticket a202bf58) :
  elles sortaient par le même point et suivaient le même couloir, et
  leurs libellés se recouvraient. Désormais :
  - les extrémités qui tombent sur un même côté de boîte y sont
    réparties, dans l'ordre où partent les tracés (ils ne se croisent
    pas au départ) ;
  - deux couloirs confondus sont écartés, dans l'ordre qui croise le
    moins les autres tracés et sans traverser de boîte (un couloir où
    se confondent plus de 12 segments garde ses tracés) ;
  - chaque libellé est posé au milieu de son tracé quand la place est
    libre, sinon au plus près, sans recouvrir un autre libellé, une
    boîte ou une cardinalité ;
  - une relation seule sur ses côtés garde son tracé, et les flèches
    d'héritage vers une même classe gardent leur triangle commun.
- **Relation d'une boîte vers elle-même** (ticket 87dfe851) : la
  boucle et son libellé passaient sous la boîte voisine. Le placement
  automatique laisse maintenant la place de la boucle et de son
  libellé, posé à côté de la boucle. Si une boîte placée occupe déjà
  le côté droit, la boucle passe à gauche ; une deuxième boucle sur
  la même boîte va de l'autre côté.
- **Titre long sur une boîte par référence** (ticket 84585092) : le
  titre recouvrait l'icône de référence quand il était plus large que
  les attributs. La largeur de la boîte réserve maintenant la place
  de l'icône (la première ligne de l'en-tête : annotation ou titre).
  Les boîtes sans référence ne changent pas de largeur.
- Démo : exemple « Relations (auto) » qui montre les trois cas.

## [1.1.0] — 2026-12-07

### Ajouts

- **Éditer les membres sur le dessin** (ticket 3d086b93) :
  - double-clic sur une ligne de membre : un champ s'ouvre sur la
    ligne, avec son texte Mermaid (`+String nom`,
    `+payer(montant) bool`, `int id PK, FK "commentaire"`). Entrée ou
    quitter le champ valide, Échap annule ;
  - un texte que le parseur ne relit pas comme un seul membre est
    refusé : rien n'est écrit, `urban-class-error` `PARSE_ERROR`, le
    champ reste ouvert et signalé ;
  - bouton **+** sous la boîte sélectionnée : une ligne vide en
    édition ; Entrée l'ajoute et ouvre la suivante ;
  - **Suppr** retire le membre sélectionné ; **Alt + ↑ / ↓** le monte
    ou le descend, la sélection le suit ;
  - chaque modification s'annule ; rien en lecture seule ni sur une
    boîte par référence.
- **Mode `structure="host"` opérant** (ticket 4bee407b) : l'hôte fait
  foi sur la structure, le composant ne garde que les positions, la
  sélection et le zoom.
  - Toute modification de structure — geste (double-clic, Suppr,
    Alt + ↑ / ↓, bouton +, boîte à outils, tracé, petite fenêtre) ou
    méthode (`insert*`, `update`, `updateDiagram`, `remove`) — n'est
    plus appliquée : le composant émet `urban-class-request` avec
    `{ action, args, apply }`. En 1.0.x, la propriété existait mais
    ne faisait rien.
  - L'hôte exécute la demande puis recharge le texte (`setSource`),
    ou la fait exécuter par le composant (`detail.apply()`, une
    action annulable, une seule fois).
  - Des arguments invalides lèvent les mêmes erreurs qu'en
    `component` (`UNKNOWN_ID`, `DUPLICATE_ID`…), sans demande.
  - En `host`, `insert*` rendent `null` (rien n'est inséré) et la vue
    source est en lecture seule.
  - Un tracé émet d'abord `urban-class-connect` (annulable) ; non
    annulé, il devient une demande `insertRelation`.
  - Rechargé par `setSource` en `host`, une boîte encore présente
    garde sa place (même placée automatiquement, même par référence),
    et la sélection garde ce qui existe encore.
  - Basculer entre `host` et `component` prend effet tout de suite.
  - Démo : onglet « Hôte », où un hôte factice applique ou refuse
    les demandes.
- **`update(id, { index })`** déplace un membre dans sa boîte.
- **`insertMember`** respecte la forme du texte : dans le bloc
  `{ … }` de la classe, ou en ligne `Boîte : …` si ses membres sont
  écrits ainsi. Avec `index`, le membre s'insère à ce rang.

### Corrections

- **L'annexe des membres suit leur rang** : quand un ajout, un
  retrait ou un déplacement décale les rangs (`Client#2` → `Client#1`),
  la référence ou la description d'un membre reste attachée à ce
  membre. Retirer un membre ou une boîte retire aussi leurs entrées
  d'annexe.
- **Une ligne d'entité se désigne sur toute sa largeur** : un clic
  entre les colonnes type, nom et clés sélectionne la ligne, plus la
  boîte.

## [1.0.2] — 2026-12-07

### Corrections

- **Génériques dessinés à chevrons** (ticket 0296c310) : `class
  Repository~T~` s'intitule `Repository<T>`, et un membre
  `+List~T~ items` se lit `+items : List<T>`. Cela vaut aussi pour les
  paramètres et les types de retour, génériques imbriqués et multiples
  compris (`Map~K, List~V~~` → `Map<K, List<V>>`). Le texte Mermaid
  garde les tildes : `getSource()` est inchangé.
- **Export PlantUML** : les génériques imbriqués sont convertis
  correctement : `Map~K, List~V~~` donne `Map<K, List<V>>` (avant :
  `Map<K, List>V<>`). Un texte aux tildes déséquilibrés est laissé tel
  quel.
- **Un double-clic ne surligne plus le texte du dessin** (ticket
  58071a9e) : titre, attribut ou libellé de relation, en lecture seule
  comme en écriture. Le champ d'édition sur place et la vue source
  restent sélectionnables.

## [1.0.1] — 2026-12-07

### Corrections

- **Un clic sélectionne à nouveau la boîte, hors lecture seule**
  (ticket 7fff6bb2, régression de 0.2.0). Le pointeur n'est plus
  capturé à l'appui sur une boîte, mais seulement quand un vrai
  glisser commence (au-delà du seuil). Le clic sur une boîte, une
  relation ou une note sélectionne comme avant et émet
  `urban-class-select`, Ctrl/Maj+clic compris.
- **Glisser une boîte la sélectionne** : après le glisser, les
  flèches agissent sur elle sans clic de plus. Glisser une boîte
  d'une sélection multiple garde la sélection.
- **Glisser ne s'emballe plus** quand le dessin se recentre pendant
  le geste. Le déplacement suit maintenant le chemin du pointeur à
  l'écran, divisé par le zoom.
- **Boîtes par référence placées d'après leur taille réelle**
  (ticket dbd2a7cc). Avant, une boîte `contenu: reference` sans
  position était placée comme une boîte vide, puis grandissait à
  l'arrivée de son contenu et chevauchait ses voisines. Désormais :
  - pendant l'attente, les boîtes sont dessinées en en-tête seul, à
    des places provisoires sans chevauchement, qui ne bougent pas
    tant que tout n'est pas arrivé ;
  - quand tout le contenu est arrivé (ou en échec), les boîtes sans
    position sont replacées une seule fois, d'après leur taille
    réelle ;
  - les boîtes qui ont une position dans l'annexe ne bougent jamais ;
  - les places provisoires ne sont jamais écrites dans l'annexe.

  Avec un résolveur qui répond tout de suite, aucun mouvement n'est
  visible. Un résolveur posé après `setSource` replace lui aussi les
  boîtes, tant qu'aucune modification n'a écrit leurs places.
- **`autoLayout()` tient compte du contenu résolu** (ticket
  fdad3b99) : il place d'après les tailles dessinées, et ce sont ces
  places qui sont écrites dans l'annexe. Appelé pendant l'attente
  d'un contenu par référence, il s'applique à l'arrivée de ce contenu,
  en une seule action annulable (un seul `urban-class-change`, à ce
  moment-là). Les refus (`READONLY`, `UNKNOWN_ID`) restent immédiats ;
  un `setSource` pendant l'attente annule la demande. Sur une annexe
  qui porte déjà des places calculées sur des boîtes vides,
  `autoLayout()` les répare.

### Tests

- Tests à la **vraie souris** de Playwright (commande `realMouse`,
  `test/support/real-mouse.js`) : ils passent par une vraie capture du
  pointeur, que les événements synthétiques ne reproduisent pas.
- Reproduction des tickets dbd2a7cc et fdad3b99
  (`test/browser/reference-layout.spec.js`) : chevauchements mesurés
  par `getBBox()`, résolution lente, échec, rechargement, `autoLayout`
  avant et après la résolution, annulation.

## [1.0.0] — 2026-12-06

### Délégué search, search asynchrone, select aligné sur la famille urban-*

**Rupture du contrat** : `search` et `select` changent de forme et de
sens (détail ci-dessous) — d'où la version majeure, selon la règle
semver du contrat.

- **Délégué `search(texte, candidats)`** (même contrat que les autres
  composants urban-*) : l'hôte reprend la main sur la recherche, par
  exemple pour filtrer sur les propriétés des objets ou de leurs
  voisins. Il reçoit **tous** les objets du diagramme en
  `SearchCandidate` (`{ id, label, trouve, objet }`) : d'abord ceux
  que le composant a trouvés (`trouve: true`, dans l'ordre qu'il
  rendrait seul), puis les autres par ordre alphabétique. Il rend les
  id à garder, dans l'ordre voulu ; les id inconnus et les doublons
  sont ignorés. Un rejet du délégué fait rejeter `search` avec la
  même erreur ; une réponse qui n'est pas un tableau de chaînes, avec
  une `TypeError`. Sans diagramme chargé, il n'est pas appelé. Types
  `ObjectMatch`, `SearchCandidate` et `SearchDelegate` exportés.
- **Nouvelle propriété `delegates`** (`{ textEditor?,
  schemaResolver?, search? }`), comme urban-sequence. Les propriétés
  `textEditor` et `schemaResolver` restent, comme raccourcis.
- **Rupture — `search(texte)` devient asynchrone** : il rend
  toujours une `Promise<ObjectMatch[]>`, avec ou sans délégué. Un
  texte qui n'est pas une chaîne fait rejeter la promesse
  (`TypeError`). Migration : `await element.search(texte)`.
- **Rupture — ce que `search` trouve et dans quel ordre** :
  - seulement les **boîtes et les relations** ; les membres et les
    notes ne sont plus rendus ;
  - seul le **libellé** est cherché, plus l'identifiant ; une relation
    sans libellé a son id pour libellé (avant : « from → to ») ;
  - ordre : d'abord les libellés qui commencent par le texte, puis
    les autres, chacun par ordre alphabétique (collation 'fr',
    numérique) puis par id ; avant : l'ordre du document ;
  - texte vide : tous les objets ; avant : aucun.
- **Rupture — `select(id)`** se comporte comme un clic : il émet
  `urban-class-select` (avant : aucun événement), amène la sélection
  dans l'écran sans changer le zoom, et rend `true`. Un id inconnu, ou
  aucun diagramme chargé, rend `false` sans rien changer (avant :
  erreur `UNKNOWN_ID`). Un id qui n'est pas une chaîne lève une
  `TypeError`. Une liste d'id reste acceptée.
- Démo : le champ « Rechercher… » attend la promesse, et une case
  « + voisins (délégué) » pose un délégué `search` qui ajoute aux
  objets trouvés les boîtes qui leur sont reliées.

## [0.3.0] — 2026-12-06

### Tracé de lien : le curseur signale la cible

- Pendant le tracé d'une relation (poignée, Alt + appui ou outil
  « Relation »), le curseur est une croix ; quand le pointeur arrive
  sur une boîte cible, il passe au curseur de dépôt (la flèche au
  petit + vert, le même que le dépôt d'un objet) pour montrer que le
  lien peut s'y poser. Contrat précisé
  (`comportements.trace.geste`).

### Pousser contre le bord haut ou gauche ne bloque plus

- Déplacer une boîte au-delà du bord haut ou gauche de la surface ne
  bute plus sur le bord : la position écrite dans l'annexe devient
  négative (comme avant), et à l'affichage **tout le dessin glisse du
  côté opposé** — la boîte poussée reste au bord, le reste du
  diagramme est poussé. Les positions des autres boîtes ne sont pas
  réécrites dans l'annexe. Contrat amendé
  (`comportements.deplacement.hors_zone`).

### Sélection au lasso, fenêtre de propriétés, textEditor, marqueur de lien
(suite et fin du ticket « Sélection, propriétés et références
(reprise d'urban-sequence) »)

- **Lasso** : un appui dans le vide puis un glissement (seuil 5 px)
  dessine un rectangle ; au relâchement, les éléments **entièrement
  couverts** sont sélectionnés — boîtes et notes par leur cadre,
  relations par tout leur tracé ; les membres suivent leur boîte.
  Maj/Ctrl pendant le geste : ajout à la sélection ; Échap annule le
  geste ; permis en lecture seule (la sélection reste libre).
- **Maj+clic** ajoute ou retire de la sélection, comme Ctrl/Cmd.
- **Petite fenêtre de propriétés intégrée** : un clic sur un élément
  l'ouvre près du point cliqué — champs du modèle selon le genre et
  le type (boîte : nom appliqué à la validation, libellé ; relation
  class : type et cardinalités ; relation er : cardinalités et
  relation identifiante ; membre class : visibilité, nom, type,
  paramètres, classificateur ; attribut er : type, nom, clés
  PK/FK/UK, commentaire ; note : texte) et description Markdown de
  l'annexe. `preventDefault()` sur `urban-class-select` la masque
  (l'hôte affiche sa grille) ; en lecture seule les champs sont
  figés. La démo a une case « Fenêtre intégrée » pour basculer entre
  les deux chemins.
- **Délégué `textEditor`** (contrat, delegues) : posé par l'hôte,
  `(container, { value, onChange, item }) => dispose`, il remplace
  la zone de texte par défaut de la description.
- **Marqueur de lien** : boîte, membre ou relation portant une
  `reference` d'annexe (`{ cle, type, nom }`) affiche une pastille à
  deux maillons (info-bulle : nom et type de l'objet), dans le dessin
  et dans les exports SVG/PNG.
- `update(id, patch)` réécrit désormais aussi la **forme d'une
  relation** (`type`, `cardinality`, `identifying` — l'orientation
  écrite est conservée quand le type ne change pas) et les **champs
  d'un membre** (`visibility`, `name`, `type`, `parameters`,
  `classifier` ; attribut er : `type`, `name`, `keys`, `comment`).

### search() et select() par identifiant

- **`search(text)`** → `[{ id, label }]` : recherche par sous-chaîne,
  insensible à la casse et aux accents, dans l'identifiant et le
  libellé de chaque élément sélectionnable (boîte, membre, relation,
  note) ; `id` est l'identifiant que `select` et `update` prennent ;
  ne modifie ni le document ni la sélection.
- **`select('Client')`** : `select` accepte désormais un identifiant
  seul, en plus d'une liste. La démo a un champ « Rechercher… » qui
  enchaîne les deux.

### fit() : tout voir, recentré

- **`fit(mode?)`** : `mode` devient facultatif (`all` par défaut).
  La méthode ajuste le zoom pour que le dessin soit consultable en
  entier (bornes de zoom comprises) et le **recentre** dans la zone
  visible ; le bouton « Recentrer » de la démo l'appelle.
- Le dessin plus petit que la zone visible est désormais **centré**
  (au lieu de rester collé en haut à gauche), en continu.

### Import PlantUML et import Mermaid
(tickets « Import PlantUML (diagrammes de classes) », la part import
de « Import et export Mermaid » et l'aller-retour du ticket « Export
PlantUML » — ajouts mineurs au contrat)

- **`importPlantUml(text)`** (et la fonction pure
  `fromPlantUml(text)` exportée par le module) : convertit un
  diagramme de **classes** PlantUML en `classDiagram` Mermaid puis le
  charge. Couvert : `class` / `abstract class` / `interface` /
  `enum` / `annotation`, stéréotypes, alias `"Libellé" as Id`,
  génériques `<T>` → `~T~`, `extends` / `implements` → relations,
  membres (dont le style Java du monde réel : type de retour devant
  le nom, `;` finals, `public` / `private static`…, initialiseurs et
  `throws` retirés avec avertissement), toutes les flèches (couleur
  et direction retirées), cardinalités et libellés, `package` →
  `namespace`, notes (y compris blocs `end note`), commentaires
  `' …` → `%% …` (les identifiants `' @…` d'un export redeviennent
  des identifiants : l'aller-retour import → export → import redonne
  le même modèle, testé sur le corpus réel ossie-studio). **Aucune
  perte silencieuse** : chaque ligne non convertie produit un
  avertissement `PLANTUML_UNSUPPORTED` (ligne, motif), aussi émis en
  `urban-class-error`. Un PlantUML d'un autre genre (séquence,
  entité-relation) est refusé (`UNSUPPORTED_DIAGRAM`), un texte cassé
  aussi (`PLANTUML_PARSE_ERROR`) — sans toucher au diagramme courant.
  Tableau de correspondance dans le README.
- **`importMermaid(text)`** : remplace le document par un Mermaid
  venu d'ailleurs — identifiants attribués tout de suite, annexe
  vide, historique remis à zéro, `urban-class-change` émis (le
  document importé est à sauvegarder) ; les lignes conservées mais
  non éditables au dessin sont listées dans les avertissements. Un
  texte illisible lève `PARSE_ERROR` / `UNSUPPORTED_DIAGRAM` sans
  remplacer le diagramme courant.
- Démo : « Fichier local… » accepte désormais `.puml` / `.plantuml`
  (converti par `importPlantUml`) en plus de `.mmd` / `.txt`
  (désormais chargés par `importMermaid`) ; les avertissements
  s'affichent dans le bandeau de messages.

### Exports au standard urban-* : Mermaid, PlantUML, SVG, PNG
(tickets « Exports au standard des composants urban-* », « Export
SVG », « Export PlantUML » et la part export de « Import et export
Mermaid » — ajouts mineurs au contrat)

- **`getExportCapabilities()`** : ce que le composant sait exporter
  (standard d'export urban-*, version 1). Statique — répond avant
  tout chargement, élément jamais attaché compris — et identique au
  fichier `export-capabilities.json` livré dans le paquet Python
  (servi par `urban_class.mount`), pour qu'un serveur annonce les
  formats sans navigateur.
- **`exportDiagram({ format, genre?, version?, options? })`** : les
  quatre formats `svg`, `png` (octets, `scale` 1–4, défaut 2),
  `mermaid` (genre du document, option `withIds`) et `plantuml`
  (diagrammes de classes seulement). Produit du modèle, jamais du
  dessin affiché : élément caché, hors écran ou jamais attaché,
  mêmes octets. Valeur inconnue refusée (`ExportError`, codes
  `EXPORT_*`), jamais remplacée par le défaut ; compteurs
  `{ exported, skipped }` par catégorie et avertissements à codes
  stables ; aucun effet de bord sur le document.
- **`exportMermaid({ withIds })`** (défaut `true`) : le Mermaid du
  document pour un autre outil ; `withIds: false` retire les
  commentaires d'identifiants `%% @…`. Chaque fixture des deux
  genres, exportée avec et sans identifiants, est acceptée par le
  vrai Mermaid 11 (version épinglée en test).
- **`exportPlantUml()`** : le diagramme de classes en PlantUML —
  mêmes flèches, cardinalités, `package` par namespace, `interface` /
  `abstract class` / `enum` / stéréotypes, membres, notes ;
  identifiants gardés en commentaires `' @…` ; lignes non comprises
  gardées en commentaire, jamais perdues en silence. Genre
  entité-relation : `UNSUPPORTED_DIAGRAM`.
- **`exportSvg()`** affine son rendu : SVG 1.1 autonome au thème
  actif, familles de police toujours terminées par une générique,
  sans poignées ni repères d'édition.
- **Fonctions pures** exportées par le module, sans élément dans la
  page : `toPlantUml(mermaid)`, `toSvg(mermaid, extend?)` (positions
  de l'annexe respectées) et `exportDocument(input, request,
  options?)` (mêmes résultats et erreurs que `exportDiagram`).
- Site de démonstration : boutons **.puml**, **.svg** et **.png**
  (via `exportDiagram`), avertissements et refus affichés avec leur
  code.

## [0.2.0] — 2026-12-05

### Réorganiser tout le diagramme ou une sélection
(ticket « Réorganiser automatiquement tout le diagramme ou une
sélection (autoLayout) » — ajout mineur au contrat)

- **Bouton « Réorganiser »** dans la barre : replace tout le
  diagramme, ou seulement la sélection si elle n'est pas vide (les
  autres boîtes ne bougent pas) ; inactif en lecture seule (ajout
  `comportements.reorganiser` au contrat). Même moteur et même
  déterminisme que le placement automatique initial : le même texte
  se range toujours aux mêmes positions.
- `autoLayout(ids)` refuse maintenant un id inconnu (`UNKNOWN_ID`,
  rien ne bouge) au lieu de l'ignorer en silence. Toujours une seule
  action annulable et un seul `urban-class-change`, positions
  écrites dans l'annexe.

### Déplacer une boîte au glisser-déposer ou au clavier
(ticket « Déplacer une boîte au glisser-déposer ou au clavier » —
le contrat `comportements.deplacement` prend corps)

- **Glisser-déposer** : appui sur une boîte ou une note (hors
  poignée de lien) puis glissement — la boîte suit le pointeur,
  aimantée sur `grid` (8 px par défaut, `0` = au pixel), et ses
  relations se retracent en direct. Si la boîte appartient à la
  sélection, tout le bloc sélectionné se déplace d'un seul tenant.
  Rien n'est écrit avant le relâchement : un seul
  `urban-class-change`, une seule annulation pour tout le bloc ;
  Échap pendant le glissement remet tout en place. Un déplacement de
  quelques pixels sous le seuil reste un clic de sélection. Le
  Mermaid ne change pas d'un octet : les positions vont dans
  l'annexe (`items.<id>.position`).
- **Clavier** : flèches = un pas de grille, Maj + flèches = 4 pas,
  sur toute la sélection, une action annulable par appui. Sans
  sélection, les flèches font défiler comme avant ; en lecture
  seule, pas de déplacement.
- **Hors de la zone visible** : une boîte déposée au-delà du bord
  agrandit la zone ; une position négative est acceptée dans
  l'annexe et ramenée dans le dessin à l'affichage, sans réécrire
  les autres positions (ajout `comportements.deplacement.hors_zone`
  au contrat).
- Démo : glisser une boîte montre l'annexe se mettre à jour dans
  l'onglet « Annexe ».

### Boîte à outils intégrée, renommage, touche Suppr
(fin du ticket « Ajouter et supprimer classes, entités et notes » —
ajout mineur au contrat)

- **Renommer une boîte** : `update(id, { id: nouveau })` réécrit
  toutes les lignes qui la citent (relations, notes, membres sur une
  ligne, annotations) et déplace ses entrées d'annexe — position et
  référence suivent, le nom étant l'identifiant. Nom déjà pris →
  `DUPLICATE_ID` (rien ne change) ; nom invalide → `INVALID_NAME`
  (nouveau code) ; une ligne non comprise par le parseur qui cite le
  nom → `RENAME_BLOCKED` (nouveau code), plutôt que casser la
  réécriture sans perte — un commentaire `%%` ne bloque pas. Règle
  de conversion des noms tapés documentée au README (`Mon client` →
  `Mon_client`) ; la grille du site gagne un champ « Nom ».
- **Boîte à outils intégrée** (`toolbox="default"`, masquable par
  `"none"`, absente en lecture seule) : « Classe » ou « Entité »
  selon le genre, « Note » (class seulement), « Relation ». Cliquer
  un outil l'arme (bandeau d'aide, Échap ou re-clic désarme) : le
  clic suivant sur le dessin pose la boîte à cet endroit, avec un
  nom par défaut unique (`Classe1`…, `ENTITE1`…), sélectionnée et le
  nom en édition sur place ; « Relation » arme le tracé — appui sur
  une boîte puis glisser, sans poignée ni Alt (un simple clic
  n'insère pas de relation réflexive).
- **Touche Suppr** (ou Retour arrière) sur le dessin : retire la
  sélection — une boîte part avec ses relations et ses notes
  rattachées ; annulable ; inopérant en lecture seule.

## [0.1.0] — 2026-12-05

### Outils d'objet injectés, annuler/rétablir au dessin
(ajout mineur au contrat)

- Nouvelle propriété `itemTools` (`[{ name, label, svg }]`, défaut
  `[]`) : l'hôte injecte des outils d'objet. Un chevron apparaît au
  coin haut-droit d'une boîte survolée ou sélectionnée et déplie un
  petit panneau vers le bas, à droite de l'objet : une icône SVG par
  outil, libellé au survol. Un clic referme le panneau et émet le
  nouvel événement `urban-class-tool` `{ tool, id }` — l'action
  appartient à l'hôte, le composant ne touche à rien. Liste vide ou
  `readonly` : pas de chevron ; jamais dans l'export SVG. La démo
  injecte un outil « Supprimer du diagramme » qui appelle
  `remove([id])` (la boîte part avec ses relations, annulable).
- Annuler/rétablir utilisables sur le dessin : `Ctrl+Z` annule,
  `Ctrl+Maj+Z` ou `Ctrl+Y` rétablit, et la barre porte les boutons
  ↶/↷ (inactifs à vide ou en `readonly`). Consigné au contrat
  (`comportements.annulation`).
- Rattachement d'une liste de références au diagramme
  (`updateDiagram({ extend: { references } })`, annexe
  `diagram.references`) : désormais couvert par des tests navigateur
  et une étape smoke via la grille du site (« + Rattacher un
  objet ») — le comportement existait déjà.

### Boîtes par référence : le contenu se résout au chargement
(epic « Objets référencés » — ajout mineur au contrat ; décision de
Gael : « le contenu des références ne doit pas être sur le disque »)

- Annexe : `items.<id>.contenu: reference` — la boîte (classe ou
  entité) tire ses membres de l'objet pointé par sa `reference` ; le
  Mermaid ne porte que l'en-tête et `getSource()` n'écrit JAMAIS le
  contenu résolu.
- Nouveau délégué facultatif `schemaResolver(reference) →
  Promise<JSON Schema>`, posé une fois par l'hôte. À chaque
  chargement, le composant résout les boîtes marquées sans bloquer :
  le dessin s'affiche tout de suite (boîtes en en-tête seul) et se
  complète à l'arrivée ; les réponses d'un chargement périmé sont
  ignorées. Conversion documentée au contrat (title → libellé,
  properties → attributs, type/format → type, x-keys → PK/FK/UK,
  description → commentaire er).
- Nouvel événement `urban-class-resolved` `{ failed }` quand tout
  est réglé ; nouveau code `REFERENCE_UNRESOLVED` (avertissement :
  résolveur absent, rejet ou schéma illisible — le chargement
  n'échoue jamais pour ça) ; nouveau code `REFERENCE_LOCKED` : le
  contenu résolu appartient au schéma (`insertMember`, retrait ou
  modification d'un membre résolu refusés ; libellé, position,
  description, `proprietes_exclues` et sélection restent libres).
- `getModel()` expose le contenu résolu (ids `<boîte>#<rang>`) ;
  `proprietes_exclues` s'y applique. La détection d'un changement du
  schéma source et le rechargement appartiennent à l'hôte :
  recharger = re-`setSource`. Python (`urban_class.parse`) inchangé —
  il lit l'annexe telle quelle et ne résout rien.
- Site : la boîte à outils gagne deux modes — « Référence » (défaut,
  la boîte pointe le schéma par son nom de fichier) et « Photo »
  (champs copiés, comportement d'avant) — et un bouton « Recharger »
  qui re-résout le document.

### Tracer une relation d'une boîte à une autre
(ticket « Tracer une relation », événement du contrat
`urban-class-connect`)

- Chaque boîte (survolée ou sélectionnée) montre une poignée à
  droite de son en-tête : la tirer (ou Alt+appui n'importe où sur la
  boîte) dessine une flèche provisoire ; relâchée sur une boîte —
  elle-même comprise — le composant émet `urban-class-connect`
  `{ from, to, genre, apply }`, annulable. Sans `preventDefault`, la
  relation par défaut est insérée puis sélectionnée : genre class,
  association `From --> To` ; genre er, la boîte de départ est le
  côté « plusieurs » (`FROM }o--|| TO`), comme les relationships
  d'Ossie. Un seul `urban-class-change`, annulable d'un coup.
  Relâché dans le vide ou Échap : rien. `readonly` : pas de poignée,
  tracé inerte. La poignée n'apparaît jamais dans `exportSvg()`.
- Après `preventDefault`, `apply(relation)` insère le choix de
  l'hôte (`insertRelation`) et sélectionne la relation. Le site de
  démonstration montre le geste : une petite fenêtre demande type,
  cardinalités et libellé avant d'appeler `apply` — chez Ossie, ce
  rôle revient au formulaire de relationship.

### insertRelation par clef d'objet
(epic « Objets référencés » — ajout mineur au contrat)

- `insertRelation({ from, to, … })` : `from` et `to` acceptent, en
  plus du nom de boîte, `{ cle: "…" }`, résolu par la référence
  d'annexe des boîtes (`items.<id>.reference.cle`). Clef introuvable
  → `UNKNOWN_ID` ; clef portée par plusieurs boîtes → `DUPLICATE_ID`
  (on ne devine jamais) ; mélange nom / clef accepté. Le smoke du
  site relie deux objets déposés depuis la boîte à outils par leurs
  clefs de schéma.

### Libellé éditable, édition sur place, propriétés exclues
(suite du ticket « Sélection, propriétés et références »)

- `update(id, { label })` modifie le libellé d'une classe ou d'une
  entité (`class X["…"]`) ; un libellé vide (ou égal au nom) le
  retire ; un guillemet saisi s'écrit `#34;` dans le Mermaid stocké
  (relu à l'identique en TypeScript et en Python). Dans la grille du
  site, le libellé n'est plus en lecture seule.
- Édition sur place : double-clic sur une boîte → son libellé
  s'édite dans le dessin ; double-clic sur une note (jaune) → son
  texte. Entrée valide, Échap abandonne, `readonly` n'ouvre rien.
  Les membres s'éditeront avec le ticket « Éditer les membres sur le
  dessin ».
- Annexe (ajout mineur au contrat) :
  `items.<id>.proprietes_exclues: [noms]` — un objet (notamment
  référencé vers un vrai objet de l'hôte) montre toutes ses
  propriétés, ou tout sauf cette liste : les exclues disparaissent du
  dessin et de l'export mais restent dans le document et le modèle.
  La grille du site les coche et décoche sur les objets référencés.

### Site de démonstration : boîte à outils JSON Schema

- Colonne « Boîte à outils » à gauche (démo seulement) : des objets
  décrits en JSON Schema (`site/public/schemas/`), filtrables, à
  glisser dans le diagramme (ou double-clic). Le dépôt n'utilise que
  le contrat : `insertBox` + `insertMember` (types et clés PK/FK
  déduits du schéma — `type`/`format`, `x-keys`, `description` en
  commentaire d'attribut), puis le schéma d'origine (`$id`) accroché
  à la boîte en référence d'annexe (`reference`,
  `type: json-schema`). Nom de boîte selon le genre : PascalCase
  (class), MAJUSCULES_SOULIGNÉES (er). Un objet déjà présent est
  signalé (DUPLICATE_ID) et sélectionné au lieu d'être dupliqué.

### Méthodes d'insertion et de retrait
(début du ticket « Ajouter et supprimer classes, entités et notes »)

- `insertBox({ id, label?, position? })` ajoute une classe ou une
  entité (position aimantée sur `grid` si donnée, placement
  automatique sinon), `insertMember(boxId, member, index?)` un membre
  ou un attribut (le bloc `{ }` s'ouvre au besoin, l'id
  `<boîte>#<rang>` est rendu), `insertRelation({ from, to, type?,
  label?, cardinality? })` une relation — défauts du contrat :
  association (class), exactly-one → zero-or-more (er) — et
  `insertNote({ for?, text, position? })` une note (class seulement,
  GENRE_MISMATCH sinon). Chaque insertion est une action annulable ;
  l'identifiant généré d'une relation ou d'une note s'écrit en
  commentaire `%% @…` dès l'insertion.
- `remove(ids)` retire boîtes (avec leurs relations, leurs notes
  rattachées et leurs entrées d'annexe), membres, relations et notes ;
  la sélection est purgée des ids retirés. Sans argument, `remove()`
  reste celui du DOM (même règle qu'urban-sequence).
- Codes : DUPLICATE_ID (boîte déjà présente), UNKNOWN_ID,
  PARSE_ERROR (nom impossible à écrire en Mermaid), READONLY.
- Reste du ticket : boîte à outils intégrée au composant
  (`toolbox="default"`).

### Parseur Python en lecture, parité testée
(ticket « Parseur Python (`urban_class.parse`) »)

- `urban_class.parse(mermaid, extend=None)` rend le même modèle que
  `getModel()` côté TypeScript (dicts JSON-compatibles) : genres
  class et er, orientation canonique des relations, membres analysés,
  annexe (positions, entrées d'items, entrée du diagramme),
  `UrbanClassError` typée (`UNSUPPORTED_DIAGRAM`, `PARSE_ERROR` avec
  la ligne). Lecture seule : le composant TypeScript reste le seul à
  écrire du Mermaid.
- Identifiants générés identiques des deux côtés (FNV-1a sur
  « kind:ligne:contenu », base36 6 caractères, doublons régénérés).
- Parité prouvée : `scripts/dump-ts-models.mjs` écrit le modèle
  TypeScript des 27 fixtures partagées, et
  `python/tests/test_parity.py` vérifie l'égalité JSON exacte — la CI
  exécute les deux (`URBAN_CLASS_TS_MODELS`).

### Sélection au clic et grille de propriétés
(début du ticket « Sélection, propriétés et références »)

- Composant : clic au plus près (boîte, membre, relation, note —
  chaque élément SVG porte `data-item-id`), curseur main au survol,
  Ctrl/Cmd ajoute ou retire, clic dans le vide ou Échap vide la
  sélection, surlignage à l'accent du thème ; événement annulable
  `urban-class-select` `{ items, apply }` du contrat
  (`preventDefault()` : l'hôte affiche sa grille) ; `select(ids)`
  programmatique surligne sans émettre.
- Site : onglet « Propriétés » (ouvert par défaut) avec la grille de
  l'hôte reprise d'urban-sequence — propriétés de l'élément cliqué
  (libellé de relation et texte de note modifiables par `apply`,
  description Markdown et référence vers un objet de l'hôte sur
  l'annexe, le reste en lecture seule pour l'instant), et références
  du diagramme (`updateDiagram`) quand rien n'est sélectionné.
- Reste du ticket : lasso, petite fenêtre intégrée (défaut sans
  `preventDefault`), délégué `textEditor`, pictogramme de lien.

### Site de démonstration : surfaces de travail pleine hauteur

- Le composant et le panneau Mermaid / Annexe / Modèle descendent
  jusqu'en bas de l'écran, quelle que soit la hauteur de la fenêtre ;
  chaque surface défile en interne, la page ne défile plus. En
  disposition colonne (petits écrans), le défilement naturel de la
  page est conservé.

### Site de démonstration : onglets réparés

- Les onglets Mermaid / Annexe / Modèle ne basculaient pas :
  `display: flex` des panneaux l'emportait sur l'attribut `hidden`.
  Corrigé (`.onglet[hidden]`), et le smoke test du site vérifie
  désormais qu'un seul panneau est visible et que le clic bascule.

### Site de démonstration : barre de séparation

- Une barre verticale entre le composant et le panneau
  Mermaid / Annexe / Modèle répartit la largeur au glisser (ou aux
  flèches gauche/droite au clavier) ; double-clic : répartition par
  défaut. Masquée quand la page passe en colonne (petits écrans).

### Vue source et site de démonstration
(ticket « Vue source et site de démonstration »)

- L'élément complet : `view="diagram|source"`, vue source dont les
  frappes s'appliquent après une courte pause (texte invalide signalé
  dans un bandeau avec le code et la ligne, jamais perdu, le dernier
  état valide reste servi), zoom par paliers, `fit-width` / `fit-all`
  recalculés au redimensionnement, barre de zoom, `moveTo` aimanté sur
  `grid`, `update` / `updateDiagram` / `autoLayout`, annulation
  (`undo` / `redo`, frappes proches fusionnées en une action),
  `exportSvg` autonome aux couleurs résolues, événements du contrat
  (`urban-class-change`, `-error`, `-zoom`, `-history`).
- `undo` restaure exactement l'état capturé : il ne consigne plus en
  passant les positions calculées (elles restent en mémoire jusqu'à la
  prochaine modification).
- Site de démonstration (`site/`, construit en `dist-site/`, publié
  par Pages) : exemples classes / jeux de données / héritage /
  constructions + chargement de fichier, bascule dessin/source, thèmes
  (défaut, Ossie), onglets Mermaid / Annexe / Modèle mis à jour à
  chaque `urban-class-change`, téléchargements `.mmd` / `.extend.yaml`
  / `.svg`, journal des événements.

### Rendu SVG du diagramme entité-relation
(ticket « Rendu SVG du diagramme entité-relation »)

- Boîte entité : en-tête au nom en gras, table alignée type | nom |
  clés (type en grisé, clés PK/FK/UK en gras accentué), commentaire
  d'attribut en infobulle ; une entité sans attribut se dessine en
  en-tête seul ; une entité de 40 attributs reste lisible, une ligne
  par attribut.
- Pattes de corbeau aux deux extrémités : barre (un) ou patte
  (plusieurs) au plus près de la boîte, barre (un) ou rond (zéro) en
  second — les quatre cardinalités du contrat ; relation identifiante
  en trait plein, non identifiante en pointillé ; libellé au milieu.
- Placement : le côté « un » au-dessus du côté « plusieurs » ; mêmes
  règles d'annexe et de positions que le genre class (moteur partagé,
  livré au ticket précédent).

### Rendu SVG du diagramme de classes
(ticket « Rendu SVG du diagramme de classes »)

- Moteur de dessin maison (pas de Mermaid.js), partagé par les deux
  genres : mise en page déterministe par couches (l'héritage pointe
  vers le haut, deux rendus du même texte donnent les mêmes
  positions), aucun chevauchement de boîtes, routage orthogonal des
  liens qui contourne les boîtes, notes reliées en pointillé.
- Les positions de l'annexe sont respectées au pixel ; une boîte
  placée ne bouge plus quand le diagramme change ; les boîtes sans
  position sont placées sous les boîtes épinglées, et leurs positions
  calculées ne sont écrites dans l'annexe qu'à la prochaine
  modification.
- Boîte de classe à trois compartiments (annotation «…», nom en gras,
  attributs, méthodes ; compartiment vide masqué), membres en police à
  chasse fixe, statique souligné, abstrait en italique.
- Les 8 types de relation du contrat avec leur marqueur UML (triangle
  creux, losange plein/creux côté « tout », flèche ouverte, traits
  pleins ou pointillés), cardinalités près des extrémités, libellé au
  milieu du lien sur un halo lisible.
- Thème par variables CSS `--urban-class-*` : le dessin à l'écran
  référence les variables (changement de thème à chaud), l'export les
  résout.
- Chaque élément du SVG porte `data-item-id` ; les lignes non
  interprétées sont signalées par un repère discret.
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
