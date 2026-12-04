# Dark Matter

A live map of the code nobody on your team understands. Each function is a star. Its light is how well the
best-informed person understands it, measured from evidence and fading over time. High-risk dark code is
visible only through gravitational lensing: the way it bends the galaxy behind it.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm run build && npm start
```

Useful URL flags: `?skip` skips the arrival sequence, `?flat` forces the non-WebGL map.

## Views

| Key | View | What it answers |
|---|---|---|
| 1 | Observe | Where is the light? Lenses: understanding, git authorship, provenance, change. Replay an agent session. |
| 2 | Risk | The galaxy rearranges into a volume of darkness × change × centrality. |
| 3 | Departure | "What if Priya leaves?" Drag a person's knowledge out and watch what goes black. |
| 4 | Incident | Paste a stack trace, fly its path, take the 90-second tour, explain it back, light the star. |
| 5 | Signals | The instruments: lines written versus understood, what fades next, who to ask, evidence stream. |

Also: Ctrl K to find anything, the time rail to scrub 180 days back and 90 days of forecast, and G for the full call graph.

## What is real and what is demo

**Real, computed live in the browser:**
- understanding scores, with a per-evidence weight and half-life
- the forgetting forecast
- risk ranking and the three stars worth asking about
- departure simulation and handover suggestions
- trace parsing (V8 and Python formats)
- explain-back grading against a concept rubric
- every chart

**Synthetic:** the repository `kestrel/platform`, its people, code and evidence (`src/lib/data/generate.ts`, seeded,
so it is the same on every load). The interface labels it as demo data.

**Not built yet:**
- tree-sitter parsing, embeddings and UMAP layout
- agent-log and co-author-trailer ingestion
- the VS Code signal extension
- LLM grading

The seam for all of them is `GET /api/universe`, which returns the `Universe` type in `src/lib/types.ts`.
An indexer that emits that JSON replaces the generator without touching the interface.

## Layout

```
src/app/            routes (one per view) and /api/universe
src/galaxy/         the 3D scene: Sim (state textures), shaders, bodies, lensing, camera rig, labels, 2D fallback
src/lib/            types, evidence engine, demo generator, source tours and rubrics, store, trace parser
src/ui/             shell, panels, inspector, tour, explain-back, palette, time rail
src/views/          Observe, Risk, Departure, Incident, Signals
PRODUCT.md          product truth      DESIGN.md   the design system      docs/DIRECTION.md   why it looks like this
```

Privacy: typed explanations and traces never leave the page. Speaking an answer uses the browser's speech
service, which may process audio remotely, and the interface says so. Read-aloud uses only on-device voices.
