# AGENTS.md — POLYGON (`battler-proto`)

Browser-based **2D Top-Down Cyber-Sumo Autobattler** prototype (Vite 6, TypeScript 5.7, 60 FPS HTML5 Canvas 2D over a 20 Hz fixed-step simulation, procedural Web Audio API, YAML balance configs, 2 live-switchable visual themes: `Analog` default and `Classic`).

## Core Commands

- `npm run dev` — local dev server (Vite with HMR, including `config/*.yml`)
- `npm run build` — type-check and production build (`tsc && vite build`)
- `npm run preview` — preview the built `dist/` bundle
- `npm test` — bundle and run all unit tests (254 tests)

## Project Documentation (`docs/`)

Read the relevant document(s) before making changes in that area:

- **[docs/overview.md](docs/overview.md)** — project overview, tech stack, gameplay (combat, programmable Brain, economy, 20 weight tiers, God Mode), platforms, visual themes, and deployment.
  *When to read*: when you need game rules, progression mechanics, control schemes, or high-level context before designing a feature.
- **[docs/architecture.md](docs/architecture.md)** — full repository file map, module boundaries (`sim`, `sim/brain`, `input`, `render`, `audio`, `ui`, `styles`, `config`, `tests`, `assets`), and CSS theme conventions (`:where(:root[data-ui-theme="..."])`).
  *When to read*: when locating files, deciding where new code belongs, or editing theme styles without breaking CSS specificity.
- **[docs/performance.md](docs/performance.md)** — mandatory UI and Canvas performance rules (what NOT to do), distilled from Safari and Chrome profiling.
  *When to read*: **always before editing CSS, DOM HUD, sliding drawers, animations, chip lists, or Canvas sprites**, to avoid FPS drops and drawer-open stutters.
