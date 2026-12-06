/**
 * Import PlantUML (contrat : importPlantUml, fonction pure
 * fromPlantUml) : chaque famille de constructions a sa fixture et son
 * Mermaid attendu, aucune perte silencieuse (avertissement
 * PLANTUML_UNSUPPORTED avec ligne et motif), un diagramme PlantUML
 * d'un autre genre → UNSUPPORTED_DIAGRAM, un texte cassé →
 * PLANTUML_PARSE_ERROR, et dans les deux cas le diagramme courant
 * n'est pas remplacé. Aller-retour import → export → import : même
 * modèle, identifiants compris.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import '../../src/index.ts';
import { fromPlantUml, normalizeArrow } from '../../src/convert/fromPlantUml.ts';

const fixtures = import.meta.glob('../fixtures/plantuml/*.puml', {
  query: '?raw',
  import: 'default',
  eager: true
});

const fixture = (name) => fixtures[`../fixtures/plantuml/${ name }`];

/** Extrait du corpus ossie-studio (classes.puml, 3e bloc) :
 * un diagramme de séquence PlantUML. */
const SEQUENCE_TEXT = `@startuml package_scanner_design_sequence
participant User
participant CenterService

activate User
User -> CenterService : request scan package(with scan configuration)
CenterService -> User : provide front-end to view result
deactivate User
@enduml
`;

/** Extrait du corpus ossie-studio (entite-relation.puml) :
 * un diagramme entité-relation PlantUML. */
const ER_TEXT = `@startuml
entity Customer {
    * customerId: int
    --
    email: String
}
entity Queue {
    * queueId: int
}
Queue ||--o{ Customer : "assigns"
@enduml
`;

let element;

beforeEach(() => {
  element = document.createElement('urban-class');
  element.style.width = '900px';
  element.style.height = '500px';
  document.body.appendChild(element);
});

afterEach(() => {
  element.remove();
});

