"""Parseur Mermaid ``classDiagram`` / ``erDiagram`` en LECTURE SEULE
pour les hôtes Python (validation avant publication, outillage).

``parse(mermaid, extend=None)`` rend le même modèle que
``getModel()`` côté TypeScript (contrat, section ``modele``), en
structures Python simples (dicts JSON-compatibles). Pas de
réécriture : le composant TypeScript reste le seul à écrire du
Mermaid.

Parité : la grammaire, l'ordre de classification des lignes,
l'orientation canonique des relations (héritage et réalisation de
l'enfant vers le parent, composition et agrégation du tout vers la
partie, association et dépendance de la source vers la cible) et la
génération d'identifiants (FNV-1a sur « kind:ligne:contenu », base36,
6 caractères, préfixes ``r-`` / ``n-``) sont strictement alignées sur
``src/model/parse.ts``, ``src/model/ids.ts`` et
``src/model/document.ts`` — un test compare les modèles JSON des deux
parseurs sur les fixtures partagées (``test/fixtures/roundtrip``).

Identifiants générés : DÉTERMINISTES pour un texte donné (deux
lectures rendent les mêmes identifiants), mais recalculés si le texte
change. Un hôte ne référence durablement que des identifiants
présents dans le texte (commentaires ``%% @id``) ; ceux générés ici
n'y sont pas écrits. Un identifiant en double dans le texte est
régénéré pour la seconde occurrence, comme côté TypeScript.
"""

from __future__ import annotations

import re
from typing import Any, NamedTuple

__all__ = ["UrbanClassError", "parse"]


