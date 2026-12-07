"""urban-class — class / entity-relationship diagram editor web component.

The package embeds the built JS and CSS (and the TypeScript types) of
the ``<urban-class>`` custom element, and serves them from a
FastAPI / Starlette application::

    import urban_class
    urban_class.mount(app, "/api/class")

The page then loads ``<path>/urban-class.js`` (ES module) and
``<path>/urban-class.css``, and uses the ``<urban-class>`` element.
"""

from pathlib import Path

from .parse import UrbanClassError, parse

__all__ = [ "mount", "parse", "UrbanClassError", "STATIC_DIR" ]

__version__ = "1.0.2"

STATIC_DIR = Path(__file__).parent / "static"


def mount(app, path: str = "/api/class") -> None:
    """Serves the component's built assets at ``path``.

    ``app`` is a FastAPI or Starlette application. The JS module is
    then available at ``{path}/urban-class.js``, the stylesheet at
    ``{path}/urban-class.css`` and the TypeScript types under
    ``{path}/types/``.
    """

    from starlette.staticfiles import StaticFiles

    app.mount(path, StaticFiles(directory=STATIC_DIR), name="urban-class")
