# Architecture & File Map

The codebase is strictly separated into a DOM/Canvas-free simulation (`src/sim/`), input handling (`src/input/`), 2D Canvas rendering (`src/render/`), procedural audio (`src/audio/`), DOM HUD & progression panels (`src/ui/`, `src/styles/`), and external YAML balance configs (`config/`).

```text
.
├── index.html                        # Canvas, DOM HUD, side drawers (Brain/Achievements/Tiers, Inventory/Shop), modals, and dev panel
├── vite.config.ts                    # Vite configuration (base: './' + YAML plugin)
├── tsconfig.json                     # Strict TypeScript configuration
├── config/                           # Balance and visual constants (YAML)
│   ├── arena.yml                     # Arena, round, HP blocks, movement physics, input buffer
│   ├── combat.yml                    # Abilities (jab/push/block/dash + full god-* replacements, angles in degrees), block params
│   ├── economy.yml                   # Credit rewards, chip/slot/grade prices, brain cell limits
│   ├── god-mode.yml                  # Energy bar and God Mode parameters (drain, blast, respawn zone)
│   └── visuals.yml                   # Palette (PALETTE), camera, and scene settings
├── scripts/
│   ├── yamlParser.mjs                # Zero-dependency YAML parser + Vite and esbuild plugins
│   └── run-tests.mjs                 # Unit test runner (bundles tests/*.test.ts via esbuild and runs node --test)
├── public/
│   ├── manifest.webmanifest          # PWA manifest (fullscreen/standalone for mobile)
│   ├── icon.svg                      # Vector app icon
│   └── assets/
│       ├── bots/                     # Blue and Red drone sprite maps (blue.png, red.png) for Analog theme
│       ├── world/                    # Scrapyard world sprites (arena-floor, scrapyard-ground, spectators, props, scrap-clutter)
│       ├── chips/                    # Brain chip PNG icons (128x128) for Analog theme
│       └── ui/                       # Nixie bulb layers (nixie-bulb-back.png, nixie-bulb-glass.png)
├── .github/workflows/
│   └── deploy-pages.yml              # GitHub Pages CI/CD deployment
├── tests/
│   ├── helpers.ts                    # Shared test helpers (spawn, stepping, God Mode activation)
│   ├── sim.test.ts                   # Combat simulation, God Mode, energy gain, and round-flow tests
│   ├── ai-input.test.ts              # BrainEngine/Bot and DOM-free InputLogic tests
│   ├── brain.test.ts                 # Brain chips, slots, priority, fatigue, and modifier tests
│   ├── economy.test.ts               # Economy, buy/sell, and slot/chip upgrade tests
│   ├── enemies.test.ts               # 20-tier enemy ladder and build rotation tests
│   ├── onboarding.test.ts            # Onboarding stages, achievements, and unlocks tests
│   ├── cleanup.test.ts               # Post-round cleaner bot arena cleanup tests
│   ├── fighter-stun-visuals.test.ts  # Fighter stun visual effect tests
│   └── storage-config.test.ts        # localStorage migrations, YAML parser, and config/*.yml tests
└── src/
    ├── main.ts                       # Entry point: module wiring, game loop (20 Hz sim + 60 FPS render), save persistence
    ├── config.ts                     # Typed config/*.yml loader and derived constants
    ├── types.ts                      # State/command/event types and shared utilities (math, easing, spring, PRNG, ability phases)
    ├── storage.ts                    # Versioned localStorage game_data persistence with sanitization and migration chain
    ├── vite-env.d.ts                 # Vite ambient types and *.yml module declarations
    ├── assets/ui/                    # Analog theme UI textures & housings (nixie-housing-main, credits-pod, speed-cover-plate, metal/rust)
    ├── sim/                          # Pure 20 Hz simulation, brain, and progression (no DOM/Canvas)
    │   ├── physics.ts                # Movement, acceleration/drag, drop-in, body collisions, round-end physics
    │   ├── combat.ts                 # Cooldowns, ability activation, simultaneous hit/block resolution
    │   ├── match.ts                  # Spawn/respawn, energy, God Mode, win conditions, resetRound, stepSim orchestrator
    │   └── brain/                    # Programmable AI brain, economy, enemy ladder, and onboarding
    │       ├── types.ts              # Types for chips, slots, cells, economy, achievements, and tier ladder
    │       ├── chips.ts              # Chip catalog (conditions, actions, modifiers, movement) and parameters
    │       ├── slots.ts              # Chip, socket, and grade compatibility validation
    │       ├── loadout.ts            # Starter brain loadout and equip/swap operations
    │       ├── engine.ts             # BrainEngine evaluator: top-down cell priority, cooldowns, fatigue
    │       ├── economy.ts            # Build cost calculation, buying/selling/upgrading chips, slots, and cells
    │       ├── enemies.ts            # 20 weight tiers, win/loss streaks, and opponent selection
    │       ├── enemyRosterData.ts    # Enemy brain presets per tier and strength band
    │       ├── onboarding.ts         # Staged onboarding, achievements, and panel/feature unlocks
    │       └── roundStats.ts         # Per-round brain cell trigger statistics
    ├── input/                        # Player input
    │   ├── inputLogic.ts             # Pure DOM-free input state, buffering, and ControlCommand builder
    │   └── inputController.ts        # DOM adapter: WASD/JIKL/Space keyboard and on-screen pointer buttons
    ├── render/                       # 2D Canvas rendering (split by responsibility)
    │   ├── renderer.ts               # Frame pipeline orchestrator and SimEvent routing to visual subsystems
    │   ├── camera.ts                 # Viewport/resize, drawer insets, dynamic camera, zoom, screen shake, hitstop
    │   ├── environment.ts            # Baked scrapyard backdrop & arena floor (Analog/Classic), props, spectator bots
    │   ├── botSprites.ts             # Fighter sprite-map atlas with pre-baked crops and flash/shock variants
    │   ├── worldSprites.ts           # World, spectator, prop, and clutter sprite atlas with pre-baked crops
    │   ├── cleanup.ts                # Cleaner bot dispatch and arena debris sweeping between rounds
    │   ├── decals.ts                 # Persistent arena combat decals (oil, scorch marks, skid trails, craters)
    │   ├── shadows.ts                # All shadows (platform, props, spectators, scrap, drop-in, directional fighter shadows)
    │   ├── lighting.ts               # All lighting (spotlights, floor pools, volumetric beams, rim glow, rim sheen, prop glows)
    │   ├── electricity.ts            # All electricity & lightning (primitives, arena rim, cable, block counter-shock, God Mode)
    │   ├── fighters.ts               # Interpolation, spring physics, poses, drone rendering (sprites/procedural), shield, KO debris
    │   └── vfx.ts                    # Particles/sparks, smoke, dust/embers, dash/strike trails, shockwaves, chants, God vignette
    ├── audio/                        # Procedural Web Audio API
    │   ├── soundEngine.ts            # AudioContext, master bus/compressor, noise buffer, primitives, mute, SimEvent routing
    │   ├── ambient.ts                # Continuous rim electricity hum, crowd chants, and victory noise
    │   └── sfx.ts                    # One-shot combat, landing, ring-out, explosion, shop/upgrade, and God Mode SFX
    ├── ui/                           # DOM HUD, brain/economy drawers, themes, and localization
    │   ├── hud.ts                    # 5-block HP bars, energy bar/surge, Unlock Power, timer (Classic/Nixie), speed, cooldowns, dev panel
    │   ├── brainUi.ts                # Side drawers (Brain, Achievements, Tiers, Inventory, Shop), chip drag-and-drop, onboarding
    │   ├── chipCatalog.ts            # Chip metadata, icons (SVG/PNG), and localized descriptions
    │   ├── enemyBrainModal.ts        # Current opponent brain inspector modal
    │   ├── uiTheme.ts                # Live UI & graphics theme switcher (`analog` default / `classic`, localStorage)
    │   ├── windowControls.ts         # Top-right menu popover, mute toggle, progress reset, and debug hotkeys
    │   └── i18n.ts                   # RU/EN localization dictionaries (UI, chips, achievements, crowd chants)
    └── styles/                       # Modular CSS (theme-scoped via `:where(:root[data-ui-theme="..."])`)
        ├── index.css                 # Entry point (@import themes and shared brain-ui.css)
        ├── brain-ui.css              # Shared styles for side drawers, chip grids, inventory, shop, achievements, and tiers
        ├── theme-classic.css         # Classic theme styles (neon/SVG HUD)
        ├── theme-analog-base.css     # Analog theme base styles (Nixie timer, industrial metal HUD)
        └── theme-analog-overrides.css # Analog theme overrides for brain drawers, vertical tabs, and chips
```

## CSS Theme Conventions

- Every theme selector in `theme-classic.css`, `theme-analog-base.css`, and `theme-analog-overrides.css` MUST be prefixed with `:where(:root[data-ui-theme="..."])` (zero specificity) so it never overrides single-class rules in the shared `brain-ui.css` (especially the universal reset `* { margin: 0; padding: 0; }`).
