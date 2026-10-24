# Skydrift — Flight Simulator

A small browser flight simulator: procedural terrain, golden rings, combo
scoring, stall/crash physics, clouds, turbulence and WebAudio engine sound.
Rendered with raw WebGL 1 + a 2D HUD canvas. No game framework.

Built with [Bun](https://bun.sh) and TypeScript (strict). Formatted and linted
with [Biome](https://biomejs.dev).

## Requirements

- Bun >= 1.2

## Getting started

```bash
bun install
bun run dev
```

Opens a hot-reloading dev server (default `http://localhost:3000`).

## Scripts

| Script              | What it does                                        |
| ------------------- | --------------------------------------------------- |
| `bun run dev`       | Dev server with hot reload (`bun --hot index.html`) |
| `bun run build`     | Production build to `dist/` (minified, hashed)      |
| `bun run clean`     | Wipe `dist/`; `build` runs it first                 |
| `bun run typecheck` | `tsc --noEmit`                                      |
| `bun test`          | Unit tests for `src/core/`                          |
| `bun run lint`      | Biome check (no writes)                             |
| `bun run format`    | Biome check with autofix                            |

## Controls

| Key(s)         | Action                  |
| -------------- | ----------------------- |
| `W` / `S`      | Throttle up / down      |
| `Arrow keys`   | Pitch / roll            |
| `A` / `D`      | Rudder                  |
| `C`            | Change camera           |
| `Esc`          | Pause / resume          |

Fly through the golden rings to score; chaining them quickly builds a combo.
Restart a flight from the pause menu (`Esc`) or the end-of-flight menu.

## Project structure

```
index.html          Entry point (single <script type="module">)
src/
  main.ts           Bootstraps the Game
  game.ts           Game loop, state machine, dependency wiring
  core/             Pure logic, no DOM/WebGL: plane physics, world/rings/
                    spawn, weather, camera math, scoring, input, fx,
                    autopilot, noise + TerrainField, terrain colors, types
  render/           WebGL 1 renderer, Env palette, sky, water, particles,
                    sprite pass, shaders, GL helpers
    mesh/           Geometry builders (terrain, trees, rings, plane,
                    birds, rain, sprites)
  platform/         WebAudio engine sound, keyboard input
  ui/               hud.ts (2D canvas HUD), ui.ts (menus)
tests/              bun test suites covering src/core
plan.txt            Roadmap
```

## CI

`.github/workflows/ci.yml` runs typecheck, `biome ci` and the production
build on push/PR.
