import { Camera, type ViewMode } from '../core/camera.ts';
import type { Plane } from '../core/plane.ts';
import type { TerrainField } from '../core/terrain.ts';
import type { Matrix4, Vec2, Vec3 } from '../core/types.ts';
import type { World } from '../core/world.ts';
import type { ChunkPool } from './chunkjobs.ts';
import { TerrainChunks, type TerrainDraw } from './chunks.ts';
import { DebrisSystem } from './debris.ts';
import { Env } from './env.ts';
import {
  type MainProg,
  makeMainProg,
  makeSprProg,
  makeTerrainProg,
  makeTexture,
  type SprProg,
  type TerrainProg,
} from './gl.ts';
import { buildAirports, buildRunwayLights } from './mesh/airport.ts';
import { buildBirds } from './mesh/birds.ts';
import { buildCockpit } from './mesh/cockpit.ts';
import { frustumPlanes, type MeshCtx, pushSprite, pushVertex } from './mesh/common.ts';
import { buildDebris } from './mesh/debris.ts';
import {
  buildPlane,
  buildPropBlades,
  buildPropDisc,
  buildShadow,
  type MeshTri,
  makePlaneMesh,
} from './mesh/plane-mesh.ts';
import { buildRain } from './mesh/rain.ts';
import { buildRings } from './mesh/rings.ts';
import {
  buildClouds,
  buildFogs,
  buildParticles,
  buildRainDecks,
  buildStormDecks,
} from './mesh/sprites.ts';
import { TREE_R } from './mesh/terrain.ts';
import { ParticleSystem } from './particles.ts';
import { FS_MAIN, FS_SPR, VS_MAIN, VS_SPR, VS_TERRAIN } from './shaders.ts';
import { Sky } from './sky.ts';
import { SpritePass } from './spritepass.ts';
import { makeFireSprite, makePuffSprites } from './sprites.ts';
import { Water } from './water.ts';
import { createChunkPool } from './workerpool.ts';

// Copy for the HUD fallback screen. Only the renderer knows why the 3D view
// stopped, so the reason lives here; the UI layer just draws whatever string it
// is handed.
const NOTE_NO_CONTEXT =
  'Your browser would not give Skydrift a WebGL context, so there is nothing to draw with. Enable hardware acceleration in the browser settings, update the graphics driver, or try another browser, then reload this page.';
const NOTE_LOST =
  'The graphics context was lost — the browser or the GPU driver reclaimed it — so the 3D view has stopped and the flight has been paused.';

const noteInitFailed = (err: unknown): string =>
  `WebGL started, but Skydrift could not build its shaders and buffers: ${String(err)}. Reload this page; if it keeps happening the graphics driver is the likely cause.`;
const noteRestoreFailed = (err: unknown): string =>
  `The graphics context came back but could not restart: ${String(err)}. Reload this page to keep flying.`;
const noteDrawFailed = (err: unknown): string =>
  `Skydrift stopped drawing the 3D view: ${String(err)}. The flight keeps running, but the scene needs a page reload to come back.`;

export class Renderer implements MeshCtx {
  public cv: HTMLCanvasElement;
  public gl: WebGLRenderingContext | null;
  private hudCv: HTMLCanvasElement;
  public ctx: CanvasRenderingContext2D;
  public cam: Camera;
  private ps = new ParticleSystem();
  private debris = new DebrisSystem();
  private wrecked = false;
  private planeMesh: MeshTri[];
  public W = 0;
  public H = 0;
  public env = new Env();
  public wind: Vec2 = [0, 0];
  public terrain: TerrainField;
  private main!: MainProg;
  private terrainProg!: TerrainProg;
  private sprProg!: SprProg;
  private spr!: SpritePass;
  private bufOpaque!: WebGLBuffer;
  private bufBlend!: WebGLBuffer;
  private opaqueData!: Float32Array;
  private blendData!: Float32Array;
  private texPuff!: WebGLTexture;
  private texFire!: WebGLTexture;
  private sky!: Sky;
  private water!: Water;
  private chunks!: TerrainChunks;
  private chunkPool: ChunkPool | undefined = undefined;
  // Non-null while the 3D side cannot draw: the reason why, which the UI layer
  // shows on the HUD canvas so a dead GL context reads as a message instead of
  // a black window.
  private note: string | null = null;
  // Set by Game: a lost context pauses the sim so nobody flies blind.
  public onGlLost?: () => void;
  public statVerts = 0;
  public statTris = 0;
  public statCalls = 0;
  public statWorkers = 0;
  public drawDistMult = 1;
  public lodOn = true;
  public waterHigh = true;

