/**
 * Export des boîtes par référence (ticket 3e20ee3d, demandé pour
 * Ossie-studio) : l'image exportée (SVG, PNG) montre le contenu
 * résolu par schemaResolver, comme le dessin affiché. Les exports
 * texte (Mermaid, PlantUML) restent ceux du document, qui n'écrit
 * jamais ce contenu.
 */

import { beforeEach, describe, expect, it } from 'vitest';

import { exportDocument } from '../../src/index.ts';

const frames = () => new Promise((resolve) => {
  requestAnimationFrame(() => requestAnimationFrame(resolve));
});

beforeEach(() => {
  document.body.innerHTML = '';
});

/** Le cas du ticket : deux boîtes par référence, avec position. */
const ER = `erDiagram
  Livre["Livre"]
  Auteur["Auteur"]
`;

const ANNEXE = {
  version: 1,
  items: {
    Livre: {
      contenu: 'reference',
      position: { x: 40, y: 40 },
      reference: { cle: 'bibli/Livre', type: 'dataset', nom: 'Livre' }
    },
    Auteur: {
      contenu: 'reference',
      position: { x: 320, y: 40 },
      reference: { cle: 'bibli/Auteur', type: 'dataset', nom: 'Auteur' }
    }
  }
};

const SCHEMAS = {
  'bibli/Livre': {
    title: 'Livre',
    type: 'object',
    properties: {
      id: { type: 'string' },
      auteur_id: { type: 'string' },
      titre_original: { type: 'string' }
    }
  },
  'bibli/Auteur': {
    title: 'Auteur',
    type: 'object',
    properties: { id: { type: 'string' }, nom_de_plume: { type: 'string' } }
  }
};

const ATTRIBUTS = [ 'auteur_id', 'titre_original', 'nom_de_plume' ];

/** Résolveur du ticket ; `delai` en ms, `echec` : clés refusées. */
const resolveur = ({ delai = 0, echec = [] } = {}) => (reference) =>
  new Promise((resolve, reject) => {
    setTimeout(() => {
      if (echec.includes(reference.cle)) {
        reject(new Error(`schéma introuvable : ${ reference.cle }`));
      } else {
        resolve(SCHEMAS[reference.cle]);
      }
    }, delai);
  });

/** Élément en lecture seule, structure host, comme dans Ossie ; avec
 * `attendre`, attend urban-class-resolved. */
async function monter(mermaid, extend, resolver, { attendre = true } = {}) {
  const element = document.createElement('urban-class');
  element.style.display = 'block';
  element.style.width = '900px';
  element.style.height = '600px';
  document.body.appendChild(element);
  element.readonly = true;
  element.setAttribute('structure', 'host');
  element.schemaResolver = resolver;
  const resolu = new Promise((resolve) => {
    element.addEventListener('urban-class-resolved',
      (event) => resolve(event.detail), { once: true });
  });
  element.setSource({ mermaid, extend });
  element.zoom = 1;
  if (attendre) {
    await resolu;
    await frames();
  }
  return { element, resolu };
}

/** Les textes dessinés dans la racine fantôme. */
const textesAffiches = (element) => [ ...element.shadowRoot
  .querySelectorAll('svg text') ].map((node) => node.textContent);

