import { L, type MeshCtx } from './mesh/common.ts';
import {
  buildPlane,
  buildPropBlades,
  buildPropDisc,
  buildShadow,
  type MeshTri,
  makePlaneMesh,
} from './mesh/plane-mesh.ts';
import { buildRings } from './mesh/rings.ts';
import { buildClouds, buildParticles } from './mesh/sprites.ts';
import { buildTerrain, buildTrees } from './mesh/terrain.ts';
import { clamp, dot } from './noise.ts';
import type { Plane } from './plane.ts';
import type { Particle, Vec3 } from './types.ts';
import type { World } from './world.ts';

const VS_MAIN = [
  'attribute vec3 aPos;',
  'attribute vec4 aCol;',
  'uniform mat4 uView;',
  'uniform mat4 uProj;',
  'varying vec4 vCol;',
  'void main() {',
  '  gl_Position = uProj * uView * vec4(aPos, 1.0);',
  '  vCol = aCol;',
  '}',
].join('\n');

const FS_MAIN = [
  'precision mediump float;',
  'varying vec4 vCol;',
  'void main() { gl_FragColor = vCol; }',
].join('\n');

const VS_SPR = [
  'attribute vec3 aPos;',
  'attribute vec2 aUV;',
  'attribute float aA;',
  'uniform mat4 uView;',
  'uniform mat4 uProj;',
  'varying vec2 vUV;',
  'varying float vA;',
  'void main() {',
  '  gl_Position = uProj * uView * vec4(aPos, 1.0);',
  '  vUV = aUV;',
  '  vA = aA;',
  '}',
].join('\n');

const FS_SPR = [
  'precision mediump float;',
  'varying vec2 vUV;',
  'varying float vA;',
  'uniform sampler2D uTex;',
  'void main() {',
  '  vec4 c = texture2D(uTex, vUV);',
  '  gl_FragColor = vec4(c.rgb * vA, c.a * vA);',
  '}',
].join('\n');

export type ViewMode = 'chase' | 'cockpit';

export class Renderer implements MeshCtx {
  cv: HTMLCanvasElement;
  gl: WebGLRenderingContext | null;
  skyCv: HTMLCanvasElement;
  skyCtx: CanvasRenderingContext2D;
  hudCv: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  camPos: Vec3 | null = null;
  parts: Particle[] = [];
  shake = 0;
  sx = 0;
  sy = 0;
  viewMode: ViewMode = 'chase';
  planeMesh: MeshTri[];
  W = 0;
  H = 0;
  CX = 0;
  CY = 0;
  FOCAL = 0;
  vignette!: CanvasGradient;
  F: Vec3 = [0, 0, 1];
  R: Vec3 = [1, 0, 0];
  U: Vec3 = [0, 1, 0];
  progMain!: WebGLProgram;
  progSpr!: WebGLProgram;
  aMainPos!: number;
  aMainCol!: number;
  uMainView!: WebGLUniformLocation | null;
  uMainProj!: WebGLUniformLocation | null;
  aSprPos!: number;
  aSprUV!: number;
  aSprA!: number;
  uSprView!: WebGLUniformLocation | null;
  uSprProj!: WebGLUniformLocation | null;
  uSprTex!: WebGLUniformLocation | null;
  bufOpaque!: WebGLBuffer;
  bufBlend!: WebGLBuffer;
  bufSpr!: WebGLBuffer;
  opaqueData!: Float32Array;
  blendData!: Float32Array;
  sprData!: Float32Array;
  texPuff!: WebGLTexture;
  texFire!: WebGLTexture;

