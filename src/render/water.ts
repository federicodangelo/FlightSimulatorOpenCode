import { clamp } from '../core/noise.ts';
import type { Plane } from '../core/plane.ts';
import { waterDeep, waterShallow } from '../core/terrain.ts';
import type { Vec3 } from '../core/types.ts';
import type { World } from '../core/world.ts';
import { type MeshCtx, makeProgram, quadVisible, shadowFactor } from './mesh/common.ts';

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
  'precision highp float;',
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

export function buildWater(
  ctx: MeshCtx,
  world: World,
  plane: Plane,
  height: (x: number, z: number) => number,
  viewDist: number,
  pl: Float32Array,
  d: Float32Array,
  o: number,
  idx: Uint16Array,
  k: number,
): [number, number] {
  const step = 250;
  const ix0 = Math.floor((plane.x - viewDist) / step),
    ix1 = Math.ceil((plane.x + viewDist) / step);
  const iz0 = Math.floor((plane.z - viewDist) / step),
    iz1 = Math.ceil((plane.z + viewDist) / step);
  const nx = ix1 - ix0 + 1,
    nz = iz1 - iz0 + 1;
  const vbase = o / 7;
  if (vbase + nx * nz > 65536) throw new Error('water exceeds 16-bit index range');
  for (let ix = ix0; ix <= ix1; ix++) {
    for (let iz = iz0; iz <= iz1; iz++) {
      const x = ix * step,
        z = iz * step;
      const h = height(x, z);
      const depth = clamp(-h / 40, 0, 1);
      const sh = shadowFactor(world, x, z);
      o = ctx.pushV(d, o, x, 0, z, depth, 0, 0, sh);
    }
  }
  for (let a = 0; a < nx - 1; a++) {
    for (let b = 0; b < nz - 1; b++) {
      const x0 = (ix0 + a) * step,
        x1 = x0 + step,
        z0 = (iz0 + b) * step,
        z1 = z0 + step;
      if (!quadVisible(pl, x0, 0, z0, x1, 0, z0, x1, 0, z1, x0, 0, z1)) continue;
      if (k + 6 > idx.length) throw new Error('index buffer overflow');
      const v00 = vbase + a * nz + b,
        v10 = vbase + (a + 1) * nz + b;
      const v11 = vbase + (a + 1) * nz + b + 1,
        v01 = vbase + a * nz + b + 1;
      idx[k++] = v00;
      idx[k++] = v10;
      idx[k++] = v11;
      idx[k++] = v00;
      idx[k++] = v11;
      idx[k++] = v01;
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
    const n = Math.floor((2 * this.viewDist) / 250) + 3;
    this.data = new Float32Array(n * n * 7);
    this.idx = new Uint16Array((n - 1) * (n - 1) * 6);
  }

  public setViewScale(mult: number): void {
    this.viewDist = 6000 * mult;
    this.allocate();
  }

  public draw(
    ctx: MeshCtx,
    world: World,
    plane: Plane,
    height: (x: number, z: number) => number,
    pl: Float32Array,
    view: Float32Array,
    proj: Float32Array,
    cam: Vec3,
    fogStart: number,
    fogSpan: number,
    time: number,
  ): [number, number] {
    let o = 0;
    let k = 0;
    [o, k] = buildWater(ctx, world, plane, height, this.viewDist, pl, this.data, 0, this.idx, 0);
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
