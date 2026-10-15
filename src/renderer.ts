import { clamp, cross, dot, hash, norm, terrainHeight } from './noise.ts';
import type { Plane } from './plane.ts';
import { terrainColor, waterColor } from './terrain.ts';
import type { Particle, Vec3 } from './types.ts';
import type { World } from './world.ts';

const TS = 70,
  VIEW = 2000;
const L: Vec3 = norm([0.4, 0.75, 0.3]);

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

interface MeshTri {
  v: Vec3[];
  n: Vec3;
  c: number[];
  glass: boolean;
}

export type ViewMode = 'chase' | 'cockpit';

export class Renderer {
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
    this.planeMesh = this.makePlaneMesh();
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

  fogCol(rgb: number[], d: number): number[] {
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
    o = this.buildTerrain(plane, time, od, o);
    o = this.buildTrees(plane, od, o);
    o = this.buildRings(world, time, od, o, false);
    if (!cockpit) {
      o = this.buildPlane(plane, od, o);
      o = this.buildPropBlades(plane, od, o);
    } else {
      o = this.buildPropBlades(plane, od, o);
    }
    this.drawMain(view, proj, this.bufOpaque, od, o / 7);

    let b = 0;
    const bd = this.blendData;
    if (!cockpit) b = this.buildShadow(plane, bd, b);
    b = this.buildRings(world, time, bd, b, true);
    b = this.buildPropDisc(plane, bd, b);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    this.drawMain(view, proj, this.bufBlend, bd, b / 7);

    this.updateParticles(dt);
    let s = 0;
    const sd = this.sprData;
    s = this.buildClouds(world, sd, s);
    const sprPuffEnd = this.buildParticles(sd, s, 0);
    const sprFireEnd = this.buildParticles(sd, sprPuffEnd, 1);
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

  buildTerrain(plane: Plane, time: number, d: Float32Array, o: number): number {
    const ix0 = Math.floor((plane.x - VIEW) / TS),
      ix1 = Math.ceil((plane.x + VIEW) / TS);
    const iz0 = Math.floor((plane.z - VIEW) / TS),
      iz1 = Math.ceil((plane.z + VIEW) / TS);
    const nx = ix1 - ix0 + 2,
      nz = iz1 - iz0 + 2;
    const hgt = new Float32Array(nx * nz);
    for (let a = 0; a < nx; a++)
      for (let b = 0; b < nz; b++) hgt[a * nz + b] = terrainHeight((ix0 + a) * TS, (iz0 + b) * TS);

    const cam = this.camPos!;
    for (let a = 0; a < nx - 1; a++) {
      for (let b = 0; b < nz - 1; b++) {
        const x0 = (ix0 + a) * TS,
          x1 = x0 + TS,
          z0 = (iz0 + b) * TS,
          z1 = z0 + TS;
        let h00 = hgt[a * nz + b],
          h10 = hgt[(a + 1) * nz + b];
        let h11 = hgt[(a + 1) * nz + b + 1],
          h01 = hgt[a * nz + b + 1];
        const ha = (h00 + h10 + h11 + h01) / 4;
        const water = ha < 0;
        let n: Vec3;
        if (water) {
          h00 = h10 = h11 = h01 = 0;
          n = [0, 1, 0];
        } else {
          if (h00 < 0) h00 = 0;
          if (h10 < 0) h10 = 0;
          if (h11 < 0) h11 = 0;
          if (h01 < 0) h01 = 0;
          n = norm(cross([TS, h10 - h00, 0], [0, h01 - h00, TS]));
          if (n[1] < 0) n = [-n[0], -n[1], -n[2]];
        }
        const shade = 0.42 + 0.58 * Math.max(0, dot(n, L));
        let cols: number[][];
        if (water) {
          cols = [
            waterColor(x0, z0, time),
            waterColor(x1, z0, time),
            waterColor(x1, z1, time),
            waterColor(x0, z1, time),
          ];
        } else {
          cols = [
            terrainColor(h00, shade, x0, z0),
            terrainColor(h10, shade, x1, z0),
            terrainColor(h11, shade, x1, z1),
            terrainColor(h01, shade, x0, z1),
          ];
        }
        const P = [
          [x0, h00, z0],
          [x1, h10, z0],
          [x1, h11, z1],
          [x0, h01, z1],
        ];
        const C: number[][] = [];
        for (let i = 0; i < 4; i++) {
          const dist = Math.hypot(P[i][0] - cam[0], P[i][1] - cam[1], P[i][2] - cam[2]);
          const fc = this.fogCol(cols[i], dist);
          C.push([fc[0] / 255, fc[1] / 255, fc[2] / 255]);
        }
        o = this.pushV(d, o, P[0][0], P[0][1], P[0][2], C[0][0], C[0][1], C[0][2], 1);
        o = this.pushV(d, o, P[1][0], P[1][1], P[1][2], C[1][0], C[1][1], C[1][2], 1);
        o = this.pushV(d, o, P[2][0], P[2][1], P[2][2], C[2][0], C[2][1], C[2][2], 1);
        o = this.pushV(d, o, P[0][0], P[0][1], P[0][2], C[0][0], C[0][1], C[0][2], 1);
        o = this.pushV(d, o, P[2][0], P[2][1], P[2][2], C[2][0], C[2][1], C[2][2], 1);
        o = this.pushV(d, o, P[3][0], P[3][1], P[3][2], C[3][0], C[3][1], C[3][2], 1);
      }
    }
    return o;
  }

  buildTrees(plane: Plane, d: Float32Array, o: number): number {
    const ix0 = Math.floor((plane.x - VIEW) / TS),
      ix1 = Math.ceil((plane.x + VIEW) / TS);
    const iz0 = Math.floor((plane.z - VIEW) / TS),
      iz1 = Math.ceil((plane.z + VIEW) / TS);
    const cam = this.camPos!;
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        if (hash(ix * 3 + 11, iz * 7 + 5) > 0.14) continue;
        const x = (ix + hash(ix + 17, iz + 3)) * TS;
        const z = (iz + hash(ix + 29, iz + 23)) * TS;
        const th = terrainHeight(x, z);
        if (th < 10 || th > 430) continue;
        const dist = Math.hypot(x - cam[0], z - cam[2]);
        if (dist > VIEW) continue;
        const h = 16 + hash(ix + 41, iz + 13) * 18;
        const hw = h * 0.28;
        const g = 0.55 + hash(ix + 61, iz + 37) * 0.35;
        const fc = this.fogCol([40 * g, 96 * g, 46 * g], dist);
        const r = fc[0] / 255,
          gg = fc[1] / 255,
          bb = fc[2] / 255;
        const rx = this.R[0] * hw,
          ry = this.R[1] * hw,
          rz = this.R[2] * hw;
        o = this.pushV(d, o, x, th + h, z, r, gg, bb, 1);
        o = this.pushV(d, o, x + rx, th + ry, z + rz, r, gg, bb, 1);
        o = this.pushV(d, o, x - rx, th - ry, z - rz, r, gg, bb, 1);
      }
    }
    return o;
  }

  buildRings(world: World, time: number, d: Float32Array, o: number, glow: boolean): number {
    const cam = this.camPos!;
    for (const r of world.rings) {
      const dist = Math.hypot(r.x - cam[0], r.y - cam[1], r.z - cam[2]);
      if (dist > 2800) continue;
      const rr = r.r * (1 + 0.03 * Math.sin(time * 3));
      const u: Vec3 = [r.nz, 0, -r.nx],
        v: Vec3 = [0, 1, 0];
      const ax = norm(cross(u, v));
      const flash = r.flash > 0;
      let col: number[];
      if (glow) col = flash ? [0.35, 1, 0.55, 0.2] : [1, 0.75, 0.24, 0.2];
      else col = flash ? [0.47, 1, 0.63, 1] : [1, 0.83, 0.35, 1];
      if (glow) {
        const S = 28,
          ri = rr * 0.7,
          ro = rr * 1.5;
        for (let i = 0; i < S; i++) {
          const a0 = (i / S) * Math.PI * 2,
            a1 = ((i + 1) / S) * Math.PI * 2;
          const c0 = Math.cos(a0),
            s0 = Math.sin(a0),
            c1 = Math.cos(a1),
            s1 = Math.sin(a1);
          const p0 = [r.x + (u[0] * ri + 0) * c0, r.y + ri * s0, r.z + u[2] * ri * c0];
          const p1 = [r.x + u[0] * ri * c1, r.y + ri * s1, r.z + u[2] * ri * c1];
          const q0 = [r.x + u[0] * ro * c0, r.y + ro * s0, r.z + u[2] * ro * c0];
          const q1 = [r.x + u[0] * ro * c1, r.y + ro * s1, r.z + u[2] * ro * c1];
          o = this.pushV(d, o, p0[0], p0[1], p0[2], col[0], col[1], col[2], col[3]);
          o = this.pushV(d, o, q0[0], q0[1], q0[2], col[0], col[1], col[2], col[3]);
          o = this.pushV(d, o, q1[0], q1[1], q1[2], col[0], col[1], col[2], col[3]);
          o = this.pushV(d, o, p0[0], p0[1], p0[2], col[0], col[1], col[2], col[3]);
          o = this.pushV(d, o, q1[0], q1[1], q1[2], col[0], col[1], col[2], col[3]);
          o = this.pushV(d, o, p1[0], p1[1], p1[2], col[0], col[1], col[2], col[3]);
        }
      } else {
        const S = 28,
          T = 6,
          w = r.r * 0.05;
        for (let i = 0; i < S; i++) {
          const a0 = (i / S) * Math.PI * 2,
            a1 = ((i + 1) / S) * Math.PI * 2;
          const n0: Vec3 = [u[0] * Math.cos(a0), Math.sin(a0), u[2] * Math.cos(a0)];
          const n1: Vec3 = [u[0] * Math.cos(a1), Math.sin(a1), u[2] * Math.cos(a1)];
          const c0 = [r.x + n0[0] * rr, r.y + n0[1] * rr, r.z + n0[2] * rr];
          const c1 = [r.x + n1[0] * rr, r.y + n1[1] * rr, r.z + n1[2] * rr];
          for (let t = 0; t < T; t++) {
            const b0 = (t / T) * Math.PI * 2,
              b1 = ((t + 1) / T) * Math.PI * 2;
            const dir = (n: Vec3, b: number): Vec3 => [
              n[0] * Math.cos(b) + ax[0] * Math.sin(b),
              n[1] * Math.cos(b) + ax[1] * Math.sin(b),
              n[2] * Math.cos(b) + ax[2] * Math.sin(b),
            ];
            const d00 = dir(n0, b0),
              d01 = dir(n0, b1),
              d10 = dir(n1, b0),
              d11 = dir(n1, b1);
            const v00 = [c0[0] + d00[0] * w, c0[1] + d00[1] * w, c0[2] + d00[2] * w];
            const v01 = [c0[0] + d01[0] * w, c0[1] + d01[1] * w, c0[2] + d01[2] * w];
            const v10 = [c1[0] + d10[0] * w, c1[1] + d10[1] * w, c1[2] + d10[2] * w];
            const v11 = [c1[0] + d11[0] * w, c1[1] + d11[1] * w, c1[2] + d11[2] * w];
            o = this.pushV(d, o, v00[0], v00[1], v00[2], col[0], col[1], col[2], col[3]);
            o = this.pushV(d, o, v10[0], v10[1], v10[2], col[0], col[1], col[2], col[3]);
            o = this.pushV(d, o, v11[0], v11[1], v11[2], col[0], col[1], col[2], col[3]);
            o = this.pushV(d, o, v00[0], v00[1], v00[2], col[0], col[1], col[2], col[3]);
            o = this.pushV(d, o, v11[0], v11[1], v11[2], col[0], col[1], col[2], col[3]);
            o = this.pushV(d, o, v01[0], v01[1], v01[2], col[0], col[1], col[2], col[3]);
          }
        }
      }
    }
    return o;
  }

  makePlaneMesh(): MeshTri[] {
    const tris: MeshTri[] = [];
    const push = (v: Vec3[], c: number[], glass?: boolean) => {
      for (let i = 1; i < v.length - 1; i++) {
        const a = v[0],
          b = v[i],
          cc = v[i + 1];
        const e1: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const e2: Vec3 = [cc[0] - a[0], cc[1] - a[1], cc[2] - a[2]];
        tris.push({ v: [a, b, cc], n: norm(cross(e1, e2)), c: c, glass: !!glass });
      }
    };

    const ring = (z: number, cy: number, r: number): Vec3[] => [
      [0, cy + r, z],
      [r * 0.866, cy + r * 0.5, z],
      [r * 0.866, cy - r * 0.5, z],
      [0, cy - r, z],
      [-r * 0.866, cy - r * 0.5, z],
      [-r * 0.866, cy + r * 0.5, z],
    ];
    const B = ring(2.6, 0.35, 0.75);
    const C = ring(-0.8, 0.3, 0.8);
    const D = ring(-4.6, 0.25, 0.55);
    const Np: Vec3 = [0, 0.35, 5.4];

    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6;
      push([Np, B[i], B[j]], [84, 86, 92]);
    }

    const bodyCols = [
      [240, 242, 246],
      [216, 52, 52],
      [168, 38, 38],
      [168, 38, 38],
      [216, 52, 52],
      [240, 242, 246],
    ];
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6;
      push([B[i], B[j], C[j], C[i]], bodyCols[i]);
      push([C[i], C[j], D[j], D[i]], bodyCols[i]);
    }

    const dc: Vec3 = [0, 0.25, -4.6];
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6;
      push([dc, D[i], D[j]], [72, 76, 82]);
    }

    const wing = (s: number) => {
      const top: Vec3[] = [
        [s * 0.8, 0.35, 1.9],
        [s * 7.4, 0.75, 0.9],
        [s * 7.4, 0.75, -0.15],
        [s * 0.8, 0.35, -0.7],
      ];
      const bot = top.map((p) => [p[0], p[1] - 0.14, p[2]] as Vec3);
      push(top, [216, 52, 52]);
      push([bot[0], bot[3], bot[2], bot[1]], [238, 238, 242]);
      push([top[1], top[2], bot[2], bot[1]], [238, 238, 242]);
    };
    wing(1);
    wing(-1);

    const stab = (s: number) => {
      const top: Vec3[] = [
        [s * 0.4, 0.5, -3.5],
        [s * 2.7, 0.62, -4.0],
        [s * 2.7, 0.62, -4.8],
        [s * 0.4, 0.5, -4.5],
      ];
      const bot = top.map((p) => [p[0], p[1] - 0.08, p[2]] as Vec3);
      push(top, [240, 240, 244]);
      push([bot[0], bot[3], bot[2], bot[1]], [205, 205, 210]);
      push([top[1], top[2], bot[2], bot[1]], [240, 240, 244]);
    };
    stab(1);
    stab(-1);

    push(
      [
        [0, 0.8, -3.3],
        [0, 3.3, -4.1],
        [0, 3.1, -4.8],
        [0, 0.8, -4.9],
      ],
      [216, 52, 52],
    );

    const A: Vec3 = [-0.4, 1.15, 2.3],
      Bq: Vec3 = [0.4, 1.15, 2.3],
      Cq: Vec3 = [0.34, 1.42, 0.8],
      Dq: Vec3 = [-0.34, 1.42, 0.8];
    const E: Vec3 = [-0.4, 1.0, 2.7],
      Fq: Vec3 = [0.4, 1.0, 2.7],
      G: Vec3 = [-0.34, 1.0, 0.8],
      H: Vec3 = [0.34, 1.0, 0.8];
    push([A, Bq, Cq, Dq], [72, 118, 175], true);
    push([A, Bq, Fq, E], [88, 135, 192], true);
    push([A, Dq, G, E], [60, 102, 158], true);
    push([Bq, Cq, H, Fq], [60, 102, 158], true);

    return tris;
  }

  buildPlane(plane: Plane, d: Float32Array, o: number): number {
    for (const f of this.planeMesh) {
      const wv = f.v.map((p) => [
        plane.x + plane.R[0] * p[0] + plane.U[0] * p[1] + plane.F[0] * p[2],
        plane.y + plane.R[1] * p[0] + plane.U[1] * p[1] + plane.F[1] * p[2],
        plane.z + plane.R[2] * p[0] + plane.U[2] * p[1] + plane.F[2] * p[2],
      ]);
      const n = f.n;
      const nw: Vec3 = [
        plane.R[0] * n[0] + plane.U[0] * n[1] + plane.F[0] * n[2],
        plane.R[1] * n[0] + plane.U[1] * n[1] + plane.F[1] * n[2],
        plane.R[2] * n[0] + plane.U[2] * n[1] + plane.F[2] * n[2],
      ];
      let sh = 0.5 + 0.5 * Math.abs(dot(nw, L));
      if (f.glass) sh = Math.min(1.12, sh + 0.28);
      const c = f.c;
      for (const p of wv)
        o = this.pushV(
          d,
          o,
          p[0],
          p[1],
          p[2],
          (c[0] * sh) / 255,
          (c[1] * sh) / 255,
          (c[2] * sh) / 255,
          1,
        );
    }
    return o;
  }

  propNose(plane: Plane): Vec3 {
    return [plane.x + plane.F[0] * 5.7, plane.y + plane.F[1] * 5.7, plane.z + plane.F[2] * 5.7];
  }

  buildPropDisc(plane: Plane, d: Float32Array, o: number): number {
    const nose = this.propNose(plane);
    for (let i = 0; i < 12; i++) {
      const a0 = (i / 12) * Math.PI * 2,
        a1 = ((i + 1) / 12) * Math.PI * 2;
      const p0 = [
        nose[0] + (plane.R[0] * Math.cos(a0) + plane.U[0] * Math.sin(a0)) * 1.9,
        nose[1] + (plane.R[1] * Math.cos(a0) + plane.U[1] * Math.sin(a0)) * 1.9,
        nose[2] + (plane.R[2] * Math.cos(a0) + plane.U[2] * Math.sin(a0)) * 1.9,
      ];
      const p1 = [
        nose[0] + (plane.R[0] * Math.cos(a1) + plane.U[0] * Math.sin(a1)) * 1.9,
        nose[1] + (plane.R[1] * Math.cos(a1) + plane.U[1] * Math.sin(a1)) * 1.9,
        nose[2] + (plane.R[2] * Math.cos(a1) + plane.U[2] * Math.sin(a1)) * 1.9,
      ];
      o = this.pushV(d, o, nose[0], nose[1], nose[2], 0.2, 0.2, 0.22, 0.35);
      o = this.pushV(d, o, p0[0], p0[1], p0[2], 0.2, 0.2, 0.22, 0.35);
      o = this.pushV(d, o, p1[0], p1[1], p1[2], 0.2, 0.2, 0.22, 0.35);
    }
    return o;
  }

  buildPropBlades(plane: Plane, d: Float32Array, o: number): number {
    const nose = this.propNose(plane);
    for (const s of [0, Math.PI]) {
      const a = plane.propAngle + s;
      const dir: Vec3 = [
        plane.R[0] * Math.cos(a) + plane.U[0] * Math.sin(a),
        plane.R[1] * Math.cos(a) + plane.U[1] * Math.sin(a),
        plane.R[2] * Math.cos(a) + plane.U[2] * Math.sin(a),
      ];
      const perp = norm(cross(dir, plane.F));
      const tip = [nose[0] + dir[0] * 2.3, nose[1] + dir[1] * 2.3, nose[2] + dir[2] * 2.3];
      const w0 = 0.16,
        w1 = 0.06;
      const a0 = [nose[0] + perp[0] * w0, nose[1] + perp[1] * w0, nose[2] + perp[2] * w0];
      const a1 = [nose[0] - perp[0] * w0, nose[1] - perp[1] * w0, nose[2] - perp[2] * w0];
      const b0 = [tip[0] + perp[0] * w1, tip[1] + perp[1] * w1, tip[2] + perp[2] * w1];
      const b1 = [tip[0] - perp[0] * w1, tip[1] - perp[1] * w1, tip[2] - perp[2] * w1];
      const col = [0.1, 0.1, 0.11, 1];
      o = this.pushV(d, o, a0[0], a0[1], a0[2], col[0], col[1], col[2], col[3]);
      o = this.pushV(d, o, b0[0], b0[1], b0[2], col[0], col[1], col[2], col[3]);
      o = this.pushV(d, o, b1[0], b1[1], b1[2], col[0], col[1], col[2], col[3]);
      o = this.pushV(d, o, a0[0], a0[1], a0[2], col[0], col[1], col[2], col[3]);
      o = this.pushV(d, o, b1[0], b1[1], b1[2], col[0], col[1], col[2], col[3]);
      o = this.pushV(d, o, a1[0], a1[1], a1[2], col[0], col[1], col[2], col[3]);
    }
    return o;
  }

  buildShadow(plane: Plane, d: Float32Array, o: number): number {
    const gh = Math.max(plane.groundHeight(), 0);
    const alt = plane.y - gh;
    if (alt > 350) return o;
    const alpha = 0.35 * (1 - alt / 350);
    const cy = gh + 1;
    for (let i = 0; i < 16; i++) {
      const a0 = (i / 16) * Math.PI * 2,
        a1 = ((i + 1) / 16) * Math.PI * 2;
      o = this.pushV(d, o, plane.x, cy, plane.z, 0, 0, 0, alpha);
      o = this.pushV(
        d,
        o,
        plane.x + Math.cos(a0) * 12.6,
        cy,
        plane.z + Math.sin(a0) * 6.3,
        0,
        0,
        0,
        alpha,
      );
      o = this.pushV(
        d,
        o,
        plane.x + Math.cos(a1) * 12.6,
        cy,
        plane.z + Math.sin(a1) * 6.3,
        0,
        0,
        0,
        alpha,
      );
    }
    return o;
  }

  buildClouds(world: World, d: Float32Array, o: number): number {
    const cam = this.camPos!;
    const list: { c: World['clouds'][number]; dist: number }[] = [];
    for (const c of world.clouds) {
      const dist = Math.hypot(c.x - cam[0], c.z - cam[2]);
      if (dist > 3000) continue;
      list.push({ c: c, dist: dist });
    }
    list.sort((a, b) => b.dist - a.dist);
    for (const item of list) {
      const c = item.c;
      const alpha = 0.85 * (1 - this.fogT(item.dist) * 0.95);
      if (alpha < 0.05) continue;
      for (const p of c.puffs) {
        const cx = c.x + p.dx,
          cy = c.y + p.dy,
          cz = c.z + p.dz;
        const half = p.r * 1.2;
        const rx = this.R[0] * half,
          ry = this.R[1] * half,
          rz = this.R[2] * half;
        const ux = this.U[0] * half,
          uy = this.U[1] * half,
          uz = this.U[2] * half;
        o = this.pushS(d, o, cx - rx - ux, cy - ry - uy, cz - rz - uz, 0, 0, alpha);
        o = this.pushS(d, o, cx + rx - ux, cy + ry - uy, cz + rz - uz, 1, 0, alpha);
        o = this.pushS(d, o, cx + rx + ux, cy + ry + uy, cz + rz + uz, 1, 1, alpha);
        o = this.pushS(d, o, cx - rx - ux, cy - ry - uy, cz - rz - uz, 0, 0, alpha);
        o = this.pushS(d, o, cx + rx + ux, cy + ry + uy, cz + rz + uz, 1, 1, alpha);
        o = this.pushS(d, o, cx - rx + ux, cy - ry + uy, cz - rz + uz, 0, 1, alpha);
      }
    }
    return o;
  }

  buildParticles(d: Float32Array, o: number, kind: number): number {
    const cam = this.camPos!;
    const list: { p: Particle; z: number }[] = [];
    for (const p of this.parts) {
      if (p.kind !== kind) continue;
      const zc =
        (p.x - cam[0]) * this.F[0] + (p.y - cam[1]) * this.F[1] + (p.z - cam[2]) * this.F[2];
      if (zc < 1) continue;
      list.push({ p: p, z: zc });
    }
    list.sort((a, b) => b.z - a.z);
    for (const item of list) {
      const p = item.p;
      const t = p.life / p.max;
      const half = p.r * (1.7 - 0.7 * t) * 0.6;
      const alpha = (kind === 1 ? 0.85 : 0.45) * t;
      const rx = this.R[0] * half,
        ry = this.R[1] * half,
        rz = this.R[2] * half;
      const ux = this.U[0] * half,
        uy = this.U[1] * half,
        uz = this.U[2] * half;
      o = this.pushS(d, o, p.x - rx - ux, p.y - ry - uy, p.z - rz - uz, 0, 0, alpha);
      o = this.pushS(d, o, p.x + rx - ux, p.y + ry - uy, p.z + rz - uz, 1, 0, alpha);
      o = this.pushS(d, o, p.x + rx + ux, p.y + ry + uy, p.z + rz + uz, 1, 1, alpha);
      o = this.pushS(d, o, p.x - rx - ux, p.y - ry - uy, p.z - rz - uz, 0, 0, alpha);
      o = this.pushS(d, o, p.x + rx + ux, p.y + ry + uy, p.z + rz + uz, 1, 1, alpha);
      o = this.pushS(d, o, p.x - rx + ux, p.y - ry + uy, p.z - rz + uz, 0, 1, alpha);
    }
    return o;
  }
}