describe('fromPlantUml (fonction pure)', () => {
  it('le jeu compte au moins 10 fixtures, toutes converties et chargées', () => {
    const names = Object.keys(fixtures);
    expect(names.length).toBeGreaterThanOrEqual(10);
    for (const [ path, text ] of Object.entries(fixtures)) {
      const { mermaid } = fromPlantUml(text);
      expect(mermaid.startsWith('classDiagram'), path).toBe(true);
      element.importPlantUml(text);
      expect(element.getModel().boxes.length, path).toBeGreaterThan(0);
    }
  });

  it('classes, membres et relation d\'héritage (basique)', () => {
    const { mermaid, warnings } = fromPlantUml(fixture('01-basique.puml'));
    expect(warnings).toEqual([]);
    expect(mermaid).toBe(`classDiagram
  class Animal {
    +String nom
    +int age
    +manger() void
  }
  class Chien {
    +aboyer() void
  }
  Animal <|-- Chien
`);
  });

  it('déclarations : mot-clé et stéréotype → annotation, alias, générique', () => {
    const { mermaid, warnings } = fromPlantUml(
      fixture('02-declarations.puml'));
    expect(warnings).toEqual([]);
    expect(mermaid).toContain('class Forme {\n    <<abstract>>\n    +aire()* double\n  }');
    expect(mermaid).toContain('class Dessinable {\n    <<interface>>');
    expect(mermaid).toContain('class Couleur {\n    <<enumeration>>\n    ROUGE');
    expect(mermaid).toContain('class Deprecie {\n    <<annotation>>\n  }');
    expect(mermaid).toContain('class Carre {\n    <<entity>>\n  }');
    expect(mermaid).toContain('class Paie["Service de paie"]');
    expect(mermaid).toContain('class Cache~K, V~');
  });

  it('relations : flèches, cardinalités, libellés ; couleur et direction retirées', () => {
    const { mermaid, warnings } = fromPlantUml(fixture('03-relations.puml'));
    expect(warnings).toEqual([]);
    const lines = mermaid.split('\n').slice(1, -1).map((l) => l.trim());
    expect(lines).toEqual([
      'Animal <|-- Chien',
      'Voiture *-- Moteur',
      'Equipe o-- Joueur',
      'Client --> Commande',
      'Service ..> Journal',
      'Carre ..|> Dessinable',
      'Pilote -- Voiture',
      'Config .. Lecteur',
      'Commande "1" --> "0..*" Ligne : contient',
      'Moteur --|> Piece',
      'Roue --* Voiture',
      'Badge --o Employe',
      'Client --> Panier', // couleur [#red] retirée
      'Panier --> Boutique', // direction -up-> retirée
      'Facture <.. Commande : cree' // chevron d'orientation retiré
    ]);
  });

  it('membres : visibilités, {static} → $, {abstract} → *, mots-clés Java, génériques', () => {
    const { mermaid, warnings } = fromPlantUml(fixture('04-membres.puml'));
    expect(warnings).toEqual([]);
    expect(mermaid).toContain('+String titulaire');
    expect(mermaid).toContain('-Decimal solde'); // « solde : Decimal » retourné
    expect(mermaid).toContain('#List~Mouvement~ mouvements');
    expect(mermaid).toContain('~code');
    expect(mermaid).toContain('+instance()$ Compte');
    expect(mermaid).toContain('-calculer()* Decimal');
    expect(mermaid).toContain('+deposer(montant : Decimal) void');
    expect(mermaid).toContain('retirer(montant)');
    // mots-clés en toutes lettres : public → +, private static → -…$
    expect(mermaid).toContain('+String nom');
    expect(mermaid).toContain('-int compteur$');
    expect(mermaid).toContain('#purger()* void');
  });

  it('package → namespace, relations et commentaires @id reportés à la racine', () => {
    const { mermaid, warnings } = fromPlantUml(fixture('05-package.puml'));
    expect(warnings).toEqual([]);
    expect(mermaid).toContain(
      'namespace Paiement {\n    class Facture {\n      +Decimal montant\n    }\n    class Reglement\n  }');
    // la relation du package est après le bloc, à la racine,
    // et son commentaire `' @id` la précède toujours
    expect(mermaid).toContain('  %% @r-paiement\n  Facture --> Reglement');
    const namespaceEnd = mermaid.indexOf('\n  }');
    expect(mermaid.indexOf('Facture --> Reglement'))
      .toBeGreaterThan(namespaceEnd);
  });

  it('notes : note of, note as, bloc multi-lignes joint par <br/>', () => {
    const { mermaid, warnings } = fromPlantUml(fixture('06-notes.puml'));
    expect(warnings).toEqual([]);
    expect(mermaid).toContain('note for Serveur "redémarre chaque nuit"');
    expect(mermaid).toContain('note "règle commune"');
    expect(mermaid).toContain(
      'note for Serveur "sauvegardé toutes<br/>les heures"');
  });

  it('extends / implements → relations, membres Java, accolades vides', () => {
    const { mermaid, warnings } = fromPlantUml(
      fixture('07-heritage-java.puml'));
    expect(mermaid).toContain('run(Task, Device) TestReport');
    expect(mermaid).toContain('+run(Task task) Result'); // +protected
    expect(mermaid).toContain('execute(Run) void');
    expect(mermaid).toContain('List~String~ chemins');
    expect(mermaid).toContain('Runner ..|> Moteur');
    expect(mermaid).toContain('Runner ..|> Cycle');
    expect(mermaid).toContain('Scanner --|> Runner');
    expect(mermaid).toContain('class Executeur'); // class X{}
    expect(mermaid).toContain('Scanner --> Executeur'); // flèche courte ->
    // throws et initialiseur retirés, jamais en silence
    expect(warnings.map((warning) => warning.message)).toEqual([
      'ligne 7 non convertie (« throws Exception » retiré)',
      'ligne 8 non convertie (initialiseur « = new ArrayList<>() » retiré)'
    ]);
  });

  it('corpus réel ossie-studio (TaskDataType) : 12 classes, un seul avertissement', () => {
    const { mermaid, warnings } = fromPlantUml(
      fixture('08-corpus-ossie.puml'));
    expect((mermaid.match(/^\s*class /gm) ?? []).length).toBe(12);
    expect(mermaid).toContain('class TaskState {\n    <<enumeration>>');
    expect(mermaid).toContain('AnalysisResult --|> TaskResult');
    expect(mermaid).toContain('Map~String,String~ analysisConfig');
    expect(mermaid).toContain('transformToTask(TestTaskSpec taskSpec) Task');
    expect(mermaid).toContain(
      'TestTaskSpec --> Task : transformToTask(TestTaskSpec)');
    expect(warnings.map((warning) => warning.message)).toEqual([
      'ligne 28 non convertie (initialiseur « = new ArrayList<>() » retiré)'
    ]);
  });

  it('aucune perte silencieuse : skinparam, hide, title… signalés ligne par ligne', () => {
    const { mermaid, warnings } = fromPlantUml(fixture('09-non-couvert.puml'));
    expect(mermaid).toContain('  direction LR\n');
    expect(mermaid).toContain('+valider() void');
    expect(warnings.map(({ code, line }) => ({ code, line }))).toEqual([
      { code: 'PLANTUML_UNSUPPORTED', line: 2 }, // skinparam
      { code: 'PLANTUML_UNSUPPORTED', line: 3 }, // hide circle
      { code: 'PLANTUML_UNSUPPORTED', line: 4 }, // title
      { code: 'PLANTUML_UNSUPPORTED', line: 5 }, // !define
      { code: 'PLANTUML_UNSUPPORTED', line: 6 }, // scale
      { code: 'PLANTUML_UNSUPPORTED', line: 10 }, // séparateur --
      { code: 'PLANTUML_UNSUPPORTED', line: 13 } // note on link
    ]);
    for (const warning of warnings) {
      expect(warning.message).toContain(`ligne ${ warning.line }`);
    }
  });

  it('un texte sans @startuml se convertit aussi', () => {
    const { mermaid, warnings } = fromPlantUml(
      fixture('10-sans-startuml.puml'));
    expect(warnings).toEqual([]);
    expect(mermaid).toContain('class Seule');
    expect(mermaid).toContain('Seule --> Autre');
  });

  it('normalizeArrow : formes PlantUML → flèche Mermaid canonique', () => {
    expect(normalizeArrow('<|--')).toBe('<|--');
    expect(normalizeArrow('--|>')).toBe('--|>');
    expect(normalizeArrow('^--')).toBe('<|--');
    expect(normalizeArrow('..^')).toBe('..|>');
    expect(normalizeArrow('-')).toBe('--');
    expect(normalizeArrow('->')).toBe('-->');
    expect(normalizeArrow('-[#red]->')).toBe('-->');
    expect(normalizeArrow('-up->')).toBe('-->');
    expect(normalizeArrow('*--')).toBe('*--');
    expect(normalizeArrow('--o')).toBe('--o');
    expect(normalizeArrow('<|--|>')).toBe(null); // deux décorations
    expect(normalizeArrow('||--o{')).toBe(null); // pattes IE (genre er)
  });

  it('un diagramme de séquence PlantUML → UNSUPPORTED_DIAGRAM', () => {
    expect(() => fromPlantUml(SEQUENCE_TEXT))
      .toThrowError(expect.objectContaining({ code: 'UNSUPPORTED_DIAGRAM' }));
  });

  it('un diagramme entité-relation PlantUML → UNSUPPORTED_DIAGRAM', () => {
    expect(() => fromPlantUml(ER_TEXT))
      .toThrowError(expect.objectContaining({ code: 'UNSUPPORTED_DIAGRAM' }));
  });

  it('PLANTUML_PARSE_ERROR : bloc, note ou package jamais fermé, « } » orpheline', () => {
    const cases = [
      [ 'class Ouverte {\n  +int a\n', 1 ],
      [ 'class A\nnote left of A\n  perdue\n', 2 ],
      [ 'package Vide {\nclass A\n', 1 ],
      [ 'class A\n}\n', 2 ]
    ];
    for (const [ text, line ] of cases) {
      expect(() => fromPlantUml(text), text).toThrowError(
        expect.objectContaining({ code: 'PLANTUML_PARSE_ERROR', line }));
    }
    expect(() => fromPlantUml(
      'package A {\npackage B {\n}\n}\n')).toThrowError(
      expect.objectContaining({ code: 'PLANTUML_PARSE_ERROR' }));
  });
});

