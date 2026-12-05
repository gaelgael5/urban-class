"""`pip install urban-class` puis `mount(app, chemin)` :
le JS, le CSS et les types sont servis à ce chemin."""

from starlette.applications import Starlette
from starlette.testclient import TestClient

import urban_class


def _mounted_client() -> TestClient:
    app = Starlette()
    urban_class.mount(app, "/api/class")
    return TestClient(app)


def test_mount_serves_the_component():
    client = _mounted_client()

    response = client.get("/api/class/urban-class.js")
    assert response.status_code == 200
    assert "urban-class" in response.text


def test_mount_serves_the_stylesheet():
    client = _mounted_client()

    response = client.get("/api/class/urban-class.css")
    assert response.status_code == 200


def test_mount_serves_the_types():
    client = _mounted_client()

    types = client.get("/api/class/types/contract/types.d.ts")
    assert types.status_code == 200
    assert "Delegates" in types.text


def test_mount_on_fastapi():
    from fastapi import FastAPI

    app = FastAPI()
    urban_class.mount(app, "/api/class")
    client = TestClient(app)

    assert client.get("/api/class/urban-class.js").status_code == 200
    assert client.get("/api/class/urban-class.css").status_code == 200


def test_version_is_pinnable():
    assert urban_class.__version__