  public get statChunkRes(): number {
    return this.gl ? this.chunks.resident : 0;
  }
  public get statChunkQueued(): number {
    return this.gl ? this.chunks.jobsQueued : 0;
  }
  public get statChunkInFlight(): number {
    return this.gl ? this.chunks.jobsInFlight : 0;
  }
  public get statHashFails(): number {
    return this.gl ? this.chunks.hashFails : 0;
  }
  /** Why the 3D view is unavailable, or null when it is drawing normally. */
  public get glNote(): string | null {
    return this.note;
  }
  public mirrorWeatherFrame(world: World, dt: number, x: number, y: number, z: number): void {
    if (this.gl) this.chunks.mirrorWeatherFrame(world, dt, x, y, z);
  }
  public get camPos(): Vec3 | null {
    return this.cam.pos;
  }
  public set camPos(v: Vec3 | null) {
    this.cam.pos = v;
  }
  public get viewMode(): ViewMode {
    return this.cam.viewMode;
  }
  public set viewMode(v: ViewMode) {
    this.cam.viewMode = v;
  }
  public get shake(): number {
    return this.cam.shake;
  }
  public set shake(v: number) {
    this.cam.shake = v;
  }
  public get F(): Vec3 {
    return this.cam.F;
  }
  public get R(): Vec3 {
    return this.cam.R;
  }
  public get U(): Vec3 {
    return this.cam.U;
  }

  constructor(canvas: HTMLCanvasElement, terrain: TerrainField, camRand: () => number) {
    this.cv = canvas;
    this.terrain = terrain;
    this.cam = new Camera(camRand);
    this.gl = canvas.getContext('webgl', { alpha: false, antialias: true, depth: true });
    this.hudCv = document.getElementById('hud') as HTMLCanvasElement;
    this.ctx = this.hudCv.getContext('2d')!;
    this.planeMesh = makePlaneMesh();
    if (this.gl) {
      try {
        this.initGL();
      } catch (err) {
        // A driver that hands back a context but rejects the shaders used to
        // throw straight out of the constructor, leaving a blank page with the
        // reason buried in the console.
        this.gl = null;
        this.note = noteInitFailed(err);
      }
    } else {
      this.note = NOTE_NO_CONTEXT;
    }
    this.resize();
    window.addEventListener('resize', () => this.resize());
    canvas.addEventListener('webglcontextlost', (ev: Event) => this.onContextLost(ev));
    canvas.addEventListener('webglcontextrestored', () => this.onContextRestored());
  }

  /**
   * Losing the context invalidates every program, buffer and texture, so
   * drawing has to stop at once; preventDefault is what asks the browser to
   * fire the restore event later. The bake pool goes with it — its results
   * would land in a renderer that can no longer upload them — and Game pauses
   * the flight so nobody is steering a plane they cannot see.
   */
  private onContextLost(ev: Event): void {
    ev.preventDefault();
    if (!this.gl) return;
    this.gl = null;
    this.chunkPool?.terminate();
    this.chunkPool = undefined;
    this.note = NOTE_LOST;
    this.onGlLost?.();
  }

  private onContextRestored(): void {
    const gl = this.cv.getContext('webgl', { alpha: false, antialias: true, depth: true });
    if (!gl) {
      this.note = NOTE_NO_CONTEXT;
      return;
    }
    this.gl = gl;
    try {
      // Every handle from the old context is gone: programs, the sky, water,
      // sprites and the chunk store are all rebuilt from scratch (worker pool
      // included) and rendering resumes where it left off.
      this.initGL();
      this.note = null;
    } catch (err) {
      this.gl = null;
      this.chunkPool?.terminate();
      this.chunkPool = undefined;
      this.note = noteRestoreFailed(err);
    }
  }

