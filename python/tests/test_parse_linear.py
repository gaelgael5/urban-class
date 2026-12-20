"""Lecture en temps linéaire des lignes de déclaration de classe,
d'annotation, de membre, de relation, d'entité et d'attribut.

Les anciennes expressions restent ici comme référence : les nouvelles
lectures doivent rendre les mêmes groupes sur toutes les lignes
courtes d'un petit alphabet piégeux, puis sur des lignes tirées au
hasard. Les lignes piégées, qui bloquaient la lecture plusieurs
minutes, se lisent maintenant en une fraction de seconde.
"""

import importlib
import itertools
import random
import re
import time

import pytest

from urban_class import parse

# le paquet exporte la fonction parse sous le nom du module
parse_module = importlib.import_module("urban_class.parse")

# référence : les expressions de la version 1.1.1
OLD = {
    "decl": re.compile(
        r'^(\s*)class\s+([A-Za-z0-9_.]+)(~[^~]*~)?'
        r'(\s*\[\s*"([^"]*)"\s*\])?\s*(\{)?\s*$'),
    "annotation": re.compile(r"^(\s*)<<\s*([^>]*?)\s*>>\s*$"),
    "annotation_line": re.compile(
        r"^(\s*)<<\s*([^>]*?)\s*>>\s+([A-Za-z0-9_.]+)\s*$"),
    "member": re.compile(r"^(\s*)([A-Za-z0-9_.]+)\s*:\s*(.*?)\s*$"),
    "relation": re.compile(
        r'^(\s*)([A-Za-z0-9_.]+)'
        r'(?:\s+"([^"]*)")?'
        r'\s*(<\|--|<\|\.\.|\*--|o--|<--|<\.\.'
        r'|--\|>|\.\.\|>|--\*|--o|-->|\.\.>|--|\.\.)\s*'
        r'(?:"([^"]*)"\s+)?'
        r'([A-Za-z0-9_.]+)'
        r'(?:\s*:\s*(.*?))?\s*$'),
    "entity": re.compile(
        r'^(\s*)([A-Za-z0-9_-]+)'
        r'(?:\s*\[\s*(?:"([^"]*)"|([^\]"]*?))\s*\])?\s*(\{)?\s*$'),
    "attribute": re.compile(
        r'^(\s*)([A-Za-z0-9_~()\[\]]+)'
        r'\s+([A-Za-z0-9_-]+)'
        r'((?:\s*,?\s*(?:PK|FK|UK))*)'
        r'(?:\s+"([^"]*)")?\s*$'),
}
NEW = {
    "decl": parse_module._CLASS_DECL_RE,
    "annotation": parse_module._ANNOTATION_RE,
    "annotation_line": parse_module._ANNOTATION_LINE_RE,
    "member": parse_module._MEMBER_LINE_RE,
    "entity": parse_module._ENTITY_RE,
    "attribute": parse_module._ATTRIBUTE_RE,
}
# le groupe que la lecture rogne de ses blancs (à l'appel)
TRIMMED = {"annotation": 1, "annotation_line": 1, "member": 2, "entity": 3}


def _groups(match, trimmed=None):
    if match is None:
        return None
    groups = list(match.groups())
    if trimmed is not None and groups[trimmed] is not None:
        groups[trimmed] = groups[trimmed].strip()
    return tuple(groups)


def _same_as_before(kind, line):
    trimmed = TRIMMED.get(kind)
    # l'entité rognait déjà son libellé nu à l'appel
    old = _groups(OLD[kind].match(line),
                  trimmed if kind == "entity" else None)
    if kind == "relation":
        found = parse_module._match_class_relation(line)
        new = None if found is None else tuple(found)
    else:
        new = _groups(NEW[kind].match(line), trimmed)
    assert new == old, repr(line)