  constructor(canvas: HTMLCanvasElement) {
    this.cv = canvas;
    this.gl = canvas.getContext('webgl', { alpha: true, antialias: true, depth: true });
    this.skyCv = document.getElementById('sky') as HTMLCanvasElement;
    this.skyCtx = this.skyCv.getContext('2d')!;
    this.hudCv = document.getElementById('hud') as HTMLCanvasElement;
    this.ctx = this.hudCv.getContext('2d')!;
    this.planeMesh = makePlaneMesh();
    if (this.gl) this.initGL();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  makeShader(type: number, src: string): WebGLShader {
    const gl = this.gl!;
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
      throw new Error(`shader: ${gl.getShaderInfoLog(s)}`);
    return s;
  }

  makeProgram(vs: string, fs: string): WebGLProgram {
    const gl = this.gl!;
    const p = gl.createProgram()!;
    gl.attachShader(p, this.makeShader(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, this.makeShader(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS))
      throw new Error(`link: ${gl.getProgramInfoLog(p)}`);
    return p;
  }

  makeTexture(canvas: HTMLCanvasElement): WebGLTexture {
    const gl = this.gl!;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  initGL() {
    const gl = this.gl!;
    this.progMain = this.makeProgram(VS_MAIN, FS_MAIN);
    this.aMainPos = gl.getAttribLocation(this.progMain, 'aPos');
    this.aMainCol = gl.getAttribLocation(this.progMain, 'aCol');
    this.uMainView = gl.getUniformLocation(this.progMain, 'uView');
    this.uMainProj = gl.getUniformLocation(this.progMain, 'uProj');

    this.progSpr = this.makeProgram(VS_SPR, FS_SPR);
    this.aSprPos = gl.getAttribLocation(this.progSpr, 'aPos');
    this.aSprUV = gl.getAttribLocation(this.progSpr, 'aUV');
    this.aSprA = gl.getAttribLocation(this.progSpr, 'aA');
    this.uSprView = gl.getUniformLocation(this.progSpr, 'uView');
    this.uSprProj = gl.getUniformLocation(this.progSpr, 'uProj');
    this.uSprTex = gl.getUniformLocation(this.progSpr, 'uTex');

    this.bufOpaque = gl.createBuffer()!;
    this.bufBlend = gl.createBuffer()!;
    this.bufSpr = gl.createBuffer()!;

    this.opaqueData = new Float32Array(36000 * 7);
    this.blendData = new Float32Array(4000 * 7);
    this.sprData = new Float32Array(6000 * 6);

    this.texPuff = this.makeTexture(this.makePuffSprites()[0]);
    this.texFire = this.makeTexture(this.makeFireSprite());
  }

  resize() {
    this.W = window.innerWidth;
    this.H = window.innerHeight;
    this.cv.width = this.W;
    this.cv.height = this.H;
    this.skyCv.width = this.W;
    this.skyCv.height = this.H;
    this.hudCv.width = this.W;
    this.hudCv.height = this.H;
    this.CX = this.W / 2;
    this.CY = this.H / 2;
    const g = this.ctx.createRadialGradient(
      this.CX,
      this.CY,
      this.H * 0.35,
      this.CX,
      this.CY,
      this.H * 0.95,
    );
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.28)');
    this.vignette = g;
  }

  makePuffSprites(): HTMLCanvasElement[] {
    const sprites: HTMLCanvasElement[] = [];
    for (let i = 0; i < 3; i++) {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const x = c.getContext('2d')!;
      const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
      const a = 0.92 - i * 0.08;
      g.addColorStop(0, `rgba(255,255,255,${a})`);
      g.addColorStop(0.55, `rgba(250,252,255,${a * 0.6})`);
      g.addColorStop(1, 'rgba(245,250,255,0)');
      x.fillStyle = g;
      x.fillRect(0, 0, 128, 128);
      sprites.push(c);
    }
    return sprites;
  }

  makeFireSprite(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d')!;
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,235,160,0.95)');
    g.addColorStop(0.35, 'rgba(255,140,50,0.7)');
    g.addColorStop(0.7, 'rgba(170,55,20,0.32)');
    g.addColorStop(1, 'rgba(110,30,10,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    return c;
  }

  emit(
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
    this.parts.push({ x, y, z, vx, vy, vz, life, max: life, r, kind });
  }

  explode(x: number, y: number, z: number) {
    for (let i = 0; i < 34; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 20 + Math.random() * 70;
      const kind = i < 14 ? 1 : 0;
      this.emit(
        x,
        y,
        z,
        Math.cos(a) * sp,
        Math.abs(Math.sin(a * 1.7)) * sp * 0.6 + (kind ? 12 : -4),
        Math.sin(a) * sp,
        0.5 + Math.random() * 1.1,
        5 + Math.random() * 10,
        kind,
      );
    }
    this.shake = 1;
  }

  vapor(x: number, y: number, z: number) {
    this.emit(
      x,
      y,
      z,
      (Math.random() * 2 - 1) * 3,
      (Math.random() * 2 - 1) * 3,
      (Math.random() * 2 - 1) * 3,
      0.9,
      2.4,
      0,
    );
  }

  updateParticles(dt: number) {
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.parts.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const d = Math.max(0, 1 - 1.1 * dt);
      p.vx *= d;
      p.vy *= d;
      p.vz *= d;
      if (p.kind === 0) p.vy += 3 * dt;
    }
    if (this.parts.length > 400) this.parts.splice(0, this.parts.length - 400);
  }

  project(p: Vec3): [number, number, number] | null {
    const cam = this.camPos;
    if (!cam) return null;
    const dx = p[0] - cam[0],
      dy = p[1] - cam[1],
      dz = p[2] - cam[2];
    const zc = dx * this.F[0] + dy * this.F[1] + dz * this.F[2];
    if (zc < 1) return null;
    const xc = dx * this.R[0] + dy * this.R[1] + dz * this.R[2];
    const yc = dx * this.U[0] + dy * this.U[1] + dz * this.U[2];
    const s = this.FOCAL / zc;
    return [this.CX + this.sx + xc * s, this.CY + this.sy - yc * s, zc];
  }

  fogT(d: number): number {
    return clamp((d - 700) / 1400, 0, 0.92);
  }

  fogCol(rgb: Vec3, d: number): Vec3 {
    const t = this.fogT(d);
    return [rgb[0] + (200 - rgb[0]) * t, rgb[1] + (222 - rgb[1]) * t, rgb[2] + (238 - rgb[2]) * t];
  }

  buildView(): Float32Array {
    const c = this.camPos!;
    const R = this.R,
      U = this.U,
      F = this.F;
    return new Float32Array([
      R[0],
      U[0],
      -F[0],
      0,
      R[1],
      U[1],
      -F[1],
      0,
      R[2],
      U[2],
      -F[2],
      0,
      -dot(R, c),
      -dot(U, c),
      dot(F, c),
      1,
    ]);
  }

  buildProj(): Float32Array {
    const f = (2 * this.FOCAL) / this.H,
      a = this.W / this.H,
      zn = 1,
      zf = 6000;
    return new Float32Array([
      f / a,
      0,
      0,
      0,
      0,
      f,
      0,
      0,
      0,
      0,
      (zf + zn) / (zn - zf),
      -1,
      0,
      0,
      (2 * zf * zn) / (zn - zf),
      0,
    ]);
  }

  pushV(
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
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = z;
    d[o + 3] = r;
    d[o + 4] = g;
    d[o + 5] = b;
    d[o + 6] = a;
    return o + 7;
  }

  pushS(
    d: Float32Array,
    o: number,
    x: number,
    y: number,
    z: number,
    u: number,
    v: number,
    a: number,
  ): number {
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = z;
    d[o + 3] = u;
    d[o + 4] = v;
    d[o + 5] = a;
    return o + 6;
  }

  render(plane: Plane, world: World, time: number, dt: number) {
    if (!this.gl) return;
    const cockpit = this.viewMode === 'cockpit';
    this.F = plane.F;
    this.R = plane.R;
    this.U = plane.U;
    this.FOCAL = this.H * (cockpit ? 1.35 : 1.12 - (plane.v / 120) * 0.1);

    let target: Vec3;
    if (cockpit) {
      target = [
        plane.x + this.F[0] * 1.5 + this.U[0] * 0.9,
        plane.y + this.F[1] * 1.5 + this.U[1] * 0.9,
        plane.z + this.F[2] * 1.5 + this.U[2] * 0.9,
      ];
    } else {
      target = [
        plane.x - this.F[0] * 26 + this.U[0] * 7,
        plane.y - this.F[1] * 26 + this.U[1] * 7,
        plane.z - this.F[2] * 26 + this.U[2] * 7,
      ];
    }
    if (!this.camPos) this.camPos = target;
    else {
      const rate = cockpit ? 30 : 10;
      const cp = this.camPos;
      for (let i = 0; i < 3; i++) cp[i] += (target[i] - cp[i]) * Math.min(1, rate * dt);
    }
    const cam = this.camPos;

    this.sx = 0;
    this.sy = 0;
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 1.6);
      this.sx = (Math.random() * 2 - 1) * 16 * this.shake;
      this.sy = (Math.random() * 2 - 1) * 16 * this.shake;
    }