function pngSize(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset,
    bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

describe('export des boîtes par référence (3e20ee3d)', () => {
  it('SVG : les attributs résolus de chaque boîte, comme le dessin affiché', async () => {
    const { element, resolu } = await monter(ER, ANNEXE, resolveur());
    expect(await resolu).toEqual({ failed: [] });
    const affiches = textesAffiches(element);
    for (const nom of ATTRIBUTS) {
      expect(affiches).toContain(nom);
    }

    const result = await element.exportDiagram(
      { format: 'svg', genre: 'diagram' });
    for (const nom of ATTRIBUTS) {
      expect(result.content).toContain(`>${ nom }<`);
    }
    expect(result.warnings).toEqual([]);
    // les attributs résolus sont comptés comme exportés
    expect(result.counts.exported).toEqual({ box: 2, member: 5 });
  });

  it('PNG : l\'image montre le contenu (boîtes à la taille du dessin)', async () => {
    const { element } = await monter(ER, ANNEXE, resolveur());
    const png = await element.exportDiagram({ format: 'png' });
    const svg = await element.exportDiagram({ format: 'svg' });
    const height = Number(svg.content.match(/height="([\d.]+)"/)[1]);
    expect(pngSize(png.content).height).toBe(Math.round(height * 2));

    // sans le contenu (fonction pure, sans résolveur), l'image est
    // plus basse : les boîtes n'ont que leur titre
    const vide = await exportDocument(
      { mermaid: ER, extend: ANNEXE }, { format: 'png' });
    expect(pngSize(png.content).height)
      .toBeGreaterThan(pngSize(vide.content).height);
  });

  it('demandé pendant la résolution : l\'export l\'attend et montre le contenu', async () => {
    const { element, resolu } = await monter(ER, ANNEXE,
      resolveur({ delai: 300 }), { attendre: false });
    let resolved = false;
    resolu.then(() => {
      resolved = true;
    });
    const result = await element.exportDiagram({ format: 'svg' });
    expect(resolved).toBe(true);
    for (const nom of ATTRIBUTS) {
      expect(result.content).toContain(`>${ nom }<`);
    }
  });

  it('résolution en échec : la boîte sort comme le dessin la montre, titre seul', async () => {
    const { element, resolu } = await monter(ER, ANNEXE,
      resolveur({ echec: [ 'bibli/Auteur' ] }));
    expect(await resolu).toEqual({ failed: [ 'Auteur' ] });
    const result = await element.exportDiagram({ format: 'svg' });
    expect(result.content).toContain('>auteur_id<');
    expect(result.content).not.toContain('nom_de_plume');
    expect(result.content).toContain('>Auteur<');
    expect(result.counts.exported).toEqual({ box: 2, member: 3 });
  });

  it('exportSvg() et getDiagramSvg() montrent aussi le contenu résolu', async () => {
    const { element } = await monter(ER, ANNEXE, resolveur());
    for (const svg of [ await element.exportSvg(),
      await element.getDiagramSvg() ]) {
      for (const nom of ATTRIBUTS) {
        expect(svg).toContain(`>${ nom }<`);
      }
    }
  });

  it('exports texte : le document seul, jamais le contenu résolu', async () => {
    const { element } = await monter(ER, ANNEXE, resolveur());
    const mermaid = await element.exportDiagram({ format: 'mermaid' });
    for (const nom of ATTRIBUTS) {
      expect(mermaid.content).not.toContain(nom);
    }
    expect(mermaid.counts.exported).toEqual({ box: 2 });

    document.body.innerHTML = '';
    const classes = await monter('classDiagram\n  class Livre\n', {
      version: 1,
      items: { Livre: { contenu: 'reference',
        reference: { cle: 'bibli/Livre', type: 'dataset' } } }
    }, resolveur());
    expect(classes.element.getModel().boxes[0].members.length).toBe(3);
    const puml = await classes.element.exportDiagram({ format: 'plantuml' });
    expect(puml.content).not.toContain('auteur_id');
  });

  it('exportDocument (sans élément, sans résolveur) : inchangée, titres seuls', async () => {
    const result = await exportDocument(
      { mermaid: ER, extend: ANNEXE }, { format: 'svg' });
    expect(result.content).toContain('>Livre<');
    for (const nom of ATTRIBUTS) {
      expect(result.content).not.toContain(nom);
    }
  });

  it('sans boîte par référence : export identique à la fonction pure', async () => {
    const mermaid = `erDiagram
  CLIENT {
    string id PK
  }
  COMMANDE {
    string id PK
  }
  CLIENT ||--o{ COMMANDE : passe
`;
    const extend = { version: 1, items: {
      CLIENT: { position: { x: 40, y: 40 } },
      COMMANDE: { position: { x: 40, y: 200 } }
    } };
    const { element } = await monter(mermaid, extend, null,
      { attendre: false });
    await frames();
    for (const format of [ 'svg', 'png' ]) {
      const live = await element.exportDiagram({ format });
      const pure = await exportDocument({ mermaid, extend }, { format });
      expect(live.content).toEqual(pure.content);
    }
  });
});
