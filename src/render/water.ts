import { clamp } from '../core/noise.ts';
import type { Plane } from '../core/plane.ts';
import type { TerrainField } from '../core/terrain.ts';
import { waterDeep, waterShallow } from '../core/terrain.ts';
import type { Matrix4, Vec3 } from '../core/types.ts';
import type { World } from '../core/world.ts';
import { ChunkStore } from './chunks.ts';
import {
  aBoxVisible,
  boxInside,
  type MeshCtx,
  makeProgram,
  quadVisible,
  shadowFactor,
} from './mesh/common.ts';

const VS_WATER = [
  'attribute vec3 aPos;',
  'attribute vec4 aCol;',
  'uniform mat4 uView;',
  'uniform mat4 uProj;',
  'varying highp vec3 vWP;',
  'varying mediump float vSh;',
  'varying mediump float vDepth;',
  'varying mediump vec3 vVP;',
  'void main() {',
  '  vWP = aPos;',
  '  vSh = aCol.a;',
  '  vDepth = aCol.r;',
  '  vec4 vp = uView * vec4(aPos, 1.0);',
  '  vVP = vp.xyz;',
  '  gl_Position = uProj * vp;',
  '}',
].join('\n');

const FS_WATER = [
  // 'highp' is not a legal fragment precision on every WebGL 1 implementation;
  // declaring it unconditionally fails the compile on those drivers.
  '#ifdef GL_FRAGMENT_PRECISION_HIGH',
  'precision highp float;',
  '#else',
  'precision mediump float;',
  '#endif',
  'varying highp vec3 vWP;',
  'varying mediump float vSh;',
  'varying mediump float vDepth;',
  'varying mediump vec3 vVP;',
  'uniform vec3 uCam;',
  'uniform vec3 uFog;',
  'uniform vec3 uL;',
  'uniform vec3 uSUNT;',
  'uniform vec3 uSkyH;',
  'uniform vec3 uSkyZ;',
  'uniform vec3 uDeep;',
  'uniform vec3 uShallow;',
  'uniform vec2 uFogR;',
  'uniform float uTime;',
  'void main() {',
  '  highp vec2 p = vWP.xz;',
  '  highp float t = uTime;',
  '  highp float dx = 0.0;',
  '  highp float dz = 0.0;',
  '  highp float c1 = cos(dot(p, vec2(0.0245, 0.0249)) + t * 1.2);',
  '  dx += 0.0245 * c1; dz += 0.0249 * c1;',
  '  highp float c2 = cos(dot(p, vec2(-0.056, 0.042)) + t * 1.9);',
  '  dx += 0.5 * -0.056 * c2; dz += 0.5 * 0.042 * c2;',
  '  highp float c3 = cos(dot(p, vec2(0.047, -0.149)) + t * 2.7);',
  '  dx += 0.22 * 0.047 * c3; dz += 0.22 * -0.149 * c3;',
  '  highp float c4 = cos(dot(p, vec2(-0.14, -0.24)) + t * 3.5);',
  '  dx += 0.09 * -0.14 * c4; dz += 0.09 * -0.24 * c4;',
  '  vec3 n = normalize(vec3(-dx * 1.6, 1.0, -dz * 1.6));',
  '  vec3 vd = normalize(vWP - uCam);',
  '  float ndv = max(dot(n, -vd), 0.0);',
  '  float fres = 0.04 + 0.96 * pow(1.0 - ndv, 5.0);',
  '  vec3 refl = reflect(vd, n);',
  '  vec3 sky = mix(uSkyH, uSkyZ, clamp(refl.y, 0.0, 1.0));',
  '  float sd = max(dot(refl, uL), 0.0);',
  '  sky += uSUNT * (pow(sd, 900.0) * 1.6 + pow(sd, 45.0) * 0.15);',
  '  vec3 body = mix(uShallow, uDeep, vDepth) * vSh;',
  '  vec3 col = mix(body, sky, clamp(fres, 0.0, 1.0) * 0.85);',
  '  vec3 hv = normalize(uL - vd);',
  '  float nh = max(dot(n, hv), 0.0);',
  '  float spec = pow(nh, 160.0) * 1.4 + pow(nh, 24.0) * 0.12;',
  '  col += uSUNT * spec * vSh;',
  '  float foam = clamp(1.0 - vDepth * 9.0, 0.0, 1.0);',
  '  foam *= clamp(1.0 - length(vVP) / 1800.0, 0.0, 1.0);',
  '  float fn = 0.55 + 0.45 * sin(dot(p, vec2(0.06, 0.05)) - t * 2.2) *',
  '                     sin(dot(p, vec2(-0.04, 0.07)) + t * 1.7);',
  '  col = mix(col, vec3(0.92, 0.95, 0.97), clamp(foam * fn, 0.0, 1.0) * 0.6);',
  '  float ft = clamp((length(vVP) - uFogR.x) / uFogR.y, 0.0, 0.92);',
  '  col = mix(col, uFog, ft);',
  '  gl_FragColor = vec4(col, 1.0);',
  '}',
].join('\n');

