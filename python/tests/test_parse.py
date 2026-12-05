"""Comportement de ``urban_class.parse`` (lecture seule) : genres,
orientation canonique des relations, identifiants, annexe, erreurs
typées. La parité exacte avec le parseur TypeScript est testée à part
(test_parity.py, sur les fixtures partagées)."""

import pytest

from urban_class import UrbanClassError, parse


# ---------------------------------------------------------------------
# Genre class
# ---------------------------------------------------------------------

def test_class_model_boxes_and_members():
    model = parse("""classDiagram
  class Compte {
    <<entity>>
    +String titulaire
    +instance()$ Compte
    -calculer(mois int)* Decimal
  }
  Compte : +fermer() bool
""")
    assert model["genre"] == "class"
    (box,) = model["boxes"]
    assert box["id"] == "Compte"
    assert box["annotation"] == "entity"
    attribute, static, abstract, inline = box["members"]
    assert attribute == {
        "kind": "attribute", "id": "Compte#0", "visibility": "+",
        "name": "titulaire", "type": "String", "parameters": None,
        "classifier": None, "extend": {},
    }
    assert static["kind"] == "method"
    assert static["classifier"] == "static"
    assert static["type"] == "Compte"
    assert abstract["classifier"] == "abstract"
    assert abstract["parameters"] == "mois int"
    assert inline["id"] == "Compte#3"
    assert inline["name"] == "fermer"


def test_class_relations_canonical_orientation():
    model = parse("""classDiagram
  Animal <|-- Chien
  Chat --|> Animal
  Commande "1" *-- "1..*" Ligne : contient
  Piece --* Moteur
  Service ..> Journal
""")
    by_type = {}
    for relation in model["relations"]:
        by_type.setdefault(relation["type_class"], []).append(relation)
    first, second = by_type["inheritance"]
    # le triangle est côté « to » : l'enfant est « from »
    assert (first["from"], first["to"]) == ("Chien", "Animal")
    assert (second["from"], second["to"]) == ("Chat", "Animal")
    # le losange est côté « from » : le tout est « from »
    (composition1, composition2) = by_type["composition"]
    assert (composition1["from"], composition1["to"]) \
        == ("Commande", "Ligne")
    assert composition1["cardinality_class"] \
        == {"from": "1", "to": "1..*"}
    assert composition1["label"] == "contient"
    assert (composition2["from"], composition2["to"]) \
        == ("Moteur", "Piece")
    (dependency,) = by_type["dependency"]
    assert (dependency["from"], dependency["to"]) \
        == ("Service", "Journal")
    # les classes implicites des relations existent comme boîtes
    assert {box["id"] for box in model["boxes"]} == {
        "Animal", "Chien", "Chat", "Commande", "Ligne", "Piece",
        "Moteur", "Service", "Journal",
    }


def test_namespace_notes_direction_and_entities_decode():
    model = parse("""classDiagram
  direction LR
  namespace Ventes {
    class Commande
  }
  %% @n-1
  note for Commande "deux#59; mots"
""")
    assert model["direction"] == "LR"
    (box,) = model["boxes"]
    assert box["namespace"] == "Ventes"
    (note,) = model["notes"]
    assert note["id"] == "n-1"
    assert note["for"] == "Commande"
    assert note["text"] == "deux; mots"


# ---------------------------------------------------------------------
# Genre er
# ---------------------------------------------------------------------

def test_er_model_cardinalities_and_attributes():
    model = parse("""erDiagram
  CLIENT ||--o{ COMMANDE : passe
  COMMANDE ||..|{ LIGNE : contient
  CLIENT {
    string id PK "identifiant"
    string nom
  }
""")
    assert model["genre"] == "er"
    passe, contient = model["relations"]
    assert passe["cardinality_er"] == {
        "from": "exactly-one", "to": "zero-or-more"}
    assert passe["identifying"] is True
    assert contient["identifying"] is False
    client = next(box for box in model["boxes"]
                  if box["id"] == "CLIENT")
    assert client["attributes"][0] == {
        "kind": "attribute", "id": "CLIENT#0", "type": "string",
        "name": "id", "keys": ["PK"], "comment": "identifiant",
        "extend": {},
    }
    # entités implicites des relations
    assert {box["id"] for box in model["boxes"]} == {
        "CLIENT", "COMMANDE", "LIGNE"}


def test_er_text_notation():
    model = parse(
        "erDiagram\n"
        "  CLIENT only one optionally to zero or more COMMANDE"
        " : passe\n")
    (relation,) = model["relations"]
    assert relation["cardinality_er"] == {
        "from": "exactly-one", "to": "zero-or-more"}
    assert relation["identifying"] is False


# ---------------------------------------------------------------------
# Identifiants
# ---------------------------------------------------------------------

def test_generated_ids_are_deterministic_and_duplicates_regenerate():
    text = """classDiagram
  A --> B
  %% @r-dup
  B --> C
  %% @r-dup
  C --> D
"""
    first = parse(text)
    second = parse(text)
    ids = [relation["id"] for relation in first["relations"]]
    assert ids == [relation["id"] for relation in second["relations"]]
    generated, explicit, regenerated = ids
    assert generated.startswith("r-")
    assert explicit == "r-dup"
    assert regenerated != "r-dup"
    assert regenerated.startswith("r-")
    assert len(set(ids)) == 3


# ---------------------------------------------------------------------
# Annexe
# ---------------------------------------------------------------------

def test_extend_positions_and_entries_are_exposed():
    model = parse("classDiagram\n  class A\n  class B\n", extend={
        "version": 1,
        "items": {
            "A": {"position": {"x": 37, "y": 53},
                  "description": "la racine"},
        },
        "diagram": {"references": [{"kind": "doc", "id": "d1"}]},
    })
    a = next(box for box in model["boxes"] if box["id"] == "A")
    b = next(box for box in model["boxes"] if box["id"] == "B")
    assert a["position"] == {"x": 37, "y": 53}
    assert a["extend"]["description"] == "la racine"
    assert b["position"] == {"x": 0, "y": 0}
    assert model["extend"] == {
        "references": [{"kind": "doc", "id": "d1"}]}


# ---------------------------------------------------------------------
# Erreurs
# ---------------------------------------------------------------------

def test_unsupported_diagram():
    for text in ("", "flowchart TD\n  A --> B\n",
                 "sequenceDiagram\n  A->>B: bonjour\n"):
        with pytest.raises(UrbanClassError) as excinfo:
            parse(text)
        assert excinfo.value.code == "UNSUPPORTED_DIAGRAM"


def test_parse_error_with_line():
    with pytest.raises(UrbanClassError) as excinfo:
        parse("classDiagram\n  class A {\n    +int x\n")
    assert excinfo.value.code == "PARSE_ERROR"
    assert excinfo.value.line >= 2