  private initGL() {
    const gl = this.gl!;
    this.main = makeMainProg(gl, VS_MAIN, FS_MAIN);
    this.terrainProg = makeTerrainProg(gl, VS_TERRAIN, FS_MAIN);
    this.sprProg = makeSprProg(gl, VS_SPR, FS_SPR);
    this.spr = new SpritePass(gl, this.sprProg);

    this.bufOpaque = gl.createBuffer()!;
    this.bufBlend = gl.createBuffer()!;

    this.opaqueData = new Float32Array(30000 * 7);
    this.blendData = new Float32Array(10000 * 7);

    this.texPuff = makeTexture(gl, makePuffSprites()[0]);
    this.texFire = makeTexture(gl, makeFireSprite());
    this.sky = new Sky(gl);
    this.water = new Water(gl);
    const nCores = navigator.hardwareConcurrency ?? 4;
    // A blocked blob URL or a browser that refuses workers must not take the
    // renderer down: with no pool TerrainChunks bakes everything on main.
    let pool: ChunkPool | undefined;
    try {
      pool = createChunkPool(Math.max(1, Math.min(2, nCores - 1)));
    } catch (err) {
      pool = undefined;
      console.warn(`chunk workers unavailable, baking on the main thread: ${String(err)}`);
    }
    this.statWorkers = pool ? pool.ports.length : 0;
    this.chunkPool = pool;
    this.chunks = new TerrainChunks(gl, this.terrain, pool);
  }

  private resize() {
    this.W = window.innerWidth;
    this.H = window.innerHeight;
    this.cv.width = this.W;
    this.cv.height = this.H;
    this.hudCv.width = this.W;
    this.hudCv.height = this.H;
    this.cam.resize(this.W, this.H);
  }

  public emit(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    r: number,
    kind: number,
  ) {
    this.ps.emit(x, y, z, vx, vy, vz, life, r, kind);
  }

  public explode(x: number, y: number, z: number, vx = 0, vy = 0, vz = 0) {
    this.ps.explode(x, y, z);
    this.debris.burst(x, y, z, vx, vy, vz);
    this.wrecked = true;
    this.shake = 1;
  }

  public splash(x: number, y: number, z: number) {
    this.ps.splash(x, y, z);
    this.wrecked = true;
    this.shake = 0.6;
  }

  public vapor(x: number, y: number, z: number) {
    this.ps.vapor(x, y, z);
  }

  public clearParts() {
    this.ps.clear();
    this.debris.clear();
    this.wrecked = false;
  }

  public project(p: Vec3): Vec3 | null {
    return this.cam.project(p);
  }

  public fogT(d: number): number {
    return this.cam.fogT(d * this.env.visMul);
  }

  public setDrawDistance(mult: number): void {
    const m = Math.min(4, Math.max(1, Math.round(mult)));
    this.drawDistMult = m;
    this.cam.setViewScale(m);
    if (this.gl) {
      this.chunks.setViewScale(m);
      this.water.setViewScale(m);
    }
  }

  public setLodEnabled(on: boolean): void {
    this.lodOn = on;
    if (this.gl) this.chunks.setLodEnabled(on);
  }

  public setWaterQuality(high: boolean): void {
    this.waterHigh = high;
    if (this.gl) this.water.setQualityHigh(high);
  }

  public buildView(): Matrix4 {
    return this.cam.buildView();
  }

  public buildProj(): Matrix4 {
    return this.cam.buildProj();
  }

  public pushV(
    d: Float32Array,
    o: number,
    x: number,
    y: number,
    z: number,
    r: number,
    g: number,
    b: number,
    a: number,
  ): number {
    // MeshCtx conformance; the record layout and the overflow policy live in
    // mesh/common.ts so they can be tested without a GL context.
    return pushVertex(d, o, x, y, z, r, g, b, a);
  }

  public pushS(
    d: Float32Array,
    o: number,
    x: number,
    y: number,
    z: number,
    u: number,
    v: number,
    a: number,
  ): number {
    return pushSprite(d, o, x, y, z, u, v, a);
  }

  public render(plane: Plane, world: World, time: number, dt: number): void {
    // The HUD canvas is the surface menus and the fallback notice draw on, so
    // it gets cleared whether or not there is a GL context behind the scene.
    this.ctx.clearRect(0, 0, this.W, this.H);
    if (!this.gl) return;
    try {
      this.drawScene(plane, world, time, dt);
    } catch (err) {
      // A throw inside a mesh builder (a water block that outgrew its index
      // budget, say) would otherwise escape the frame callback and take the
      // whole rAF loop with it: the page freezes on the last painted frame with
      // the reason only in the console. The notice below is what survives.
      this.gl = null;
      this.note = noteDrawFailed(err);
    }
  }

