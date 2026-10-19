import { makeProgram } from './mesh/common.ts';

export function makeTexture(gl: WebGLRenderingContext, canvas: HTMLCanvasElement): WebGLTexture {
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

export interface MainProg {
  prog: WebGLProgram;
  aPos: number;
  aCol: number;
  uView: WebGLUniformLocation | null;
  uProj: WebGLUniformLocation | null;
  uFog: WebGLUniformLocation | null;
  uFogR: WebGLUniformLocation | null;
}

export interface SprProg {
  prog: WebGLProgram;
  aPos: number;
  aUV: number;
  aA: number;
  uView: WebGLUniformLocation | null;
  uProj: WebGLUniformLocation | null;
  uTex: WebGLUniformLocation | null;
  uTint: WebGLUniformLocation | null;
}

export function makeMainProg(gl: WebGLRenderingContext, vs: string, fs: string): MainProg {
  const prog = makeProgram(gl, vs, fs);
  return {
    prog,
    aPos: gl.getAttribLocation(prog, 'aPos'),
    aCol: gl.getAttribLocation(prog, 'aCol'),
    uView: gl.getUniformLocation(prog, 'uView'),
    uProj: gl.getUniformLocation(prog, 'uProj'),
    uFog: gl.getUniformLocation(prog, 'uFog'),
    uFogR: gl.getUniformLocation(prog, 'uFogR'),
  };
}

export interface TerrainProg {
  prog: WebGLProgram;
  aPos: number;
  aCol: number;
  aNor: number;
  uView: WebGLUniformLocation | null;
  uProj: WebGLUniformLocation | null;
  uFog: WebGLUniformLocation | null;
  uFogR: WebGLUniformLocation | null;
  uAmb: WebGLUniformLocation | null;
  uL: WebGLUniformLocation | null;
}

export function makeTerrainProg(gl: WebGLRenderingContext, vs: string, fs: string): TerrainProg {
  const prog = makeProgram(gl, vs, fs);
  return {
    prog,
    aPos: gl.getAttribLocation(prog, 'aPos'),
    aCol: gl.getAttribLocation(prog, 'aCol'),
    aNor: gl.getAttribLocation(prog, 'aNor'),
    uView: gl.getUniformLocation(prog, 'uView'),
    uProj: gl.getUniformLocation(prog, 'uProj'),
    uFog: gl.getUniformLocation(prog, 'uFog'),
    uFogR: gl.getUniformLocation(prog, 'uFogR'),
    uAmb: gl.getUniformLocation(prog, 'uAmb'),
    uL: gl.getUniformLocation(prog, 'uL'),
  };
}

export function makeSprProg(gl: WebGLRenderingContext, vs: string, fs: string): SprProg {
  const prog = makeProgram(gl, vs, fs);
  return {
    prog,
    aPos: gl.getAttribLocation(prog, 'aPos'),
    aUV: gl.getAttribLocation(prog, 'aUV'),
    aA: gl.getAttribLocation(prog, 'aA'),
    uView: gl.getUniformLocation(prog, 'uView'),
    uProj: gl.getUniformLocation(prog, 'uProj'),
    uTex: gl.getUniformLocation(prog, 'uTex'),
    uTint: gl.getUniformLocation(prog, 'uTint'),
  };
}
