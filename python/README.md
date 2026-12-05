# urban-class

Class and entity-relationship diagram editor web component
(`<urban-class>`), stored as pure Mermaid (`classDiagram` /
`erDiagram`) plus a `.extend.yaml` annex (positions, descriptions,
host references), served from FastAPI / Starlette.

```python
import urban_class
urban_class.mount(app, "/api/class")
```

The page then loads `/api/class/urban-class.js` (ES module) and
`/api/class/urban-class.css`, and uses the `<urban-class>` element.
The TypeScript declarations of the public contract are served under
`/api/class/types/`.

The full public contract (properties, methods, events, error codes,
stored formats) lives in `docs/contrat.yaml` of the repository:
<https://github.com/gaelgael5/urban-class>.