  private drawScene(plane: Plane, world: World, time: number, dt: number): void {
    const gl = this.gl;
    if (!gl) return;
    const cockpit = this.viewMode === 'cockpit';
    this.wind = world.weather.windVec();
    this.cam.follow(plane, dt);
    const cam = this.cam.pos!;
    this.cam.updateShake(dt);

    const view = this.buildView(),
      proj = this.buildProj();
    gl.viewport(0, 0, this.W, this.H);
    gl.clearColor(0, 0, 0, 0);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const sun = this.project([
      cam[0] + this.env.L[0] * 9000,
      cam[1] + this.env.L[1] * 9000,
      cam[2] + this.env.L[2] * 9000,
    ]);
    gl.disableVertexAttribArray(this.main.aPos);
    gl.disableVertexAttribArray(this.main.aCol);
    gl.disableVertexAttribArray(this.terrainProg.aPos);
    gl.disableVertexAttribArray(this.terrainProg.aCol);
    gl.disableVertexAttribArray(this.terrainProg.aNor);
    this.spr.disableAttribs();
    this.sky.draw(this.W, this.H, sun ? [sun[0], sun[1]] : null, this.env);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);

    let o = 0;
    const od = this.opaqueData;
    const pl = frustumPlanes(view, proj);
    this.chunks.update(cam, world);
    const tdraws = this.chunks.visibleFor(cam, pl);
    const terr = this.drawTerrain(tdraws, view, proj);
    const trees = this.drawTrees(tdraws, view, proj);
    o = buildAirports(this, this.terrain, cam, od, o);
    o = buildBirds(this, world, plane, time, od, o);
    o = buildRings(this, world, cam, time, od, o, false);
    if (!this.wrecked) {
      if (!cockpit) {
        o = buildPlane(this, plane, this.planeMesh, od, o);
        o = buildPropBlades(this, plane, od, o);
      } else {
        o = buildCockpit(this, plane, od, o);
        o = buildPropBlades(this, plane, od, o);
      }
    } else {
      o = buildDebris(this, this.debris.list, od, o);
    }
    this.drawMain(view, proj, this.bufOpaque, od, o / 7);

    const [wVerts, wTris] = this.water.draw(
      this,
      world,
      plane,
      this.terrain,
      pl,
      view,
      proj,
      cam,
      this.cam.fogStart,
      this.cam.fogSpan,
      time,
    );

    let b = 0;
    const bd = this.blendData;
    if (!cockpit && !this.wrecked) b = buildShadow(this, plane, bd, b);
    b = buildRings(this, world, cam, time, bd, b, true);
    if (!this.wrecked) b = buildPropDisc(this, plane, bd, b);
    b = buildRain(this, world, plane, bd, b);
    b = buildRunwayLights(this, this.terrain, cam, bd, b, time);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    this.drawMain(view, proj, this.bufBlend, bd, b / 7);

    this.ps.update(dt, this.wind);
    this.debris.update(dt, (x, z) => this.terrain.height(x, z));
    let s = 0;
    const sd = this.spr.data;
    s = buildClouds(this, world, cam, sd, s);
    const sprCloudEnd = s;
    s = buildRainDecks(this, world, cam, sd, s);
    const sprGrayEnd = s;
    s = buildStormDecks(this, world, cam, sd, s);
    const sprStormEnd = s;
    s = buildFogs(this, world, cam, sd, s);
    const sprFogEnd = s;
    const sprPuffEnd = buildParticles(this, this.ps.parts, cam, sd, sprFogEnd, 0);
    const sprFireEnd = buildParticles(this, this.ps.parts, cam, sd, sprPuffEnd, 1);
    const sprCalls = this.spr.draw(
      view,
      proj,
      this.env,
      this.texPuff,
      this.texFire,
      sprCloudEnd,
      sprGrayEnd,
      sprStormEnd,
      sprFogEnd,
      sprPuffEnd,
      sprFireEnd,
    );

