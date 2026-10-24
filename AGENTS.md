# AGENTS.md — Skydrift

Browser flight sim: raw WebGL 1 + a 2D HUD canvas, no framework. Bun + TypeScript strict + Biome. No runtime dependencies.

## Commands

- `bun run dev` — hot-reload dev server (`bun --hot index.html`, port 3000)
- `bun run build` — wipes `dist/` first (`bun run clean`), then minified bundle to `dist/` (gitignored); `bun build` itself never empties `--outdir`, so stale hashed bundles accumulate without it
- `bun run preview` — static server for `dist/` (port 4173); double-clicking `dist/index.html` never works: ES-module bundles and blob-URL workers are blocked on `file://`
- `bun test` — all suites; single file: `bun test tests/camera.test.ts`; single test: `bun test -t "chase camera"`
- Verify in CI order: `bun run typecheck` → `bun run lint` → `bun test` → `bun run build` (see `.github/workflows/ci.yml`). Run `bun run format` before `lint` — Biome enforces import order and will otherwise fail `lint`.

## Toolchain quirks

- Imports must include the `.ts` extension (`allowImportingTsExtensions`); `verbatimModuleSyntax` means type-only imports must use `import type`.
- `tsconfig.json` includes only `src` — `tests/` is NOT typechecked by tsc, but Biome lints `src tests`, so tests must still be biome-clean (single quotes, 2-space indent, 100-col, sorted imports).
- `bunx biome ci .` (CI) is stricter than `bun run lint` locally; `bun run format` auto-fixes sorting/style.

## Architecture boundaries

- `src/core/` = pure logic (no DOM/WebGL). It must NEVER import from `src/render/`, `src/platform/`, or `src/ui/`. `src/game.ts` + `src/main.ts` are the wiring root; `index.html` bootstraps `src/main.ts`.
- No module-level mutable state or singletons in `src/`. Dependencies are injected from `Game`: one `TerrainField` instance is passed into `Plane`, `World` (Weather + RingSpawner) and `Renderer`; height functions are required constructor params. Palette state lives in `render/env.ts` `Env`, owned by `Renderer` and passed to mesh builders via `MeshCtx.env`.
- Rendering is WebGL **1** only (no GLSL ES 3.0, no VAOs). Mesh builders in `src/render/mesh/` push interleaved vertices into shared `Float32Array`s via `MeshCtx` (`render/mesh/common.ts`); sprite batches go through `render/spritepass.ts`.

## Testing conventions

- Tests live in `tests/*.test.ts` and cover `src/core/` plus any `src/render/` mesh-generation or geometry helpers that do NOT touch WebGL/DOM. Keep GL entry points as thin wrappers around pure functions (e.g. `bakeChunk` in `render/chunks.ts` builds vertex/index arrays; `TerrainChunks.build` only uploads them) so the pure part is testable — `tests/chunks.test.ts` asserts chunk border invariants. `platform/`/`ui/` and GL/DOM-bound code stay untested.
- Avoid `Math.random` flakiness: assert structural invariants (counts, bounds, distances) rather than exact random values; inject flat height fns (`() => 0`); park rings far away (`farRing()` helper in `world.test.ts`).

## Workflow

- `plan.txt` is the roadmap. One commit per plan step; update `plan.txt` progress BEFORE each commit. Commit message style: `Scope: description` (e.g. `Renderer: extract Camera class...`).
