# Design

Recorded from the built interface. The reasoning behind it is in `docs/DIRECTION.md`.

## Principle

Every visual effect carries a measurement. The galaxy is the data, not a backdrop for it.

## Ground and ink

| Token | Value | Use |
|---|---|---|
| `--void` | `#040507` | Canvas clear, code wells, label chips |
| `--plate` | `#08090c` | Panels, top bar, time rail |
| `--plate-2` / `--plate-3` | `#0e1014` / `#15181d` | Dialogs; hover and selected rows |
| `--line` / `--line-2` | `#1d2026` / `#2b2f37` | Hairline structure; tracks, inputs |
| `--ink` | `#f3efe7` | Primary text: warm star-white, never pure |
| `--ink-2` / `--ink-3` | `#b9b7b2` / `#8b8b8e` | Secondary text; metadata (5.9:1 on plate) |

Panels are opaque walls joined by 1px hairlines. No floating cards, no glass, no shadows except on overlays.

## Colour carries data, nowhere else

- **Understanding:** a blackbody cooling curve from `#2a1712` through ember, amber and `#ffd9a8` to cold `#c9dcff`.
  The galaxy's copy (`GL_UNDERSTANDING` in `src/lib/ramps.ts`) runs colder at the lit end, because additive light
  washes toward white.
- **Ember** `#ff6a3d` means dark, risky or gone. Never decoration.
- **Provenance:** by hand `#b9822f`, by agent `#4a86d8`. Validated: lightness band, CVD ΔE 24, contrast.
- **Change:** a single teal ramp, kept away from the understanding hues.
- Text never wears a data colour. Swatches and glints carry identity beside the text.

## Type

Geist Sans for everything, Geist Mono only for identifiers, paths and code. Fixed rem scale: 11.5, 12.5, 13.5, 16, 22,
30. Headlines are sentences that state the finding ("59% of this code is understood by someone."), at 22px, -0.024em.
No eyebrows, no uppercase labels.

## Components

- **Panel:** left or right wall. On phones, a bottom sheet with a grip.
- **Section:** title plus optional numeric aside, separated by hairlines.
- **StarRow:** glint, mono name, path, value. Every listed function uses it; hovering highlights the star in space.
- **Glint:** the star at text size. Dark is an ember rim around nothing.
- **Bar:** 4px track, transform-scaled fill, optional ghost for "before".
- **Buttons:** primary (ink on void), default (plate-3), bare. 32px, 5px radius.
- **Code:** void well, sticky line gutter whose right rule shows provenance per line.

## Motion

- Data changes travel outward from their cause at finite speed (`Sim.setTargets` with a wave origin).
- Camera: camera-controls smooth transitions of 0.5 to 1.3s; the idle drift nudges the goal so it never cancels a flight.
- Interface: 140ms colour transitions, 320 to 420ms `cubic-bezier(.16, 1, .3, 1)` for structure.
- The one authored moment is the arrival: authorship, then evidence, with the light draining from the centre.
- Reduced motion: no arrival, drift, waves or flights; state applies at once.

## Rendering

Instanced function stars (premultiplied, so they can emit or occlude), one point per line of code, three fbm gas
layers lit by a CPU-splatted luminosity field, a point-mass gravitational lensing pass, mipmap bloom with a high
threshold, ACES tone mapping and fine grain. All per-function state is in one 64-wide float texture. Quality tiers
adapt automatically. A 2D canvas map replaces WebGL when it is missing or lost.
