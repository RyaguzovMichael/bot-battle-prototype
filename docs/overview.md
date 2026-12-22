# Project Overview — POLYGON (`battler-proto`)

A browser-based **2D Top-Down Cyber-Sumo Autobattler** prototype set in a post-apocalyptic robot scrapyard.

## Tech Stack & Principles

- **Stack**: Vite 6, TypeScript 5.7 (`strict`, `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`), HTML5 Canvas 2D (60 FPS interpolated rendering over a 20 Hz fixed-timestep simulation / `SIM_DT = 0.05s`), procedural Web Audio API, RU/EN localization, and external YAML balance configs (`config/*.yml`, compiled at build time with zero runtime dependencies).
- **Principles**: no backend, all audio is procedural Web Audio API. Modules are cleanly separated by responsibility (physics, combat, match, brain/economy, shadows, lighting, electricity, decals, VFX, ambient audio, SFX).
- **Deployment**: GitHub Pages via GitHub Actions (`.github/workflows/deploy-pages.yml`) on push to `main`.

## Two Visual Themes

The app supports **2 live-switchable visual themes** (toggled from the top-right menu and persisted in `localStorage` under `polygon_ui_theme`):

- **Analog** (`analog`, default): sprite-map bots, energy shields, and scrapyard world (`public/assets/bots/`, `public/assets/world/`) with pre-baked crops, PNG chip icons (`public/assets/chips/`), atmospheric lighting/vignette, weathered industrial Nixie HUD, and sliding side drawers with vertical metal folder tabs.
- **Classic** (`classic`): fully procedural Canvas 2D graphics (arena, spectators, props, fighters) + neon/SVG HUD.

## Gameplay & Progression

- **Duel**: two autonomous drones (Blue `UNIT-01` — player, Red `UNIT-02` — opponent) fight on a circular electrified arena until `ring_out`, `ko`, or `timeout`.
- **Programmable Brain & Economy**: both fighters are driven by a programmable **Brain** (`BrainEngine`) — a priority-ordered list of cells (`Condition -> Action + Modifier`) plus a movement slot. Battles and achievements award credits (`CR`) to buy and upgrade chips, sockets, and cells in the **Shop** and **Inventory**, climbing through **20 enemy weight tiers** (`Tiers` panel + enemy Brain inspector). All progress is stored in `localStorage` (`game_data`) with a versioned migration pipeline (`src/storage.ts`).
- **God Mode**: equipping the `mod_energy_siphon` modifier lets Blue charge an energy bar (`MAX_ENERGY = 100`, 5 segments). At 100% energy, the player can trigger **God Mode** (`UNLOCK POWER` / `Space`) — Blue restores HP, blasts the opponent back radially, and switches to manual override with boosted stats, paused round timer, and endless Red respawns until energy runs out or Blue falls.

## Controls & UI

- **Desktop / Pointer**: keyboard `WASD` + `J/I/K/L` + `Space` with interactive on-screen keycaps, sliding side drawers (`Brain / Achievements / Tiers` on the left, `Inventory / Shop` on the right).
- Auto-aim toward the opponent is always active during manual override.
- HUD includes a speed switcher (`Pause / 1x / 2x / 3x`, unlocked via progression) and a menu (`RU/EN`, `UI Style: Analog/Classic`, sound mute, reset progress).
- **Debug Panel** (`0.25x` slow-mo, 100% energy charge, unlock all chips, `+500 CR`, hotkeys `P` and `Backspace`) is shown only in `import.meta.env.DEV`.

## Commands

- `npm run dev` — local dev server (Vite with HMR, including `config/*.yml`)
- `npm run build` — type-check and production build (`tsc && vite build`)
- `npm run preview` — preview the built `dist/` bundle
- `npm test` — build and run all unit tests (`node scripts/run-tests.mjs` -> `esbuild` + `node --test`, 254 tests)