    const sprVerts = sprFireEnd / 6;
    let calls = 0;
    if (o) calls++;
    if (wTris) calls++;
    if (b) calls++;
    calls += sprCalls;
    this.statVerts = terr.verts + trees.verts + o / 7 + wVerts + b / 7 + sprVerts;
    this.statTris = terr.tris + trees.tris + o / 21 + wTris + b / 21 + (sprVerts * 2) / 3;
    this.statCalls = terr.calls + trees.calls + calls;
  }

  private drawTerrain(
    draws: TerrainDraw[],
    view: Matrix4,
    proj: Matrix4,
  ): { verts: number; tris: number; calls: number } {
    const out = { verts: 0, tris: 0, calls: 0 };
    if (!draws.length || !this.gl) return out;
    const gl = this.gl;
    const t = this.terrainProg;
    gl.useProgram(t.prog);
    gl.uniformMatrix4fv(t.uView, false, view);
    gl.uniformMatrix4fv(t.uProj, false, proj);
    gl.uniform3f(t.uFog, this.env.FOG[0], this.env.FOG[1], this.env.FOG[2]);
    gl.uniform2f(t.uFogR, this.cam.fogStart, this.cam.fogSpan);
    gl.uniform1f(t.uAmb, this.env.AMB);
    gl.uniform3f(t.uL, this.env.L[0], this.env.L[1], this.env.L[2]);
    gl.enableVertexAttribArray(t.aPos);
    gl.enableVertexAttribArray(t.aCol);
    gl.enableVertexAttribArray(t.aNor);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    for (const d of draws) {
      const l = d.chunk.lods[d.lod];
      gl.bindBuffer(gl.ARRAY_BUFFER, l.vbo);
      gl.vertexAttribPointer(t.aPos, 3, gl.FLOAT, false, 36, 0);
      gl.vertexAttribPointer(t.aCol, 3, gl.FLOAT, false, 36, 12);
      gl.vertexAttribPointer(t.aNor, 3, gl.FLOAT, false, 36, 24);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, l.ibo);
      gl.drawElements(gl.TRIANGLES, l.nTris * 3, gl.UNSIGNED_SHORT, 0);
      out.verts += l.nVerts;
      out.tris += l.nTris;
      out.calls++;
    }
    gl.disableVertexAttribArray(t.aPos);
    gl.disableVertexAttribArray(t.aCol);
    gl.disableVertexAttribArray(t.aNor);
    gl.disable(gl.CULL_FACE);
    return out;
  }

  // Static per-chunk tree VBOs on the main program, gated by chunk-center
  // distance so density drops off like the old per-tree 2600 m cap (now
  // scaled with the draw distance setting).
  private drawTrees(
    draws: TerrainDraw[],
    view: Matrix4,
    proj: Matrix4,
  ): { verts: number; tris: number; calls: number } {
    const out = { verts: 0, tris: 0, calls: 0 };
    if (!draws.length || !this.gl) return out;
    const gl = this.gl;
    const m = this.main;
    const r = TREE_R * this.drawDistMult;
    const r2 = r * r;
    let started = false;
    for (const d of draws) {
      const t = d.chunk.trees;
      if (!t || d.d2 > r2) continue;
      if (!started) {
        started = true;
        gl.useProgram(m.prog);
        gl.uniformMatrix4fv(m.uView, false, view);
        gl.uniformMatrix4fv(m.uProj, false, proj);
        gl.uniform3f(m.uFog, this.env.FOG[0], this.env.FOG[1], this.env.FOG[2]);
        gl.uniform2f(m.uFogR, this.cam.fogStart, this.cam.fogSpan);
        gl.enableVertexAttribArray(m.aPos);
        gl.enableVertexAttribArray(m.aCol);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, t.vbo);
      gl.vertexAttribPointer(m.aPos, 3, gl.FLOAT, false, 28, 0);
      gl.vertexAttribPointer(m.aCol, 4, gl.FLOAT, false, 28, 12);
      gl.drawArrays(gl.TRIANGLES, 0, t.nVerts);
      out.verts += t.nVerts;
      out.tris += t.nVerts / 3;
      out.calls++;
    }
    if (started) {
      gl.disableVertexAttribArray(m.aPos);
      gl.disableVertexAttribArray(m.aCol);
    }
    return out;
  }

  private drawMain(
    view: Matrix4,
    proj: Matrix4,
    buf: WebGLBuffer,
    data: Float32Array,
    count: number,
  ) {
    if (!count) return;
    const gl = this.gl!;
    gl.useProgram(this.main.prog);
    gl.uniformMatrix4fv(this.main.uView, false, view);
    gl.uniformMatrix4fv(this.main.uProj, false, proj);
    gl.uniform3f(this.main.uFog, this.env.FOG[0], this.env.FOG[1], this.env.FOG[2]);
    gl.uniform2f(this.main.uFogR, this.cam.fogStart, this.cam.fogSpan);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * 7), gl.STREAM_DRAW);
    gl.enableVertexAttribArray(this.main.aPos);
    gl.vertexAttribPointer(this.main.aPos, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(this.main.aCol);
    gl.vertexAttribPointer(this.main.aCol, 4, gl.FLOAT, false, 28, 12);
    gl.drawArrays(gl.TRIANGLES, 0, count);
  }
}