const WATER_STEP = 250;
const BLOCK_CELLS = 8;
const BLOCK_SPAN = WATER_STEP * BLOCK_CELLS;
const BV = BLOCK_CELLS + 1;
export const BLOCK_VERTS = BV * BV;
export const BLOCK_IDX = BLOCK_CELLS * BLOCK_CELLS * 6;

export interface WaterBlock {
  verts: Float32Array;
  idx: Uint16Array;
}

// Pure (no WebGL): world-anchored cache of 8x8-cell (2000 m) water lattice
// blocks on the shared ChunkStore residency (square wanted region, evicted
// every frame around the plane). Vertex positions and depths are world-fixed
// (cleared on terrain reseed via gen); the weather shadow lives in the vertex
// alpha channel and is patched round-robin since clouds move. Blocks own no
// GL buffers, so eviction is plain GC.
export class WaterCache {
  private store = new ChunkStore<WaterBlock>(BLOCK_SPAN);
  private gen = 0;
  private sweep = 0;

  public checkGen(gen: number): void {
    if (gen !== this.gen) {
      this.store.clear();
      this.gen = gen;
      this.sweep = 0;
    }
  }

  public clear(): void {
    this.store.clear();
    this.sweep = 0;
  }

  public size(): number {
    return this.store.size;
  }

  // Bounds residency: blocks fully outside the (half + half-block) square
  // around the camera can no longer be drawn this frame.
  public evict(camX: number, camZ: number, half: number): void {
    this.store.evictRect(camX, camZ, half);
  }

  public ensure(
    bx: number,
    bz: number,
    height: (x: number, z: number) => number,
    world: World,
  ): WaterBlock {
    let b = this.store.get(bx, bz);
    if (!b) {
      b = WaterCache.bake(bx, bz, height, world);
      this.store.set(bx, bz, b);
    }
    return b;
  }

  private static bake(
    bx: number,
    bz: number,
    height: (x: number, z: number) => number,
    world: World,
  ): WaterBlock {
    const verts = new Float32Array(BLOCK_VERTS * 7);
    let o = 0;
    for (let a = 0; a < BV; a++) {
      for (let c = 0; c < BV; c++) {
        const x = bx * BLOCK_SPAN + a * WATER_STEP;
        const z = bz * BLOCK_SPAN + c * WATER_STEP;
        verts[o++] = x;
        verts[o++] = 0;
        verts[o++] = z;
        verts[o++] = clamp(-height(x, z) / 40, 0, 1);
        verts[o++] = 0;
        verts[o++] = 0;
        verts[o++] = shadowFactor(world, x, z);
      }
    }
    const idx = new Uint16Array(BLOCK_IDX);
    let k = 0;
    for (let a = 0; a < BLOCK_CELLS; a++) {
      for (let c = 0; c < BLOCK_CELLS; c++) {
        const v00 = a * BV + c,
          v10 = (a + 1) * BV + c;
        const v11 = (a + 1) * BV + c + 1,
          v01 = a * BV + c + 1;
        idx[k++] = v00;
        idx[k++] = v10;
        idx[k++] = v11;
        idx[k++] = v00;
        idx[k++] = v11;
        idx[k++] = v01;
      }
    }
    return { verts, idx };
  }

  public refreshShadow(world: World): void {
    const size = this.store.size;
    if (!size) return;
    this.sweep = (this.sweep + 1) % size;
    let i = 0;
    for (const e of this.store.entries()) {
      if (i++ !== this.sweep) continue;
      const b = e.value;
      for (let v = 0; v < BLOCK_VERTS; v++) {
        const vi = v * 7;
        b.verts[vi + 6] = shadowFactor(world, b.verts[vi], b.verts[vi + 2]);
      }
      break;
    }
  }
}

export const LATTICE_DIST = 6000;