    this.drawSky(time);
    this.ctx.clearRect(0, 0, this.W, this.H);

    const gl = this.gl;
    const view = this.buildView(),
      proj = this.buildProj();
    gl.viewport(0, 0, this.W, this.H);
    gl.clearColor(0, 0, 0, 0);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    let o = 0;
    const od = this.opaqueData;
    o = buildTerrain(this, plane, cam, time, od, o);
    o = buildTrees(this, plane, cam, od, o);
    o = buildRings(this, world, cam, time, od, o, false);
    if (!cockpit) {
      o = buildPlane(this, plane, this.planeMesh, od, o);
      o = buildPropBlades(this, plane, od, o);
    } else {
      o = buildPropBlades(this, plane, od, o);
    }
    this.drawMain(view, proj, this.bufOpaque, od, o / 7);

    let b = 0;
    const bd = this.blendData;
    if (!cockpit) b = buildShadow(this, plane, bd, b);
    b = buildRings(this, world, cam, time, bd, b, true);
    b = buildPropDisc(this, plane, bd, b);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    this.drawMain(view, proj, this.bufBlend, bd, b / 7);

    this.updateParticles(dt);
    let s = 0;
    const sd = this.sprData;
    s = buildClouds(this, world, cam, sd, s);
    const sprPuffEnd = buildParticles(this, this.parts, cam, sd, s, 0);
    const sprFireEnd = buildParticles(this, this.parts, cam, sd, sprPuffEnd, 1);
    if (sprFireEnd > 0) {
      gl.useProgram(this.progSpr);
      gl.uniformMatrix4fv(this.uSprView, false, view);
      gl.uniformMatrix4fv(this.uSprProj, false, proj);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufSpr);
      gl.bufferData(gl.ARRAY_BUFFER, sd.subarray(0, sprFireEnd), gl.STREAM_DRAW);
      gl.enableVertexAttribArray(this.aSprPos);
      gl.vertexAttribPointer(this.aSprPos, 3, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(this.aSprUV);
      gl.vertexAttribPointer(this.aSprUV, 2, gl.FLOAT, false, 24, 12);
      gl.enableVertexAttribArray(this.aSprA);
      gl.vertexAttribPointer(this.aSprA, 1, gl.FLOAT, false, 24, 20);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(this.uSprTex, 0);
      gl.bindTexture(gl.TEXTURE_2D, this.texPuff);
      gl.drawArrays(gl.TRIANGLES, 0, sprPuffEnd / 6);
      if (sprFireEnd > sprPuffEnd) {
        gl.bindTexture(gl.TEXTURE_2D, this.texFire);
        gl.drawArrays(gl.TRIANGLES, sprPuffEnd / 6, (sprFireEnd - sprPuffEnd) / 6);
      }
    }

