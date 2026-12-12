# Dark Matter

A live map of the code nobody on your team understands. Each function is a star. Its light is how well the
best-informed person understands it, measured from evidence and fading over time. High-risk dark code is
visible only through gravitational lensing: the way it bends the galaxy behind it.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm run build && npm start
npm run typecheck  # TypeScript check, no emit
```

Useful URL flags: `?skip` skips the arrival sequence, `?flat` forces the non-WebGL map.

## Views

| Key | View | What it answers |
|---|---|---|
| 1 | Observe | Where is the light? Lenses: understanding, git authorship, provenance, change. Replay an agent session. |
| 2 | Risk | The galaxy rearranges into a volume of darkness × change × centrality. |
| 3 | Departure | "What if Priya leaves?" Drag a person's knowledge out and watch what goes black. |
| 4 | Incident | Paste a stack trace, fly its path, take the 90-second tour, explain it back, light the star. |
| 5 | Review | Pull request checks: which dark, heavily used functions a diff touches, whether anyone on it has context, and the explain-back gate. |
| 6 | Signals | The instruments: lines written versus understood, what fades next, who to ask, evidence stream. |

Also: Ctrl K to find anything, the time rail to scrub 180 days back and 90 days of forecast, and G for the full call graph.

## The pull request check

The galaxy is the hook; the check is what a team meets every day. On each pull request it says, for
example, "This AI-written diff touches 3 dark, heavily used functions. Neither the author nor the reviewer
has context.", keeps one comment up to date and holds the commit status `dark-matter/understanding` until
someone on the pull request has explained that code back. It runs as a GitHub Action (`action.yml`), from
any CI or your terminal (`bin/dark-matter-check.mjs`), or through `POST /api/check`.
Setup, policy, API and trust model: [`docs/PR-CHECK.md`](docs/PR-CHECK.md).

## What is real and what is demo

**Real, computed live in the browser:**
- understanding scores, with a per-evidence weight and half-life
- the forgetting forecast
- risk ranking and the three stars worth asking about
- departure simulation and handover suggestions
- trace parsing (V8 and Python formats)
- explain-back grading against a concept rubric
- every chart
- the pull request check: diff parsing, agent provenance from trailers, branches and bots, the policy,
  the explain-back gate graded on the server, the PR comment and the GitHub commit status

**Synthetic:** the repository `kestrel/platform`, its people, code and evidence (`src/lib/data/generate.ts`, seeded,
so it is the same on every load), and four demo pull requests as real unified diffs (`src/lib/data/prs.ts`).
The interface labels it as demo data.

**Not built yet:**
- tree-sitter parsing, embeddings and UMAP layout
- agent-log and co-author-trailer ingestion
- the VS Code signal extension
- LLM grading
- sign in with GitHub, so explain-back credit is tied to a verified identity

The seam for all of them is the `Universe` type in `src/lib/types.ts`, returned by `universe()` in
`src/server/checks.ts` and served at `GET /api/universe`. An indexer that emits that JSON replaces the
generator without touching the interface or the check.

## Layout

```
src/app/            routes (one per view), /api/universe and /api/check
src/lib/check/      the pull request check: diff, provenance, policy, analysis, grading, comment (pure, isomorphic)
src/server/         the index, the local-first store, the GitHub status client
bin/, action.yml    the CI client and the GitHub Action
src/galaxy/         the 3D scene: Sim (state textures), shaders, bodies, lensing, camera rig, labels, 2D fallback
src/lib/            types, evidence engine, demo generator, source tours and rubrics, store, trace parser
src/ui/             shell, panels, inspector, tour, explain-back, palette, time rail
src/views/          Observe, Risk, Departure, Incident, Signals
PRODUCT.md          product truth      DESIGN.md   the design system      docs/DIRECTION.md   why it looks like this
```

Privacy: typed explanations and traces never leave the page, except a pull request explain-back, which your
own Dark Matter server grades and keeps only the result of. Speaking an answer uses the browser's speech
service, which may process audio remotely, and the interface says so. Read-aloud uses only on-device voices.
