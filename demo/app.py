"""Application FastAPI de démonstration d'urban-class.

Le chemin d'intégration réel d'un hôte : la roue Python est
installée, et c'est ``urban_class.mount(app, "/api/class")``
qui sert le JS, le CSS et les types du composant — rien n'est copié
dans l'application. Le reste (coquille HTML, logique de la page,
fichiers d'exemple) est le contenu de démonstration partagé avec la
page statique GitHub Pages, servi depuis ``site/``.
"""

from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from starlette.staticfiles import StaticFiles

import urban_class

ROOT = Path(__file__).parent
SITE = ROOT.parent / "site"

app = FastAPI(title="urban-class — démonstration")

urban_class.mount(app, "/api/class")
app.mount("/static", StaticFiles(directory=SITE), name="demo-static")


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "urban_class": urban_class.__version__}


@app.get("/")
def index() -> FileResponse:
    return FileResponse(ROOT / "index.html")