export function buildWater(
  world: World,
  plane: Plane,
  height: (x: number, z: number) => number,
  gen: number,
  viewDist: number,
  highQuality: boolean,
  pl: Float32Array,
  cache: WaterCache,
  d: Float32Array,
  o: number,
  idx: Uint16Array,
  k: number,
): [number, number] {
  cache.checkGen(gen);
  if (highQuality) cache.refreshShadow(world);
  const px = plane.x,
    pz = plane.z;
  cache.evict(px, pz, viewDist);
  const ix0 = Math.floor((px - viewDist) / WATER_STEP),
    ix1 = Math.ceil((px + viewDist) / WATER_STEP);
  const iz0 = Math.floor((pz - viewDist) / WATER_STEP),
    iz1 = Math.ceil((pz + viewDist) / WATER_STEP);
  const bx0 = Math.floor(ix0 / BLOCK_CELLS),
    bx1 = Math.floor((ix1 - 1) / BLOCK_CELLS);
  const bz0 = Math.floor(iz0 / BLOCK_CELLS),
    bz1 = Math.floor((iz1 - 1) / BLOCK_CELLS);
  for (let bx = bx0; bx <= bx1; bx++) {
    for (let bz = bz0; bz <= bz1; bz++) {
      const x0 = bx * BLOCK_SPAN,
        z0 = bz * BLOCK_SPAN;
      const x1 = x0 + BLOCK_SPAN,
        z1 = z0 + BLOCK_SPAN;
      if (!aBoxVisible(pl, x0, 0, z0, x1, 0, z1)) continue;
      const flat =
        !highQuality ||
        x1 <= px - LATTICE_DIST ||
        x0 >= px + LATTICE_DIST ||
        z1 <= pz - LATTICE_DIST ||
        z0 >= pz + LATTICE_DIST;
      if (flat) {
        const vbase = o / 7;
        if (vbase + 4 > 65536) throw new Error('water exceeds 16-bit index range');
        if (o + 28 > d.length) throw new Error('vertex buffer overflow');
        d[o] = x0;
        d[o + 1] = 0;
        d[o + 2] = z0;
        d[o + 3] = 1;
        d[o + 4] = 0;
        d[o + 5] = 0;
        d[o + 6] = 1;
        d[o + 7] = x1;
        d[o + 8] = 0;
        d[o + 9] = z0;
        d[o + 10] = 1;
        d[o + 11] = 0;
        d[o + 12] = 0;
        d[o + 13] = 1;
        d[o + 14] = x1;
        d[o + 15] = 0;
        d[o + 16] = z1;
        d[o + 17] = 1;
        d[o + 18] = 0;
        d[o + 19] = 0;
        d[o + 20] = 1;
        d[o + 21] = x0;
        d[o + 22] = 0;
        d[o + 23] = z1;
        d[o + 24] = 1;
        d[o + 25] = 0;
        d[o + 26] = 0;
        d[o + 27] = 1;
        o += 28;
        if (k + 6 > idx.length) throw new Error('index buffer overflow');
        idx[k++] = vbase;
        idx[k++] = vbase + 1;
        idx[k++] = vbase + 2;
        idx[k++] = vbase;
        idx[k++] = vbase + 2;
        idx[k++] = vbase + 3;
        continue;
      }
      const blk = cache.ensure(bx, bz, height, world);
      const vbase = o / 7;
      if (vbase + BLOCK_VERTS > 65536) throw new Error('water exceeds 16-bit index range');
      if (o + BLOCK_VERTS * 7 > d.length) throw new Error('vertex buffer overflow');
      d.set(blk.verts, o);
      o += BLOCK_VERTS * 7;
      const qi = blk.idx;
      if (boxInside(pl, x0, 0, z0, x1, 0, z1)) {
        if (k + BLOCK_IDX > idx.length) throw new Error('index buffer overflow');
        for (let i = 0; i < BLOCK_IDX; i++) idx[k++] = qi[i] + vbase;
      } else {
        for (let q = 0; q < BLOCK_CELLS * BLOCK_CELLS; q++) {
          const a = (q / BLOCK_CELLS) | 0,
            c = q % BLOCK_CELLS;
          const qx0 = x0 + a * WATER_STEP,
            qz0 = z0 + c * WATER_STEP;
          const qx1 = qx0 + WATER_STEP,
            qz1 = qz0 + WATER_STEP;
          if (!quadVisible(pl, qx0, 0, qz0, qx1, 0, qz0, qx1, 0, qz1, qx0, 0, qz1)) continue;
          if (k + 6 > idx.length) throw new Error('index buffer overflow');
          const s = q * 6;
          for (let i = 0; i < 6; i++) idx[k++] = qi[s + i] + vbase;
        }
      }
    }
  }
  return [o, k];
}

export class Water {
  private gl: WebGLRenderingContext;
  private prog: WebGLProgram;
  private aPos: number;
  private aCol: number;
  private uView: WebGLUniformLocation | null;
  private uProj: WebGLUniformLocation | null;
  private uTime: WebGLUniformLocation | null;
  private uCam: WebGLUniformLocation | null;
  private uFog: WebGLUniformLocation | null;
  private uL: WebGLUniformLocation | null;
  private uSUNT: WebGLUniformLocation | null;
  private uSkyH: WebGLUniformLocation | null;
  private uSkyZ: WebGLUniformLocation | null;
  private uDeep: WebGLUniformLocation | null;
  private uShallow: WebGLUniformLocation | null;
  private uFogR: WebGLUniformLocation | null;
  private buf: WebGLBuffer;
  private bufIdx: WebGLBuffer;
  private data!: Float32Array;
  private idx!: Uint16Array;
  private viewDist = 6000;
  private qualityHigh = true;
  private cache = new WaterCache();

