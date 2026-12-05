/**
 * Test de fumée du site de démonstration construit (dist-site) :
 * sert le dossier en HTTP, ouvre la page en Chromium headless et
 * vérifie le contenu de démonstration — l'exemple « classes » est
 * chargé dans l'élément, la réécriture sans perte (onglet Mermaid),
 * l'annexe et le modèle, puis l'exemple entité-relation.
 *
 * Usage : node scripts/smoke-site.mjs [dist-site]
 */

import { chromium } from 'playwright';
import http from 'node:http';
import path from 'node:path';
import { readFileSync } from 'node:fs';

const ROOT = process.argv[2] ?? 'dist-site';
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.mmd': 'text/plain', '.yaml': 'text/yaml', '.map': 'application/json',
  '.json': 'application/json'
};

const server = http.createServer((request, response) => {
  let relative = decodeURIComponent(request.url.split('?')[0]);
  if (relative.endsWith('/')) {
    relative += 'index.html';
  }
  try {
    const data = readFileSync(path.join(ROOT, relative));
    response.setHeader('content-type',
      MIME[path.extname(relative)] ?? 'application/octet-stream');
    response.end(data);
  } catch {
    response.statusCode = 404;
    response.end('not found');
  }
});

const failures = [];
const check = (label, ok) => {
  console.log((ok ? 'ok  ' : 'FAIL') + ' — ' + label);
  if (!ok) {
    failures.push(label);
  }
};