describe('importMermaid (élément)', () => {
  const CLASS_TEXT = `classDiagram
  class Client {
    +String nom
  }
  Client --> Commande : passe
`;

  it('remplace le document, attribue les identifiants tout de suite, historique à zéro', () => {
    element.setSource({ mermaid: 'erDiagram\n  CLIENT ||--o{ COMMANDE : passe\n' });
    element.insertBox({ id: 'AUTRE' });
    expect(element.canUndo).toBe(true);

    const changes = [];
    element.addEventListener('urban-class-change', (event) =>
      changes.push(event.detail));
    const { warnings } = element.importMermaid(CLASS_TEXT);
    expect(warnings).toEqual([]);

    const model = element.getModel();
    expect(model.genre).toBe('class');
    expect(model.boxes.map((box) => box.id))
      .toEqual([ 'Client', 'Commande' ]);
    // identifiants matérialisés sans attendre une modification
    expect(element.getSource().mermaid).toContain('%% @');
    // l'hôte est prévenu : le document importé est à sauvegarder
    expect(changes.length).toBe(1);
    // l'historique repart de zéro
    expect(element.canUndo).toBe(false);
    expect(element.canRedo).toBe(false);
  });

  it('accepte les deux genres (exemples de la doc officielle Mermaid)', () => {
    element.importMermaid(`erDiagram
  CUSTOMER ||--o{ ORDER : places
  ORDER ||--|{ LINE-ITEM : contains
`);
    expect(element.getModel().genre).toBe('er');
    expect(element.getModel().boxes.length).toBe(3);

    element.importMermaid(`classDiagram
  Animal <|-- Duck
  Animal : +int age
  class Duck {
    +String beakColor
    +swim()
  }
`);
    expect(element.getModel().genre).toBe('class');
    expect(element.getModel().boxes.map((box) => box.id))
      .toEqual([ 'Animal', 'Duck' ]);
  });

  it('un texte illisible lève PARSE_ERROR sans remplacer le diagramme courant', () => {
    element.setSource({ mermaid: CLASS_TEXT });
    const before = element.getSource();
    const errors = [];
    element.addEventListener('urban-class-error', (event) =>
      errors.push(event.detail));
    expect(() => element.importMermaid('classDiagram\n  class A {\n    +int x\n'))
      .toThrowError(expect.objectContaining({ code: 'PARSE_ERROR' }));
    expect(() => element.importMermaid('sequenceDiagram\n  A->>B: hi\n'))
      .toThrowError(
        expect.objectContaining({ code: 'UNSUPPORTED_DIAGRAM' }));
    expect(errors.map((error) => error.code))
      .toEqual([ 'PARSE_ERROR', 'UNSUPPORTED_DIAGRAM' ]);
    expect(element.getSource()).toEqual(before);
  });

  it('readonly : READONLY émis et levé, document intact', () => {
    element.setSource({ mermaid: CLASS_TEXT });
    element.readonly = true;
    const before = element.getSource();
    const errors = [];
    element.addEventListener('urban-class-error', (event) =>
      errors.push(event.detail));
    expect(() => element.importMermaid('classDiagram\n  class X\n'))
      .toThrowError(expect.objectContaining({ code: 'READONLY' }));
    expect(() => element.importPlantUml('class X\n'))
      .toThrowError(expect.objectContaining({ code: 'READONLY' }));
    expect(errors.map((error) => error.code))
      .toEqual([ 'READONLY', 'READONLY' ]);
    element.readonly = false;
    expect(element.getSource()).toEqual(before);
  });
});

