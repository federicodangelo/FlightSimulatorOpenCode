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
| `bun run typecheck` | `tsc --noEmit`                                      |
| `bun run lint`      | Biome check (no writes)                             |
| `bun run format`    | Biome check with autofix                            |

## Controls

| Key(s)         | Action                  |
| -------------- | ----------------------- |
| `W` / `S`      | Throttle up / down      |
| `Arrow keys`   | Pitch / roll            |
| `A` / `D`      | Rudder                  |
| `C`            | Change camera           |
| `T`            | Toggle turbulence       |
| `U`            | Toggle meters / feet    |
| `R`            | Reset plane             |
| `Esc`          | Pause / resume          |

Fly through the golden rings to score; chaining them quickly builds a combo.

## Project structure

```
index.html          Entry point (single <script type="module">)
src/
  main.ts           Bootstraps the Game
  game.ts           Game loop, state machine, input, DOM wiring
  plane.ts          Flight model / physics
  terrain.ts        Procedural heightmap + coloring (value-noise fbm)
  noise.ts          Hash-based value noise + fbm
  renderer.ts       WebGL 1 renderer: GL state, camera, particles
  sky.ts            Sky gradient + sun glow as a fullscreen quad shader
  mesh/             Geometry builders (terrain, rings, plane mesh, sprites)
  hud.ts            2D canvas HUD (gauges, compass, minimap)
  world.ts          Rings + cloud placement
  audio.ts          WebAudio engine sound
  types.ts          Shared types (Vec3, RGBA, InputState, ...)
```

## CI

`.github/workflows/ci.yml` runs typecheck, `biome ci` and the production
build on push/PR.