server.listen(0, async () => {
  const port = server.address().port;
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined,
    args: [ '--no-sandbox' ]
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 800 }
    });
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(String(error)));

    const textOf = (id) => page.evaluate(
      (target) => document.getElementById(target)?.textContent ?? '', id);

    await page.goto(`http://127.0.0.1:${ port }/`);
    await page.waitForFunction(() =>
      (document.getElementById('source-mermaid')?.textContent ?? '')
        .includes('classDiagram'));

    const expected = readFileSync(
      path.join(ROOT, 'classes.mmd'), 'utf8');
    check('l’exemple « classes » est chargé, réécrit sans perte',
      await textOf('source-mermaid') === expected);

    const svgCount = await page.evaluate(() =>
      document.getElementById('editeur')
        ?.shadowRoot?.querySelectorAll('svg').length ?? 0);
    check('le dessin SVG est rendu dans le Shadow DOM', svgCount > 0);

    const annexe = await textOf('source-annexe');
    check('l’onglet Annexe montre les positions',
      annexe.includes('position') && annexe.includes('Commande'));

    const modele = await textOf('modele');
    check('l’onglet Modèle expose getModel()',
      modele.includes('"genre": "class"')
      && modele.includes('"boxes"'));

    // les onglets basculent bien l'affichage (un seul panneau visible)
    const visiblePanels = () => page.evaluate(() =>
      [ ...document.querySelectorAll('[data-panneau]') ]
        .filter((panel) => panel.getBoundingClientRect().height > 0)
        .map((panel) => panel.dataset.panneau));
    check('au chargement, seul le panneau Propriétés est visible',
      (await visiblePanels()).join(',') === 'proprietes');
    check('rien n’est sélectionné : la grille montre le diagramme',
      (await textOf('grille')).includes('Diagramme'));
    await page.click('[data-onglet="annexe"]');
    check('cliquer l’onglet Annexe affiche le panneau Annexe seul',
      (await visiblePanels()).join(',') === 'annexe');
    await page.click('[data-onglet="modele"]');
    check('cliquer l’onglet Modèle affiche le panneau Modèle seul',
      (await visiblePanels()).join(',') === 'modele');

    // cliquer un élément du dessin remplit la grille de propriétés
    await page.evaluate(() => {
      document.getElementById('editeur').shadowRoot
        .querySelector('[data-item-id="Client"]')
        .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    check('cliquer une boîte ouvre l’onglet Propriétés',
      (await visiblePanels()).join(',') === 'proprietes');
    const grille = await textOf('grille');
    // le nom est désormais un champ éditable : sa valeur n'est pas
    // dans le textContent
    const nomValue = await page.evaluate(() => {
      const label = [ ...document.querySelectorAll('#grille label') ]
        .find((candidate) => candidate.textContent === 'Nom');
      return label === undefined
        ? ''
        : document.getElementById(label.htmlFor).value;
    });
    check('la grille montre l’élément cliqué (Classe, Client)',
      grille.includes('Classe') && nomValue === 'Client');
    const highlighted = await page.evaluate(() =>
      document.getElementById('editeur').shadowRoot
        .querySelectorAll('[data-selected]').length);
    check('l’élément cliqué est surligné dans le dessin',
      highlighted > 0);

    // le libellé s'édite dans la grille (update(id, { label }))
    await page.evaluate(() => {
      const label = [ ...document.querySelectorAll('#grille label') ]
        .find((candidate) => candidate.textContent === 'Libellé');
      const input = document.getElementById(label.htmlFor);
      input.value = 'Client fidèle';
      input.dispatchEvent(new Event('change'));
    });
    check('le libellé s’édite dans la grille (update(id, { label }))',
      (await textOf('source-mermaid'))
        .includes('class Client["Client fidèle"]'));
    await page.keyboard.press('Escape');
    await page.click('[data-onglet="mermaid"]');

    // exemple entité-relation
    await page.click('[data-exemple="datasets"]');
    await page.waitForFunction(() =>
      (document.getElementById('source-mermaid')?.textContent ?? '')
        .includes('erDiagram'));
    const expectedEr = readFileSync(
      path.join(ROOT, 'datasets.mmd'), 'utf8');
    check('l’exemple entité-relation est chargé, réécrit sans perte',
      await textOf('source-mermaid') === expectedEr);
    check('le modèle passe au genre er',
      (await textOf('modele')).includes('"genre": "er"'));

    // boîte à outils (démo) : objets JSON Schema, filtre, dépôt
    await page.waitForFunction(() =>
      document.querySelectorAll('#outils-liste .outil').length > 0);
    const outils = await page.evaluate(() =>
      document.querySelectorAll('#outils-liste .outil').length);
    check('la boîte à outils liste les objets JSON Schema', outils === 6);
    await page.fill('#outils-filtre', 'facture');
    const filtres = await page.evaluate(() =>
      document.querySelectorAll('#outils-liste .outil').length);
    check('le filtre de la boîte à outils réduit la liste',
      filtres === 1);
    await page.fill('#outils-filtre', '');

    // dépôt en mode « référence » (défaut) : la boîte pointe le
    // schéma, le contenu se résout au chargement (schemaResolver)
    const drop = (name) => page.evaluate((outil) => {
      const transfer = new DataTransfer();
      transfer.setData('text/plain', outil);
      document.getElementById('editeur').dispatchEvent(new DragEvent(
        'drop', { bubbles: true, dataTransfer: transfer }));
    }, name);
    await drop('adresse');
    const apresDepot = await textOf('source-mermaid');
    check('déposer « Adresse » (mode référence) insère la boîte SANS'
      + ' attributs dans le Mermaid',
      apresDepot.includes('ADRESSE["Adresse"]')
      && !apresDepot.includes('string pays'));
    check('l’annexe marque le contenu en référence',
      (await textOf('source-annexe')).includes('contenu: reference'));
    await page.waitForFunction(() =>
      document.getElementById('editeur').shadowRoot
        .querySelectorAll('[data-item-id^="ADRESSE#"]').length > 0);
    check('le dessin montre le contenu résolu par schemaResolver',
      true);
    check('l’objet déposé est sélectionné, la grille le montre',
      (await visiblePanels()).join(',') === 'proprietes'
      && (await textOf('grille')).includes('Entité'));

    // objet référencé : décocher une propriété l'exclut du dessin
    const adresseRows = () => page.evaluate(() =>
      document.getElementById('editeur').shadowRoot
        .querySelectorAll('[data-item-id^="ADRESSE#"]').length);
    const avantExclusion = await adresseRows();
    await page.waitForFunction(() => document.getElementById('grille')
      .textContent.includes('Propriétés affichées'));
    check('la grille d’un objet référencé liste ses propriétés'
      + ' affichées (résolues)', avantExclusion > 0);
    await page.evaluate(() => {
      document.querySelector('#grille input[data-nom="pays"]').click();
    });
    await page.waitForFunction((expected) =>
      document.getElementById('editeur').shadowRoot
        .querySelectorAll('[data-item-id^="ADRESSE#"]')
        .length === expected, avantExclusion - 1);
    check('décocher une propriété l’exclut du dessin'
      + ' (annexe proprietes_exclues)',
      (await textOf('source-annexe')).includes('proprietes_exclues'));
    check('le Mermaid ne porte toujours aucun attribut résolu',
      !(await textOf('source-mermaid')).includes('pays'));

    // bouton « Recharger » : re-setSource, le contenu se re-résout,
    // exclusions et positions conservées
    await page.click('#recharger');
    await page.waitForFunction((expected) =>
      document.getElementById('editeur').shadowRoot
        .querySelectorAll('[data-item-id^="ADRESSE#"]')
        .length === expected, avantExclusion - 1);
    check('« Recharger » re-résout le contenu référencé', true);

    // mode « photo » : les champs sont copiés dans le document
    await page.click('#mode-photo');
    await drop('facture');
    const apresPhoto = await textOf('source-mermaid');
    check('mode photo : les champs du schéma deviennent des attributs'
      + ' (insertMember)',
      apresPhoto.includes('FACTURE["Facture"]')
      && apresPhoto.includes('string numero PK')
      && apresPhoto.includes('string commande_numero FK'));

    // relation par clefs d'objet : clef de la photo ($id) vers la
    // clef de la référence (nom de fichier)
    await page.evaluate(() => {
      document.getElementById('editeur').insertRelation({
        from: { cle: 'https://exemple.ossie/schemas/facture.json' },
        to: { cle: 'adresse' },
        label: 'adressée à'
      });
    });
    check('insertRelation accepte des clefs d’objet ({ cle })',
      (await textOf('source-mermaid'))
        .includes('FACTURE ||--o{ ADRESSE : "adressée à"'));

    // tracé d'un lien : poignée → urban-class-connect → popup démo
    await page.waitForFunction(() =>
      document.getElementById('editeur').shadowRoot
        .querySelector('.uc-handle[data-connect-from="PRODUIT"]') !== null);
    await page.evaluate(() => {
      const root = document.getElementById('editeur').shadowRoot;
      const send = (type, target, init = {}) => target.dispatchEvent(
        new PointerEvent(type, { bubbles: true, pointerId: 3, ...init }));
      send('pointerdown',
        root.querySelector('.uc-handle[data-connect-from="PRODUIT"]'));
      send('pointermove', root.querySelector('.urban-class-scroll'),
        { clientX: 40, clientY: 40 });
      send('pointerup', root.querySelector('[data-item-id="CLIENT"]'));
    });
    await page.waitForSelector('#relation-dialogue[open]');
    await page.fill('#relation-libelle', 'vendu à');
    await page.click('#relation-ok');
    // l'événement close d'un <dialog> est asynchrone : attendre
    await page.waitForFunction(() =>
      (document.getElementById('source-mermaid')?.textContent ?? '')
        .includes('PRODUIT }o--|| CLIENT : "vendu à"'));
    check('tirer un lien ouvre la popup démo ; apply insère'
      + ' PRODUIT }o--|| CLIENT (départ = côté « plusieurs »)', true);

    // déposer un objet déjà présent : signalé, rien d'inséré
    await drop('produit');
    check('déposer un objet déjà présent le signale (DUPLICATE_ID)',
      (await textOf('messages')).includes('déjà dans le diagramme')
      && !(await textOf('source-mermaid')).includes('PRODUIT["Produit"]'));

    // double-clic sur une boîte : l'éditeur sur place s'ouvre
    await page.evaluate(() => {
      document.getElementById('editeur').shadowRoot
        .querySelector('[data-item-id="CLIENT"]')
        .dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });
    await page.waitForFunction(() =>
      document.getElementById('editeur').shadowRoot
        .querySelector('.urban-class-inline') !== null);
    check('double-clic sur une boîte : le libellé s’édite sur place',
      true);
    await page.keyboard.press('Escape');

    // outils d'objet : le chevron de FACTURE déplie le panneau, son
    // outil Supprimer (démo) retire la boîte et ses relations
    await page.waitForFunction(() =>
      document.getElementById('editeur').shadowRoot
        .querySelector('[data-tools-for="FACTURE"]') !== null);
    await page.evaluate(() => {
      document.getElementById('editeur').shadowRoot
        .querySelector('[data-tools-for="FACTURE"]')
        .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await page.waitForFunction(() =>
      document.getElementById('editeur').shadowRoot
        .querySelector('.urban-class-tools'
          + ' button[title="Supprimer du diagramme"]') !== null);
    await page.evaluate(() => {
      document.getElementById('editeur').shadowRoot
        .querySelector('.urban-class-tools'
          + ' button[title="Supprimer du diagramme"]').click();
    });
    await page.waitForFunction(() =>
      !(document.getElementById('source-mermaid')?.textContent ?? 'x')
        .includes('FACTURE'));
    check('le chevron d’outils supprime FACTURE (urban-class-tool →'
      + ' remove), relations comprises',
      (await textOf('messages')).includes('supprimé du diagramme'));

    // le bouton Annuler de la barre restaure la boîte supprimée
    await page.evaluate(() => {
      document.getElementById('editeur').shadowRoot
        .querySelector('button[title^="Annuler"]').click();
    });
    await page.waitForFunction(() =>
      (document.getElementById('source-mermaid')?.textContent ?? '')
        .includes('FACTURE ||--o{ ADRESSE'));
    check('le bouton Annuler de la barre restaure FACTURE et sa'
      + ' relation', true);

    // références du diagramme : la grille « Diagramme » rattache une
    // liste d'objets de l'hôte (annexe diagram.references)
    await page.evaluate(() => {
      document.getElementById('editeur').shadowRoot
        .querySelector('.urban-class-scroll')
        .dispatchEvent(new KeyboardEvent('keydown', {
          key: 'Escape', bubbles: true
        }));
    });
    await page.waitForSelector('.grille-ajouter');
    await page.click('.grille-ajouter');
    await page.fill('.grille-reference input[aria-label="Clé de l’objet"]',
      'DOM-COMMANDE');
    await page.fill('.grille-reference input[aria-label="Type de l’objet"]',
      'domaine');
    await page.keyboard.press('Tab');
    await page.waitForFunction(() =>
      (document.getElementById('source-annexe')?.textContent ?? '')
        .includes('DOM-COMMANDE'));
    const annexeRefs = await textOf('source-annexe');
    check('« + Rattacher un objet » écrit diagram.references dans'
      + ' l’annexe (updateDiagram)',
      annexeRefs.includes('references')
      && annexeRefs.includes('DOM-COMMANDE')
      && annexeRefs.includes('domaine'));

    // boîte à outils intégrée : armer « Entité », poser au clic, le
    // nom par défaut passe en édition sur place, le valider renomme
    await page.click('.urban-class-toolbox button:has-text("Entité")');
    await page.waitForSelector('.urban-class-insert-hint');
    await page.evaluate(() => {
      const scroll = document.getElementById('editeur').shadowRoot
        .querySelector('.urban-class-scroll');
      const rect = scroll.getBoundingClientRect();
      scroll.dispatchEvent(new MouseEvent('click', {
        bubbles: true,
        clientX: rect.left + 40,
        clientY: rect.bottom - 40
      }));
    });
    await page.waitForSelector('.urban-class-inline');
    check('la palette intégrée pose ENTITE1 au clic, nom en édition'
      + ' sur place',
      (await textOf('source-mermaid')).includes('ENTITE1'));
    await page.fill('.urban-class-inline', 'PAYS');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() =>
      (document.getElementById('source-mermaid')?.textContent ?? '')
        .includes('PAYS'));
    check('valider le nom renomme la boîte posée (ENTITE1 → PAYS)',
      !(await textOf('source-mermaid')).includes('ENTITE1'));

    // touche Suppr : la boîte sélectionnée part
    await page.waitForFunction(() =>
      document.getElementById('editeur').shadowRoot
        .querySelector('[data-item-id="PAYS"]') !== null);
    await page.evaluate(() => {
      const root = document.getElementById('editeur').shadowRoot;
      root.querySelector('[data-item-id="PAYS"]')
        .dispatchEvent(new MouseEvent('click', { bubbles: true }));
      root.querySelector('.urban-class-scroll')
        .dispatchEvent(new KeyboardEvent('keydown', {
          key: 'Delete', bubbles: true
        }));
    });
    await page.waitForFunction(() =>
      !(document.getElementById('source-mermaid')?.textContent ?? 'x')
        .includes('PAYS'));
    check('Suppr retire la boîte sélectionnée', true);

    // renommer par la grille : toutes les relations suivent
    await page.evaluate(() => {
      document.getElementById('editeur').shadowRoot
        .querySelector('[data-item-id="CLIENT"]')
        .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await page.waitForFunction(() => [ ...document
      .querySelectorAll('#grille label') ]
      .some((label) => label.textContent === 'Nom'));
    await page.evaluate(() => {
      const label = [ ...document.querySelectorAll('#grille label') ]
        .find((candidate) => candidate.textContent === 'Nom');
      const input = document.getElementById(label.htmlFor);
      input.value = 'ACHETEUR';
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.waitForFunction(() =>
      (document.getElementById('source-mermaid')?.textContent ?? '')
        .includes('ACHETEUR ||--o{ COMMANDE : passe'));
    check('renommer dans la grille réécrit les relations'
      + ' (CLIENT → ACHETEUR)',
      (await textOf('source-mermaid'))
        .includes('PRODUIT }o--|| ACHETEUR : "vendu à"'));

    // glisser une boîte : elle suit le pointeur, et au relâchement sa
    // position s'écrit dans l'annexe (onglet Annexe à jour)
    const annexeBefore = await textOf('source-annexe');
    const grab = await page.evaluate(() => {
      const rect = document.getElementById('editeur').shadowRoot
        .querySelector('[data-item-id="ACHETEUR"] rect');
      const client = rect.getBoundingClientRect();
      return {
        x: client.x + client.width / 2,
        y: client.y + 12,
        boxX: Number(rect.getAttribute('x'))
      };
    });
    await page.mouse.move(grab.x, grab.y);
    await page.mouse.down();
    await page.mouse.move(grab.x + 80, grab.y + 48, { steps: 5 });
    await page.mouse.up();
    await page.waitForFunction((before) => {
      const rect = document.getElementById('editeur').shadowRoot
        .querySelector('[data-item-id="ACHETEUR"] rect');
      return rect !== null && Number(rect.getAttribute('x')) !== before;
    }, grab.boxX);
    await page.waitForFunction((before) => {
      const position = document.getElementById('editeur').getSource()
        .extend?.items?.ACHETEUR?.position;
      const annexe = document
        .getElementById('source-annexe')?.textContent ?? '';
      return position !== undefined && annexe !== before
        && annexe.includes('x: ' + position.x);
    }, annexeBefore);
    check('glisser une boîte la déplace et écrit sa position dans'
      + ' l’annexe (onglet à jour)', true);

    // bouton « Réorganiser » : tout le diagramme se range, chaque
    // boîte a sa position dans l'annexe
    await page.evaluate(() => {
      const root = document.getElementById('editeur').shadowRoot;
      [ ...root.querySelectorAll('.urban-class-bar button') ]
        .find((button) => button.textContent === 'Réorganiser')
        .click();
    });
    await page.waitForFunction(() => {
      const editor = document.getElementById('editeur');
      const items = editor.getSource().extend?.items ?? {};
      return editor.getModel().boxes
        .every((box) => items[box.id]?.position !== undefined);
    });
    check('« Réorganiser » range tout le diagramme et écrit chaque'
      + ' position dans l’annexe', true);

    // exports au standard urban-* : les boutons existent,
    // exportDiagram rend un vrai PNG de l'exemple entité-relation
    // chargé, et refuse PlantUML pour ce genre (code stable)
    const exports_ = await page.evaluate(async () => {
      const editor = document.getElementById('editeur');
      const png = await editor.exportDiagram({ format: 'png' });
      const refused = await editor.exportDiagram({ format: 'plantuml' })
        .then(() => null, (error) => error.code);
      return {
        buttons: [ 'dl-puml', 'dl-svg', 'dl-png' ]
          .every((id) => document.getElementById(id) !== null),
        png: png.content instanceof Uint8Array
          && png.content[0] === 0x89 && png.content[1] === 0x50
          && png.filename === 'er.png',
        refused
      };
    });
    check('les boutons .puml / .svg / .png sont là', exports_.buttons);
    check('exportDiagram rend un vrai PNG (signature, nom er.png)',
      exports_.png);
    check('PlantUML refusé sur un erDiagram (EXPORT_GENRE_UNKNOWN)',
      exports_.refused === 'EXPORT_GENRE_UNKNOWN');

    // import PlantUML : « Fichier local… » accepte un .puml, le
    // convertit (importPlantUml) et remplace le diagramme chargé
    await page.setInputFiles('#fichier-local', {
      name: 'facturation.puml',
      mimeType: 'text/plain',
      buffer: Buffer.from(`@startuml
interface Payable {
  +total() : Decimal
}
class Facture implements Payable {
  +Decimal montant
}
skinparam handwritten true
Facture --> Client : adressée à
@enduml
`)
    });
    await page.waitForFunction(() =>
      (document.getElementById('source-mermaid')?.textContent ?? '')
        .includes('classDiagram'));
    const importedMermaid = await textOf('source-mermaid');
    check('« Fichier local… » importe un .puml (importPlantUml)',
      importedMermaid.includes('<<interface>>')
      && importedMermaid.includes('Facture ..|> Payable')
      && importedMermaid.includes('Facture --> Client : adressée à'));
    check('l’import signale ce qui n’est pas converti (skinparam)',
      (await textOf('messages')).includes('1 avertissement'));
    check('le modèle repasse au genre class',
      (await textOf('modele')).includes('"genre": "class"'));

    check('aucune erreur JavaScript', pageErrors.length === 0);
    if (pageErrors.length > 0) {
      console.log('   erreurs :', pageErrors.slice(0, 3).join(' // '));
    }
  } catch (error) {
    failures.push('exception : ' + error);
    console.error(error);
  } finally {
    await browser.close();
    server.close();
  }

  if (failures.length > 0) {
    console.error(`\n${ failures.length } échec(s)`);
    process.exit(1);
  }
  console.log('\nsmoke du site : tout passe');
});
