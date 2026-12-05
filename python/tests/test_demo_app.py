"""L'application FastAPI de démonstration : le composant est servi
par urban_class.mount (pas copié), la page et ses fichiers
répondent."""

import sys
from pathlib import Path

from starlette.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "demo"))

from app import app  # noqa: E402


def test_health():
    client = TestClient(app)
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_component_served_by_mount():
    client = TestClient(app)
    assert client.get(
        "/api/class/urban-class.js").status_code == 200
    assert client.get(
        "/api/class/urban-class.css").status_code == 200


def test_demo_page_and_assets():
    client = TestClient(app)

    index = client.get("/")
    assert index.status_code == 200
    assert "/api/class/urban-class.js" in index.text

    assert client.get("/static/demo.js").status_code == 200
    assert client.get("/static/demo.css").status_code == 200
    for example in (
        "classes.mmd",
        "classes.extend.yaml",
        "datasets.mmd",
        "datasets.extend.yaml",
        "heritage.mmd",
        "constructions.mmd",
    ):
        assert client.get(
            f"/static/public/{example}").status_code == 200, example
