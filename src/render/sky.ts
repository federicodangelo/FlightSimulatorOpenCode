import type { Env } from './env.ts';
import { makeProgram } from './mesh/common.ts';

const VS_SKY = [
  'attribute vec2 aPos;',
  'varying mediump vec2 vPx;',
  'uniform mediump vec2 uSize;',
  'void main() {',
  '  vPx = (aPos * 0.5 + 0.5) * uSize;',
  '  gl_Position = vec4(aPos, 0.0, 1.0);',
  '}',
].join('\n');

const FS_SKY = [
  'precision mediump float;',
  'varying mediump vec2 vPx;',
  'uniform mediump vec2 uSize;',
  'uniform vec2 uSun;',
  'uniform float uSunR;',
  'uniform float uSunOn;',
  'uniform vec3 uSKY1;',
  'uniform vec3 uSKY2;',
  'uniform vec3 uSKY3;',
  'uniform vec3 uSKY4;',
  'uniform vec3 uSUNT;',
  'void main() {',
  '  float y = 1.0 - vPx.y / uSize.y;',
  '  vec3 col = mix(uSKY1, uSKY2, clamp(y / 0.5, 0.0, 1.0));',
  '  col = mix(col, uSKY3, clamp((y - 0.5) / 0.28, 0.0, 1.0));',
  '  col = mix(col, uSKY4, clamp((y - 0.78) / 0.22, 0.0, 1.0));',
  '  float d = distance(vPx, uSun);',
  '  float t = clamp(d / max(uSunR, 1.0), 0.0, 1.0);',
  '  vec3 cB = uSUNT, cC = uSUNT * 0.97;',
  '  vec3 sc;',
  '  float a;',
  '  if (t < 0.08) {',
  '    float k = t / 0.08;',
  '    sc = mix(uSUNT * vec3(1.06, 1.02, 0.94), cB, k);',
  '    a = mix(0.9, 0.45, k);',
  '  } else if (t < 0.4) {',
  '    float k = (t - 0.08) / 0.32;',
  '    sc = mix(cB, cC, k);',
  '    a = mix(0.45, 0.12, k);',
  '  } else {',
  '    sc = cC;',
  '    a = mix(0.12, 0.0, (t - 0.4) / 0.6);',
  '  }',
  '  col += sc * a * uSunOn;',
  '  gl_FragColor = vec4(col, 1.0);',
  '}',
].join('\n');

export class Sky {
  private gl: WebGLRenderingContext;
  private prog: WebGLProgram;
  private aPos: number;
  private uSize: WebGLUniformLocation | null;
  private uSun: WebGLUniformLocation | null;
  private uSunR: WebGLUniformLocation | null;
  private uSunOn: WebGLUniformLocation | null;
  private uSKY1: WebGLUniformLocation | null;
  private uSKY2: WebGLUniformLocation | null;
  private uSKY3: WebGLUniformLocation | null;
  private uSKY4: WebGLUniformLocation | null;
  private uSUNT: WebGLUniformLocation | null;
  private buf: WebGLBuffer;

  constructor(gl: WebGLRenderingContext) {
    this.gl = gl;
    this.prog = makeProgram(gl, VS_SKY, FS_SKY);
    this.aPos = gl.getAttribLocation(this.prog, 'aPos');
    this.uSize = gl.getUniformLocation(this.prog, 'uSize');
    this.uSun = gl.getUniformLocation(this.prog, 'uSun');
    this.uSunR = gl.getUniformLocation(this.prog, 'uSunR');
    this.uSunOn = gl.getUniformLocation(this.prog, 'uSunOn');
    this.uSKY1 = gl.getUniformLocation(this.prog, 'uSKY1');
    this.uSKY2 = gl.getUniformLocation(this.prog, 'uSKY2');
    this.uSKY3 = gl.getUniformLocation(this.prog, 'uSKY3');
    this.uSKY4 = gl.getUniformLocation(this.prog, 'uSKY4');
    this.uSUNT = gl.getUniformLocation(this.prog, 'uSUNT');
    this.buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]),
      gl.STATIC_DRAW,
    );
  }

  public draw(W: number, H: number, sun: [number, number] | null, env: Env): void {
    const gl = this.gl;
    gl.useProgram(this.prog);
    gl.uniform2f(this.uSize, W, H);
    gl.uniform3f(this.uSKY1, env.SKY1[0], env.SKY1[1], env.SKY1[2]);
    gl.uniform3f(this.uSKY2, env.SKY2[0], env.SKY2[1], env.SKY2[2]);
    gl.uniform3f(this.uSKY3, env.SKY3[0], env.SKY3[1], env.SKY3[2]);
    gl.uniform3f(this.uSKY4, env.SKY4[0], env.SKY4[1], env.SKY4[2]);
    gl.uniform3f(this.uSUNT, env.SUNT[0], env.SUNT[1], env.SUNT[2]);
    if (sun) {
      gl.uniform2f(this.uSun, sun[0], H - sun[1]);
      gl.uniform1f(this.uSunR, H * 0.45);
      gl.uniform1f(this.uSunOn, 1);
    } else {
      gl.uniform1f(this.uSunOn, 0);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.enableVertexAttribArray(this.aPos);
    gl.vertexAttribPointer(this.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }
}