  constructor(gl: WebGLRenderingContext) {
    this.gl = gl;
    this.prog = makeProgram(gl, VS_WATER, FS_WATER);
    this.aPos = gl.getAttribLocation(this.prog, 'aPos');
    this.aCol = gl.getAttribLocation(this.prog, 'aCol');
    this.uView = gl.getUniformLocation(this.prog, 'uView');
    this.uProj = gl.getUniformLocation(this.prog, 'uProj');
    this.uTime = gl.getUniformLocation(this.prog, 'uTime');
    this.uCam = gl.getUniformLocation(this.prog, 'uCam');
    this.uFog = gl.getUniformLocation(this.prog, 'uFog');
    this.uL = gl.getUniformLocation(this.prog, 'uL');
    this.uSUNT = gl.getUniformLocation(this.prog, 'uSUNT');
    this.uSkyH = gl.getUniformLocation(this.prog, 'uSkyH');
    this.uSkyZ = gl.getUniformLocation(this.prog, 'uSkyZ');
    this.uDeep = gl.getUniformLocation(this.prog, 'uDeep');
    this.uShallow = gl.getUniformLocation(this.prog, 'uShallow');
    this.uFogR = gl.getUniformLocation(this.prog, 'uFogR');
    this.buf = gl.createBuffer()!;
    this.bufIdx = gl.createBuffer()!;
    this.allocate();
  }

  private allocate(): void {
    const nb = Math.ceil((2 * this.viewDist) / BLOCK_SPAN) + 2;
    this.data = new Float32Array(nb * nb * BLOCK_VERTS * 7);
    this.idx = new Uint16Array(nb * nb * BLOCK_IDX);
  }

  public setViewScale(mult: number): void {
    this.viewDist = 6000 * mult;
    this.allocate();
  }

  public setQualityHigh(on: boolean): void {
    this.qualityHigh = on;
  }

  public draw(
    ctx: MeshCtx,
    world: World,
    plane: Plane,
    terrain: TerrainField,
    pl: Float32Array,
    view: Matrix4,
    proj: Matrix4,
    cam: Vec3,
    fogStart: number,
    fogSpan: number,
    time: number,
  ): [number, number] {
    let o = 0;
    let k = 0;
    [o, k] = buildWater(
      world,
      plane,
      (x, z) => terrain.height(x, z),
      terrain.gen,
      this.viewDist,
      this.qualityHigh,
      pl,
      this.cache,
      this.data,
      0,
      this.idx,
      0,
    );
    if (!k) return [0, 0];
    const gl = this.gl;
    gl.depthMask(true);
    gl.useProgram(this.prog);
    gl.uniformMatrix4fv(this.uView, false, view);
    gl.uniformMatrix4fv(this.uProj, false, proj);
    gl.uniform1f(this.uTime, time);
    gl.uniform3f(this.uCam, cam[0], cam[1], cam[2]);
    gl.uniform3f(this.uFog, ctx.env.FOG[0], ctx.env.FOG[1], ctx.env.FOG[2]);
    gl.uniform3f(this.uL, ctx.env.L[0], ctx.env.L[1], ctx.env.L[2]);
    gl.uniform3f(this.uSUNT, ctx.env.SUNT[0], ctx.env.SUNT[1], ctx.env.SUNT[2]);
    gl.uniform3f(this.uSkyH, ctx.env.FOG[0], ctx.env.FOG[1], ctx.env.FOG[2]);
    gl.uniform3f(this.uSkyZ, ctx.env.SKY2[0], ctx.env.SKY2[1], ctx.env.SKY2[2]);
    const dc = waterDeep();
    const sc = waterShallow();
    gl.uniform3f(this.uDeep, dc[0] / 255, dc[1] / 255, dc[2] / 255);
    gl.uniform3f(this.uShallow, sc[0] / 255, sc[1] / 255, sc[2] / 255);
    gl.uniform2f(this.uFogR, fogStart, fogSpan);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, o), gl.STREAM_DRAW);
    gl.enableVertexAttribArray(this.aPos);
    gl.vertexAttribPointer(this.aPos, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(this.aCol);
    gl.vertexAttribPointer(this.aCol, 4, gl.FLOAT, false, 28, 12);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.bufIdx);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.idx.subarray(0, k), gl.STREAM_DRAW);
    gl.drawElements(gl.TRIANGLES, k, gl.UNSIGNED_SHORT, 0);
    gl.disableVertexAttribArray(this.aPos);
    gl.disableVertexAttribArray(this.aCol);
    return [o / 7, k / 3];
  }
}
