"""Capacités d'export (standard urban-*) : le paquet publie
``static/export-capabilities.json``, identique à ce que rend
``getExportCapabilities()`` (vérifié côté navigateur par
scripts/smoke-package.mjs) — un serveur annonce les formats sans
navigateur."""

import json

from starlette.applications import Starlette
from starlette.testclient import TestClient

import urban_class


def _capabilities() -> dict:
    path = urban_class.STATIC_DIR / "export-capabilities.json"
    return json.loads(path.read_text(encoding="utf-8"))


def test_capabilities_file_is_published():
    capabilities = _capabilities()

    assert capabilities["standard"] == "1"
    assert capabilities["component"] == {
        "name": "urban-class",
        "version": urban_class.__version__,
    }
    assert [ fmt["id"] for fmt in capabilities["formats"] ] == [
        "svg", "png", "mermaid", "plantuml" ]


def test_mermaid_announces_both_genres_and_plantuml_class_only():
    capabilities = _capabilities()
    formats = { fmt["id"]: fmt for fmt in capabilities["formats"] }

    mermaid_genres = [ g["id"] for g in formats["mermaid"]["genres"] ]
    assert mermaid_genres == [ "classDiagram", "erDiagram" ]
    plantuml_genres = [ g["id"] for g in formats["plantuml"]["genres"] ]
    assert plantuml_genres == [ "class" ]


def test_capabilities_file_is_served_by_mount():
    app = Starlette()
    urban_class.mount(app, "/api/class")
    client = TestClient(app)

    response = client.get("/api/class/export-capabilities.json")
    assert response.status_code == 200
    assert response.json() == _capabilities()