    this.ctx.fillStyle = this.vignette;
    this.ctx.fillRect(0, 0, this.W, this.H);
  }

  drawMain(
    view: Float32Array,
    proj: Float32Array,
    buf: WebGLBuffer,
    data: Float32Array,
    count: number,
  ) {
    if (!count) return;
    const gl = this.gl!;
    gl.useProgram(this.progMain);
    gl.uniformMatrix4fv(this.uMainView, false, view);
    gl.uniformMatrix4fv(this.uMainProj, false, proj);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * 7), gl.STREAM_DRAW);
    gl.enableVertexAttribArray(this.aMainPos);
    gl.vertexAttribPointer(this.aMainPos, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(this.aMainCol);
    gl.vertexAttribPointer(this.aMainCol, 4, gl.FLOAT, false, 28, 12);
    gl.drawArrays(gl.TRIANGLES, 0, count);
  }

  drawSky(_time: number) {
    const x = this.skyCtx;
    const g = x.createLinearGradient(0, 0, 0, this.H);
    g.addColorStop(0, '#3f74ad');
    g.addColorStop(0.5, '#9cc0dc');
    g.addColorStop(0.78, '#cfe0ec');
    g.addColorStop(1, '#dfe9ef');
    x.fillStyle = g;
    x.fillRect(0, 0, this.W, this.H);

    const cam = this.camPos!;
    const sun = this.project([cam[0] + L[0] * 9000, cam[1] + L[1] * 9000, cam[2] + L[2] * 9000]);
    if (sun) {
      const sg = x.createRadialGradient(sun[0], sun[1], 0, sun[0], sun[1], this.H * 0.45);
      sg.addColorStop(0, 'rgba(255,248,225,0.9)');
      sg.addColorStop(0.08, 'rgba(255,240,200,0.45)');
      sg.addColorStop(0.4, 'rgba(255,235,190,0.12)');
      sg.addColorStop(1, 'rgba(255,235,190,0)');
      x.fillStyle = sg;
      x.fillRect(0, 0, this.W, this.H);
    }
  }
}