class UrbanClassError(Exception):
    """Erreur typée du contrat : ``code`` stable (``PARSE_ERROR``,
    ``UNSUPPORTED_DIAGRAM``), ``line`` 1-based quand elle est connue,
    message libre (jamais une surface pour l'hôte)."""

    def __init__(self, code: str, message: str, line: int | None = None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.line = line


# ---------------------------------------------------------------------
# Texte et identifiants (src/model/text.ts, src/model/ids.ts)
# ---------------------------------------------------------------------

_ENTITY_CODE_RE = re.compile(r"#(\d{1,7});")


def _decode_entities(text: str) -> str:
    """Décode les codes numériques Mermaid (``#59;`` → ``;``)."""

    def replace(match: re.Match) -> str:
        code = int(match.group(1))
        return chr(code) if 0 < code <= 0x10FFFF else match.group(0)

    return _ENTITY_CODE_RE.sub(replace, text)


def _fnv1a(text: str) -> int:
    value = 0x811C9DC5
    for byte in text.encode("utf-8"):
        value ^= byte
        value = (value * 0x01000193) & 0xFFFFFFFF
    return value


_B36 = "0123456789abcdefghijklmnopqrstuvwxyz"


def _base36(number: int) -> str:
    if number == 0:
        digits = "0"
    else:
        parts: list[str] = []
        while number:
            parts.append(_B36[number % 36])
            number //= 36
        digits = "".join(reversed(parts))
    return digits.rjust(7, "0")[-6:]


_ID_PREFIX = {"relation": "r", "note": "n"}


def _generate_id(kind: str, seen: set[str], seed: str) -> str:
    base = f"{_ID_PREFIX[kind]}:{seed}"
    attempt = 0
    while True:
        source = base if attempt == 0 else f"{base}#{attempt}"
        candidate = f"{_ID_PREFIX[kind]}-{_base36(_fnv1a(source))}"
        if candidate not in seen:
            seen.add(candidate)
            return candidate
        attempt += 1


# ---------------------------------------------------------------------
# Grammaire (src/model/parse.ts et src/model/lines.ts — mêmes
# expressions, même ordre)
# ---------------------------------------------------------------------

_CLASS_HEADER_RE = re.compile(r"^\s*classDiagram(-v2)?\s*$")
_ER_HEADER_RE = re.compile(r"^\s*erDiagram\s*$")
_COMMENT_RE = re.compile(r"^\s*%%")
_BLANK_RE = re.compile(r"^\s*$")
_ID_COMMENT_RE = re.compile(r"^(\s*)%%\s*@(\S+)\s*$")
_DIRECTION_RE = re.compile(r"^(\s*)direction\s+(TB|BT|LR|RL)\s*$")
_CLOSE_RE = re.compile(r"^\s*\}\s*$")

# Temps linéaire : aucune expression ne laisse deux répétitions se
# disputer les mêmes caractères (un « \s*(.*?)\s*$ » relit les
# blancs à chaque essai, en temps quadratique ou cubique sur une
# longue ligne). Le texte libre est lu entier puis rogné de ses
# blancs (``strip``) ; ``tests/test_parse_linear.py`` vérifie que ces
# lectures rendent exactement ce que rendaient les anciennes
# expressions.

_CLASS_DECL_RE = re.compile(
    r'^(\s*)class\s+([A-Za-z0-9_.]+)(~[^~]*~)?'
    r'(\s*\[\s*"([^"]*)"\s*\])?\s*(?:(\{)\s*)?$')
# valeur de l'annotation : groupe 2 rogné
_ANNOTATION_RE = re.compile(r"^(\s*)<<([^>]*)>>\s*$")
_ANNOTATION_LINE_RE = re.compile(
    r"^(\s*)<<([^>]*)>>\s+([A-Za-z0-9_.]+)\s*$")
# texte du membre : groupe 3 rogné
_MEMBER_LINE_RE = re.compile(r"^(\s*)([A-Za-z0-9_.]+)\s*:(.*)$")
_NOTE_FOR_RE = re.compile(
    r'^(\s*)note\s+for\s+([A-Za-z0-9_.]+)\s+"([^"]*)"\s*$')
_NOTE_RE = re.compile(r'^(\s*)note\s+"([^"]*)"\s*$')
_NAMESPACE_RE = re.compile(r"^(\s*)namespace\s+([A-Za-z0-9_.]+)\s*\{\s*$")

# Relation : le nom de gauche, puis le reste de la ligne à partir de
# sa fin (voir _match_class_relation).
_RELATION_LEFT_RE = re.compile(r"(\s*)([A-Za-z0-9_.]+)")
_RELATION_REST_RE = re.compile(
    r'(?:\s+"([^"]*)")?'
    r'\s*(<\|--|<\|\.\.|\*--|o--|<--|<\.\.'
    r'|--\|>|\.\.\|>|--\*|--o|-->|\.\.>|--|\.\.)\s*'
    r'(?:"([^"]*)"\s+)?'
    r'([A-Za-z0-9_.]+)'
    r'(?:\s*:(.*))?\s*$')

# type canonique et sens de chaque token (src/model/parse.ts,
# CLASS_ARROWS) — from_left : « from » est l'extrémité gauche du texte
_CLASS_ARROWS: dict[str, tuple[str, bool]] = {
    "<|--": ("inheritance", False),
    "--|>": ("inheritance", True),
    "<|..": ("realization", False),
    "..|>": ("realization", True),
    "*--": ("composition", True),
    "--*": ("composition", False),
    "o--": ("aggregation", True),
    "--o": ("aggregation", False),
    "<--": ("association", False),
    "-->": ("association", True),
    "<..": ("dependency", False),
    "..>": ("dependency", True),
    "--": ("link", True),
    "..": ("link-dashed", True),
}

# libellé nu : groupe 4 rogné (à l'appel)
_ENTITY_RE = re.compile(
    r'^(\s*)([A-Za-z0-9_-]+)'
    r'(?:\s*\[(?:\s*"([^"]*)"\s*|([^\]"]*))\])?\s*(?:(\{)\s*)?$')
# le nom va jusqu'au bout de ses caractères : une clé collée au nom
# (« idPK ») reste dans le nom, comme avant, sans essayer chaque coupe
_ATTRIBUTE_RE = re.compile(
    r'^(\s*)([A-Za-z0-9_~()\[\]]+)'
    r'\s+([A-Za-z0-9_-]+)(?![A-Za-z0-9_-])'
    r'((?:\s*(?:,\s*)?(?:PK|FK|UK))*)'
    r'(?:\s+"([^"]*)")?\s*$')

_ER_LEFT_CARD = {
    "|o": "zero-or-one",
    "||": "exactly-one",
    "}o": "zero-or-more",
    "}|": "one-or-more",
}
_ER_RIGHT_CARD = {
    "o|": "zero-or-one",
    "||": "exactly-one",
    "o{": "zero-or-more",
    "|{": "one-or-more",
}

_ER_RELATION_RE = re.compile(
    r'^(\s*)([A-Za-z0-9_-]+)\s*'
    r'(\|o|\|\||\}o|\}\|)'
    r'(--|\.\.)'
    r'(o\||\|\||o\{|\|\{)'
    r'\s*([A-Za-z0-9_-]+)'
    r'\s*:\s*(?:"([^"]*)"|(\S+))\s*$')

_ER_TEXT_CARD = {
    "zero or one": "zero-or-one",
    "one or zero": "zero-or-one",
    "exactly one": "exactly-one",
    "only one": "exactly-one",
    "1": "exactly-one",
    "zero or more": "zero-or-more",
    "zero or many": "zero-or-more",
    "many(0)": "zero-or-more",
    "0+": "zero-or-more",
    "one or more": "one-or-more",
    "one or many": "one-or-more",
    "many(1)": "one-or-more",
    "1+": "one-or-more",
}

_ER_TEXT_RELATION_RE = re.compile(
    r'^(\s*)([A-Za-z0-9_-]+)\s+'
    r'(zero or one|one or zero|exactly one|only one|1\+|1'
    r'|zero or more|zero or many|many\(0\)|0\+'
    r'|one or more|one or many|many\(1\))\s+'
    r'(to|optionally to)\s+'
    r'(zero or one|one or zero|exactly one|only one|1\+|1'
    r'|zero or more|zero or many|many\(0\)|0\+'
    r'|one or more|one or many|many\(1\))\s+'
    r'([A-Za-z0-9_-]+)'
    r'\s*:\s*(?:"([^"]*)"|(\S+))\s*$')

_UNKNOWN_PREFIX_RE = re.compile(
    r"^\s*(click|link|callback|style|classDef|cssClass)\b")


def _strip_cr(raw: str) -> str:
    return raw[:-1] if raw.endswith("\r") else raw


class _Relation(NamedTuple):
    indent: str
    left: str
    left_card: str | None
    arrow: str
    right_card: str | None
    right: str
    label: str | None


def _match_class_relation(line: str) -> _Relation | None:
    """Relation genre class, en temps linéaire, avec exactement le
    résultat de l'ancienne expression d'une seule pièce.

    L'ancienne expression essayait chaque fin possible du nom de
    gauche, de la plus longue à la plus courte, et relisait la suite
    de la ligne à chaque essai : quadratique sur un nom fait de
    points (« A....... »), puisque « .. » est aussi un lien. Seules
    quatre fins peuvent réussir : la fin du nom, un caractère avant
    (« o-- »), deux avant (« ..> », « ..|> », « .. ») et le dernier
    « .. » plus à gauche, dans le nom. Pour ce dernier, la suite ne
    dépend que du texte après le nom : les « .. » plus à gauche
    échoueraient de la même façon."""
    head = _RELATION_LEFT_RE.match(line)
    if head is None:
        return None
    start, end = head.span(2)
    stops = [stop for stop in (end, end - 1, end - 2) if stop > start]
    inner = line.rfind("..", start + 1, end - 1)
    if inner >= 0:
        stops.append(inner)
    for stop in stops:
        rest = _RELATION_REST_RE.match(line, stop)
        if rest is not None:
            return _Relation(
                head.group(1), line[start:stop], rest.group(1),
                rest.group(2), rest.group(3), rest.group(4),
                None if rest.group(5) is None else rest.group(5).strip())
    return None


# ---------------------------------------------------------------------
# Membres du genre class (src/model/document.ts, parseMemberText)
# ---------------------------------------------------------------------

def _parse_member_text(text: str) -> dict[str, Any]:
    rest = text.strip()
    visibility: str | None = None
    if rest[:1] in ("+", "-", "#", "~"):
        visibility = rest[0]
        rest = rest[1:].strip()
    paren = rest.find("(")
    if paren >= 0:
        close = rest.rfind(")")
        name = rest[:paren].strip()
        parameters = rest[paren + 1:close] if close > paren else ""
        after = rest[close + 1:].strip() if close >= 0 else ""
        classifier: str | None = None
        if after.startswith("*"):
            classifier = "abstract"
            after = after[1:].strip()
        elif after.startswith("$"):
            classifier = "static"
            after = after[1:].strip()
        elif after.endswith("*"):
            classifier = "abstract"
            after = after[:-1].strip()
        elif after.endswith("$"):
            classifier = "static"
            after = after[:-1].strip()
        return {
            "kind": "method",
            "visibility": visibility,
            "name": _decode_entities(name),
            "type": None if after == "" else _decode_entities(after),
            "parameters": _decode_entities(parameters),
            "classifier": classifier,
        }
    classifier = None
    if rest.endswith("$"):
        classifier = "static"
        rest = rest[:-1].strip()
    elif rest.endswith("*"):
        classifier = "abstract"
        rest = rest[:-1].strip()
    space = rest.rfind(" ")
    if space < 0:
        return {
            "kind": "attribute",
            "visibility": visibility,
            "name": _decode_entities(rest),
            "type": None,
            "parameters": None,
            "classifier": classifier,
        }
    return {
        "kind": "attribute",
        "visibility": visibility,
        "name": _decode_entities(rest[space + 1:]),
        "type": _decode_entities(rest[:space].strip()),
        "parameters": None,
        "classifier": classifier,
    }


# ---------------------------------------------------------------------
# Annexe (src/model/extend.ts, normalizeExtend — lecture seule)
# ---------------------------------------------------------------------

def _normalize_items(extend: dict | None) -> dict[str, dict]:
    if not isinstance(extend, dict):
        return {}
    raw_items = extend.get("items")
    if not isinstance(raw_items, dict):
        return {}
    items: dict[str, dict] = {}
    for item_id, entry in raw_items.items():
        items[item_id] = dict(entry) if isinstance(entry, dict) \
            else {"value": entry}
    return items


def _diagram_extend(extend: dict | None) -> dict:
    if not isinstance(extend, dict):
        return {}
    diagram = extend.get("diagram")
    return dict(diagram) if isinstance(diagram, dict) else {}


# ---------------------------------------------------------------------
# Parse : CST minimal (les champs utiles au modèle seulement)
# ---------------------------------------------------------------------

def _take_id_tag(pending: dict, kind: str, seen: set[str], seed: str) -> str:
    """Consomme la ligne « %% @id » en attente (régénérée si l'id est
    en double, comme côté TypeScript), générée sinon."""
    id_line = pending["id_line"]
    if id_line is not None:
        pending["id_line"] = None
        if id_line in seen:
            return _generate_id(kind, seen, seed)
        seen.add(id_line)
        return id_line
    return _generate_id(kind, seen, seed)


def _flush_pending(pending: dict) -> None:
    pending["id_line"] = None


def _parse_class_body(lines: list[str], first_line_number: int,
                      seen: set[str]) -> list[dict]:
    nodes: list[dict] = []
    pending: dict = {"id_line": None}
    state = {"index": 0}

    def read_class_block(decl: dict) -> None:
        while state["index"] < len(lines):
            line = _strip_cr(lines[state["index"]])
            state["index"] += 1
            if _CLOSE_RE.match(line):
                return
            annotation = _ANNOTATION_RE.match(line)
            if annotation is not None:
                decl["children"].append({
                    "kind": "annotation",
                    "value": annotation.group(2).strip(),
                })
                continue
            if _BLANK_RE.match(line) or _COMMENT_RE.match(line):
                continue
            decl["children"].append(
                {"kind": "member", "text": line.strip()})
        raise UrbanClassError(
            "PARSE_ERROR",
            f"bloc « class {decl['name']} {{ » jamais refermé",
            first_line_number + state["index"] - 1)

    def parse_one(raw: str, container: list[dict],
                  in_namespace: bool) -> None:
        line = _strip_cr(raw)
        line_number = first_line_number + state["index"] - 1

        if _BLANK_RE.match(line):
            _flush_pending(pending)
            return

        id_comment = _ID_COMMENT_RE.match(line)
        if id_comment is not None:
            _flush_pending(pending)
            pending["id_line"] = id_comment.group(2)
            return
        if _COMMENT_RE.match(line):
            _flush_pending(pending)
            return

        direction = _DIRECTION_RE.match(line)
        if direction is not None:
            _flush_pending(pending)
            container.append(
                {"kind": "direction", "value": direction.group(2)})
            return

        if _UNKNOWN_PREFIX_RE.match(line) or ":::" in line:
            _flush_pending(pending)
            return

        namespace = _NAMESPACE_RE.match(line)
        if namespace is not None and not in_namespace:
            _flush_pending(pending)
            node = {
                "kind": "namespace",
                "name": namespace.group(2),
                "children": [],
            }
            while state["index"] < len(lines):
                child_raw = lines[state["index"]]
                child_line = _strip_cr(child_raw)
                state["index"] += 1
                if _CLOSE_RE.match(child_line):
                    _flush_pending(pending)
                    container.append(node)
                    return
                parse_one(child_raw, node["children"], True)
            raise UrbanClassError(
                "PARSE_ERROR",
                f"bloc « namespace {node['name']} {{ » jamais refermé",
                line_number)

        decl = _CLASS_DECL_RE.match(line)
        if decl is not None:
            _flush_pending(pending)
            node = {
                "kind": "class",
                "name": decl.group(2),
                "generic": decl.group(3)[1:-1]
                if decl.group(3) is not None else None,
                "label": decl.group(5),
                "children": [],
            }
            if decl.group(6) == "{":
                read_class_block(node)
            container.append(node)
            return

        relation = _match_class_relation(line)
        if relation is not None:
            arrow_type, from_left = _CLASS_ARROWS[relation.arrow]
            left = relation.left
            right = relation.right
            seed = f"{line_number}:{line.strip()}"
            item_id = _take_id_tag(pending, "relation", seen, seed)
            container.append({
                "kind": "relation",
                "id": item_id,
                "left": left,
                "right": right,
                "type": arrow_type,
                "from": left if from_left else right,
                "to": right if from_left else left,
                "left_card": relation.left_card,
                "right_card": relation.right_card,
                "label": relation.label or "",
            })
            return

        note_for = _NOTE_FOR_RE.match(line)
        if note_for is not None:
            seed = f"{line_number}:{line.strip()}"
            item_id = _take_id_tag(pending, "note", seen, seed)
            container.append({
                "kind": "note",
                "id": item_id,
                "for": note_for.group(2),
                "text": note_for.group(3),
            })
            return
        note = _NOTE_RE.match(line)
        if note is not None:
            seed = f"{line_number}:{line.strip()}"
            item_id = _take_id_tag(pending, "note", seen, seed)
            container.append({
                "kind": "note",
                "id": item_id,
                "for": None,
                "text": note.group(2),
            })
            return

        annotation_line = _ANNOTATION_LINE_RE.match(line)
        if annotation_line is not None:
            _flush_pending(pending)
            container.append({
                "kind": "annotationline",
                "value": annotation_line.group(2).strip(),
                "target": annotation_line.group(3),
            })
            return

        member_line = _MEMBER_LINE_RE.match(line)
        if member_line is not None:
            _flush_pending(pending)
            container.append({
                "kind": "memberline",
                "target": member_line.group(2),
                "text": member_line.group(3).strip(),
            })
            return

        # construction non prévue : ignorée pour le modèle
        _flush_pending(pending)

    while state["index"] < len(lines):
        raw = lines[state["index"]]
        state["index"] += 1
        parse_one(raw, nodes, False)
    _flush_pending(pending)
    return nodes


def _parse_er_body(lines: list[str], first_line_number: int,
                   seen: set[str]) -> list[dict]:
    nodes: list[dict] = []
    pending: dict = {"id_line": None}
    state = {"index": 0}

    def read_entity_block(entity: dict) -> None:
        while state["index"] < len(lines):
            line = _strip_cr(lines[state["index"]])
            state["index"] += 1
            if _CLOSE_RE.match(line):
                return
            if _BLANK_RE.match(line) or _COMMENT_RE.match(line):
                continue
            attribute = _ATTRIBUTE_RE.match(line)
            if attribute is not None:
                keys = [key.strip()
                        for key in attribute.group(4).split(",")
                        if key.strip() != ""]
                entity["children"].append({
                    "kind": "attribute",
                    "type": attribute.group(2),
                    "name": attribute.group(3),
                    "keys": keys,
                    "comment": attribute.group(5),
                })
        raise UrbanClassError(
            "PARSE_ERROR",
            f"bloc « {entity['name']} {{ » jamais refermé",
            first_line_number + state["index"] - 1)

    while state["index"] < len(lines):
        raw = lines[state["index"]]
        line = _strip_cr(raw)
        line_number = first_line_number + state["index"]
        state["index"] += 1

        if _BLANK_RE.match(line):
            _flush_pending(pending)
            continue
        id_comment = _ID_COMMENT_RE.match(line)
        if id_comment is not None:
            _flush_pending(pending)
            pending["id_line"] = id_comment.group(2)
            continue
        if _COMMENT_RE.match(line):
            _flush_pending(pending)
            continue
        direction = _DIRECTION_RE.match(line)
        if direction is not None:
            _flush_pending(pending)
            nodes.append({"kind": "direction", "value": direction.group(2)})
            continue
        if _UNKNOWN_PREFIX_RE.match(line):
            _flush_pending(pending)
            continue

        relation = _ER_RELATION_RE.match(line)
        if relation is not None:
            seed = f"{line_number - 1}:{line.strip()}"
            item_id = _take_id_tag(pending, "relation", seen, seed)
            nodes.append({
                "kind": "errelation",
                "id": item_id,
                "from": relation.group(2),
                "to": relation.group(6),
                "from_card": _ER_LEFT_CARD[relation.group(3)],
                "to_card": _ER_RIGHT_CARD[relation.group(5)],
                "identifying": relation.group(4) == "--",
                "label": relation.group(7)
                if relation.group(7) is not None
                else (relation.group(8) or ""),
            })
            continue

        text_relation = _ER_TEXT_RELATION_RE.match(line)
        if text_relation is not None:
            seed = f"{line_number - 1}:{line.strip()}"
            item_id = _take_id_tag(pending, "relation", seen, seed)
            nodes.append({
                "kind": "errelation",
                "id": item_id,
                "from": text_relation.group(2),
                "to": text_relation.group(6),
                "from_card": _ER_TEXT_CARD[text_relation.group(3)],
                "to_card": _ER_TEXT_CARD[text_relation.group(5)],
                "identifying": text_relation.group(4) == "to",
                "label": text_relation.group(7)
                if text_relation.group(7) is not None
                else (text_relation.group(8) or ""),
            })
            continue

        entity = _ENTITY_RE.match(line)
        if entity is not None:
            _flush_pending(pending)
            bare = entity.group(4).strip() \
                if entity.group(4) is not None else None
            node = {
                "kind": "entity",
                "name": entity.group(2),
                "label": entity.group(3)
                if entity.group(3) is not None else bare,
                "children": [],
            }
            if entity.group(5) == "{":
                read_entity_block(node)
            nodes.append(node)
            continue

        # construction non prévue : ignorée pour le modèle
        _flush_pending(pending)
    _flush_pending(pending)
    return nodes


# ---------------------------------------------------------------------
# Modèle (src/model/document.ts, getModel)
# ---------------------------------------------------------------------

def _find_direction(nodes: list[dict]) -> str | None:
    for node in nodes:
        if node["kind"] == "direction":
            return node["value"]
        if node["kind"] == "namespace":
            inner = _find_direction(node["children"])
            if inner is not None:
                return inner
    return None


def _class_model(nodes: list[dict], extend: dict | None) -> dict:
    items = _normalize_items(extend)

    def extend_of(item_id: str) -> dict:
        return dict(items.get(item_id, {}))

    def position_of(item_id: str) -> dict:
        stored = items.get(item_id, {}).get("position")
        if isinstance(stored, dict) \
                and isinstance(stored.get("x"), (int, float)) \
                and isinstance(stored.get("y"), (int, float)) \
                and not isinstance(stored.get("x"), bool) \
                and not isinstance(stored.get("y"), bool):
            return {"x": stored["x"], "y": stored["y"]}
        return {"x": 0, "y": 0}

    entries: dict[str, dict] = {}
    relations: list[dict] = []
    notes: list[dict] = []

    def entry_of(name: str) -> dict:
        entry = entries.get(name)
        if entry is None:
            entry = {
                "name": name,
                "label": None,
                "generic": None,
                "namespace": None,
                "annotation": None,
                "members": [],
            }
            entries[name] = entry
        return entry

    def walk(nodes_: list[dict], namespace: str | None) -> None:
        for node in nodes_:
            kind = node["kind"]
            if kind == "namespace":
                walk(node["children"], node["name"])
            elif kind == "class":
                entry = entry_of(node["name"])
                if node["label"] is not None:
                    entry["label"] = node["label"]
                if node["generic"] is not None:
                    entry["generic"] = node["generic"]
                if namespace is not None:
                    entry["namespace"] = namespace
                for child in node["children"]:
                    if child["kind"] == "annotation" \
                            and entry["annotation"] is None:
                        entry["annotation"] = child["value"]
                    elif child["kind"] == "member":
                        entry["members"].append(
                            _parse_member_text(child["text"]))
            elif kind == "memberline":
                entry_of(node["target"])["members"].append(
                    _parse_member_text(node["text"]))
            elif kind == "annotationline":
                entry = entry_of(node["target"])
                if entry["annotation"] is None:
                    entry["annotation"] = node["value"]
            elif kind == "relation":
                entry_of(node["left"])
                entry_of(node["right"])
                card_from = node["left_card"] \
                    if node["from"] == node["left"] else node["right_card"]
                card_to = node["right_card"] \
                    if node["to"] == node["right"] else node["left_card"]
                relations.append({
                    "kind": "relation",
                    "id": node["id"],
                    "from": node["from"],
                    "to": node["to"],
                    "label": _decode_entities(node["label"]),
                    "type_class": node["type"],
                    "cardinality_class": {
                        "from": card_from, "to": card_to
                    },
                    "extend": extend_of(node["id"]),
                })
            elif kind == "note":
                notes.append({
                    "kind": "note",
                    "id": node["id"],
                    "for": node["for"],
                    "text": _decode_entities(node["text"]),
                    "extend": extend_of(node["id"]),
                    "position": position_of(node["id"]),
                })

    walk(nodes, None)

    boxes: list[dict] = []
    for name, entry in entries.items():
        members = []
        for rank, parsed in enumerate(entry["members"]):
            members.append({
                "kind": parsed["kind"],
                "id": f"{name}#{rank}",
                "visibility": parsed["visibility"],
                "name": parsed["name"],
                "type": parsed["type"],
                "parameters": parsed["parameters"],
                "classifier": parsed["classifier"],
                "extend": extend_of(f"{name}#{rank}"),
            })
        boxes.append({
            "kind": "class",
            "id": name,
            "label": _decode_entities(entry["label"])
            if entry["label"] is not None else name,
            "annotation": entry["annotation"],
            "generic": entry["generic"],
            "namespace": entry["namespace"],
            "members": members,
            "extend": extend_of(name),
            "position": position_of(name),
        })

    return {
        "genre": "class",
        "direction": _find_direction(nodes),
        "boxes": boxes,
        "relations": relations,
        "notes": notes,
        "extend": _diagram_extend(extend),
    }


def _er_model(nodes: list[dict], extend: dict | None) -> dict:
    items = _normalize_items(extend)

    def extend_of(item_id: str) -> dict:
        return dict(items.get(item_id, {}))

    def position_of(item_id: str) -> dict:
        stored = items.get(item_id, {}).get("position")
        if isinstance(stored, dict) \
                and isinstance(stored.get("x"), (int, float)) \
                and isinstance(stored.get("y"), (int, float)) \
                and not isinstance(stored.get("x"), bool) \
                and not isinstance(stored.get("y"), bool):
            return {"x": stored["x"], "y": stored["y"]}
        return {"x": 0, "y": 0}

    entries: dict[str, dict] = {}
    relations: list[dict] = []

    def entry_of(name: str) -> dict:
        entry = entries.get(name)
        if entry is None:
            entry = {"name": name, "label": None, "attributes": []}
            entries[name] = entry
        return entry

    for node in nodes:
        if node["kind"] == "entity":
            entry = entry_of(node["name"])
            if node["label"] is not None:
                entry["label"] = node["label"]
            for child in node["children"]:
                if child["kind"] == "attribute":
                    entry["attributes"].append(child)
        elif node["kind"] == "errelation":
            entry_of(node["from"])
            entry_of(node["to"])
            relations.append({
                "kind": "relation",
                "id": node["id"],
                "from": node["from"],
                "to": node["to"],
                "label": _decode_entities(node["label"]),
                "cardinality_er": {
                    "from": node["from_card"], "to": node["to_card"]
                },
                "identifying": node["identifying"],
                "extend": extend_of(node["id"]),
            })

    boxes: list[dict] = []
    for name, entry in entries.items():
        attributes = []
        for rank, attribute in enumerate(entry["attributes"]):
            attributes.append({
                "kind": "attribute",
                "id": f"{name}#{rank}",
                "type": attribute["type"],
                "name": attribute["name"],
                "keys": list(attribute["keys"]),
                "comment": _decode_entities(attribute["comment"])
                if attribute["comment"] is not None else None,
                "extend": extend_of(f"{name}#{rank}"),
            })
        boxes.append({
            "kind": "entity",
            "id": name,
            "label": _decode_entities(entry["label"])
            if entry["label"] is not None else name,
            "attributes": attributes,
            "extend": extend_of(name),
            "position": position_of(name),
        })

    return {
        "genre": "er",
        "direction": _find_direction(nodes),
        "boxes": boxes,
        "relations": relations,
        "notes": [],
        "extend": _diagram_extend(extend),
    }


# ---------------------------------------------------------------------
# Entrée publique
# ---------------------------------------------------------------------

def parse(mermaid: str, extend: dict | None = None) -> dict:
    """Lit un ``classDiagram`` ou ``erDiagram`` Mermaid → modèle du
    contrat.

    Rend ``{"genre", "direction", "boxes", "relations", "notes",
    "extend"}`` — la même forme que ``getModel()`` côté TypeScript.
    ``extend`` est l'annexe déjà désérialisée (dict), pour les
    positions et les entrées d'items. Lève ``UrbanClassError`` avec
    ``code`` ``UNSUPPORTED_DIAGRAM`` ou ``PARSE_ERROR`` (et ``line``).
    """

    text = mermaid[:-1] if mermaid.endswith("\n") else mermaid
    lines = [] if text == "" else text.split("\n")

    header_index = -1
    genre: str | None = None
    for i, raw in enumerate(lines):
        line = _strip_cr(raw)
        if _BLANK_RE.match(line) or _COMMENT_RE.match(line):
            continue
        if _CLASS_HEADER_RE.match(line):
            genre = "class"
        elif _ER_HEADER_RE.match(line):
            genre = "er"
        header_index = i
        break
    if genre is None:
        raise UrbanClassError(
            "UNSUPPORTED_DIAGRAM",
            "le texte n’est ni un classDiagram ni un erDiagram",
            header_index + 1 if header_index >= 0 else None)

    body = lines[header_index + 1:]
    seen: set[str] = set()
    if genre == "class":
        nodes = _parse_class_body(body, header_index + 2, seen)
        return _class_model(nodes, extend)
    nodes = _parse_er_body(body, header_index + 2, seen)
    return _er_model(nodes, extend)