describe('importPlantUml (élément)', () => {
  it('convertit puis charge ; les avertissements sont aussi émis en urban-class-error', () => {
    const errors = [];
    element.addEventListener('urban-class-error', (event) =>
      errors.push(event.detail));
    const { warnings } = element.importPlantUml(
      fixture('07-heritage-java.puml'));
    expect(element.getModel().boxes.map((box) => box.id))
      .toEqual([ 'Moteur', 'Runner', 'Cycle', 'Scanner', 'Executeur' ]);
    expect(warnings.filter((warning) =>
      warning.code === 'PLANTUML_UNSUPPORTED').length).toBe(2);
    expect(errors.map((error) => error.code))
      .toEqual([ 'PLANTUML_UNSUPPORTED', 'PLANTUML_UNSUPPORTED' ]);
    expect(errors[0].line).toBe(7);
  });

  it('un PlantUML d\'un autre genre ne remplace pas le diagramme courant', () => {
    element.setSource({ mermaid: 'classDiagram\n  class Garde\n' });
    const before = element.getSource();
    const errors = [];
    element.addEventListener('urban-class-error', (event) =>
      errors.push(event.detail));
    expect(() => element.importPlantUml(SEQUENCE_TEXT)).toThrowError(
      expect.objectContaining({ code: 'UNSUPPORTED_DIAGRAM' }));
    expect(() => element.importPlantUml(
      'class Ouverte {\n  +int a\n')).toThrowError(
      expect.objectContaining({ code: 'PLANTUML_PARSE_ERROR' }));
    expect(errors.map((error) => error.code))
      .toEqual([ 'UNSUPPORTED_DIAGRAM', 'PLANTUML_PARSE_ERROR' ]);
    expect(element.getSource()).toEqual(before);
  });

  it('aller-retour import → export → import : même modèle, identifiants compris', () => {
    element.importPlantUml(fixture('08-corpus-ossie.puml'));
    const first = element.getModel();
    const exported = element.exportPlantUml();
    // les identifiants voyagent en commentaires `' @…`
    expect(exported).toContain("' @");

    element.importPlantUml(exported);
    const second = element.getModel();
    expect(second.boxes.map((box) => box.id))
      .toEqual(first.boxes.map((box) => box.id));
    expect(second.relations.map((relation) => relation.id))
      .toEqual(first.relations.map((relation) => relation.id));
    expect(second).toEqual(first);

    // et le deuxième export est identique au premier (point fixe)
    expect(element.exportPlantUml()).toBe(exported);
  });
});
