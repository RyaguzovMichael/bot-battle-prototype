# UI & Rendering Performance Rules (What NOT to Do)

Based on Safari and Chrome profiling over the 60 FPS Retina Canvas (`~2880x1556 px`), JavaScript and Canvas 2D take `< 1.2 ms/frame`. Every real drop to `30 FPS` and every `70-360 ms` stutter was caused by **DOM/CSS repainting and compositing**.

Follow these rules whenever editing CSS, DOM HUD, drawers, animations, or sprites:

1. **No `filter: drop-shadow(...)` or `filter: brightness(...)` on live-updating or repeated elements.**
   - Never apply `filter: drop-shadow` to containers whose children repaint frequently (timer, credits, HUD) or to animated SVG lightning paths (`stroke-dashoffset`) — in Chrome this tanks idle FPS from 60 down to ~30.
   - Never apply `filter: drop-shadow` to icons inside mass lists (`.chip-tile`, inventory, shop).

2. **No `box-shadow`, tiled JPEG backgrounds, or multi-`radial-gradient` `::before` rivets on repeated cards and sliding drawers.**
   - Inside grids of 20-80+ items (`.chip-tile`, `.chip-slot`, `.brain-cell-card`, achievement/tier cards), avoid `box-shadow`, 4-5 `radial-gradient` rivet pseudo-elements, and tiled JPEG textures (`var(--metal-tex)` / `var(--rust-tex)`): in Safari CoreGraphics this creates hundreds of rasterization ops and stalls drawer opening.
   - Use a flat color or single simple `linear-gradient`, a crisp `border`, and `contain: layout paint style`. Blurred glow (`box-shadow`) is only acceptable on tiny indicator LEDs (`<= 12px`).

3. **Never animate `box-shadow`, `filter`, `width`, or `left/right/top/bottom` in `@keyframes` or `transition`.**
   - Animate only GPU-composited properties: `transform: translate3d(...)` / `scale(...)` and `opacity`.
   - Never toggle `box-shadow` (e.g. `box-shadow: none` on `[hidden]`) at the start of a large drawer's `transform` transition — changing `box-shadow` forces the browser to reallocate and re-rasterize the entire Retina backing store on frame 1 (`80-220 ms` freeze).
   - Avoid `visibility: hidden` on animated sliding drawers if you want smooth slides without GPU layer eviction; park closed drawers off-screen via `translate3d(±100%, 0, 0)` + `pointer-events: none`.

4. **Never mutate classes or CSS custom properties on `document.documentElement` (`<html>`) during interactive actions (clicks, drawer toggles, resizes).**
   - Because theme rules match `:root[data-ui-theme="..."]`, any mutation on `document.documentElement` invalidates and recalculates styles for the **entire document** on the click frame.
   - Apply state classes and CSS variables directly to the consumer elements (e.g. `.is-drawer-open` on `#brain-nav-rail` / `#right-nav-rail`, `--arena-center-x` / `--*-drawer-inset` directly on `.bottom-dock` and `#debug-panel`).

5. **Never write to the DOM at 60 FPS without dirty-checking.**
   - In `hud.update()` and similar per-frame loops, cache previous values (`--fill`, `dataset.*`, `style.height`, `textContent`) and only touch the DOM when a value actually changes.
   - Avoid synchronous `getBoundingClientRect()` right after DOM mutations in click handlers when dimensions can be derived analytically (prevents forced synchronous layout).

6. **Pre-bake Canvas sprite crops to working display resolution.**
   - Do not call `ctx.drawImage(sheet1024x1024, sx, sy, sw, sh, ...)` dozens of times per frame with 5-8x runtime downscaling and rotation. On atlas load, pre-bake each sprite crop (and its `flash`/`shock` tinted variants) once into a compact offscreen canvas (`~2.5 px` per world unit), and mark DOM `<img>` icons with `decoding="async"`.

7. **Profile and verify properly.**
   - Always test performance in **both Safari and Chrome** on a progressed save with many chips.
   - When diagnosing lag, measure `rAF` delta vs `JS` time first (to separate compositor/rasterization stalls from JS/Canvas) instead of guessing.