# (genre, débuts de ligne, alphabet, longueur maximale de la suite)
EXHAUSTIVE = [
    ("decl", ["class A", "class", " class A~T~"], ' \r[]"{x', 5),
    ("annotation", ["", " "], "<> \ra", 6),
    ("annotation_line", ["<<a>>", " <<"], "<> \rA.", 5),
    ("member", ["A", " A."], ": \r\u2028x", 6),
    ("relation", ["A", " A.", "A "], 'o.-<>|*" :x', 5),
    ("relation", ["A -- B", 'A "1" ..'], ' :"\rx', 5),
    ("entity", ["A", " A-"], '[]" \r{x', 5),
    ("attribute", ["t n", " t n-"], 'PKF, "x', 5),
    ("attribute", ["t", "t(x) n"], " PK,\t", 6),
]


@pytest.mark.parametrize(
    ("kind", "heads", "alphabet", "depth"), EXHAUSTIVE,
    ids=[f"{case[0]}-{index}" for index, case in enumerate(EXHAUSTIVE)])
def test_toutes_les_lignes_courtes_se_lisent_comme_avant(
        kind, heads, alphabet, depth):
    for head in heads:
        for size in range(depth + 1):
            for tail in itertools.product(alphabet, repeat=size):
                _same_as_before(kind, head + "".join(tail))


COMMON = [" ", " ", "  ", "\t", "\r", "\u2028", "\u00a0", "a", "B", "é",
          ":", '"', "x"]
RANDOM = {
    "decl": (["class A", " class B", "class"],
             COMMON + ["~", "~T~", "[", "]", '["x"]', "{", "}", "."]),
    "annotation": (["<<", " <<", ""], COMMON + ["<<", ">>", ">", "<"]),
    "annotation_line": (["<<", " <<a>>"],
                        COMMON + ["<<", ">>", ">", "A", "."]),
    "member": (["A", " A.b", "A :"], COMMON + [":", ".", "+", "()"]),
    "relation": (["A", " A", "A.."],
                 COMMON + ["o", ".", "..", "-", "--", "<|", "|>", ">", "<",
                           "*", '"1"', "B", " : "]),
    "entity": (["A", " A-b", "A["], COMMON + ["[", "]", '"', "{", "}", "-"]),
    "attribute": (["t n", " t n", "t(x) n"],
                  COMMON + ["PK", "FK", "UK", "P", "K", ",", ", ", "n", "-"]),
}


@pytest.mark.parametrize("kind", sorted(RANDOM))
def test_des_lignes_tirees_au_hasard_se_lisent_comme_avant(kind):
    heads, tokens = RANDOM[kind]
    rnd = random.Random(f"urban-class:{kind}")
    for _ in range(20_000):
        parts = [rnd.choice(heads)] if rnd.random() < 0.8 else []
        parts += [rnd.choice(tokens) for _ in range(rnd.randint(0, 10))]
        _same_as_before(kind, "".join(parts))


SIZE = 200_000
BLANKS = " " * SIZE
TRAPS = [
    "classDiagram\n  A" + "." * SIZE + "!",
    "classDiagram\n  A" + "." * SIZE + "B!",
    "classDiagram\n  A" + BLANKS + "x",
    "classDiagram\n  A --" + BLANKS + "x",
    "classDiagram\n  A -- B : a" + BLANKS + "b",
    "classDiagram\n  class A" + BLANKS + "x",
    'classDiagram\n  class A["x"]' + BLANKS + "x",
    "classDiagram\n  <<" + BLANKS,
    "classDiagram\n  class A {\n    <<" + BLANKS + "\n  }",
    "classDiagram\n  A : a" + BLANKS + "b",
    "erDiagram\n  A[" + BLANKS,
    "erDiagram\n  A" + BLANKS + "x",
    "erDiagram\n  A {\n    t n" + " PK" * (SIZE // 3) + "!\n  }",
    "erDiagram\n  A {\n    t n" + "PK" * (SIZE // 2) + "!\n  }",
    "erDiagram\n  A {\n    t n" + " , PK" * (SIZE // 5) + " x\n  }",
]


@pytest.mark.parametrize(
    "text", TRAPS, ids=lambda text: repr(text.split("\n", 1)[1][:16]))
def test_une_ligne_piegee_se_lit_en_moins_d_une_seconde(text):
    started = time.perf_counter()
    parse(text)
    assert time.perf_counter() - started < 1.0
