import type { Matrix4 } from '../core/types.ts';
import type { Env } from './env.ts';
import type { SprProg } from './gl.ts';

export class SpritePass {
  public data: Float32Array;
  private gl: WebGLRenderingContext;
  private prog: SprProg;
  private buf: WebGLBuffer;

  constructor(gl: WebGLRenderingContext, prog: SprProg) {
    this.gl = gl;
    this.prog = prog;
    this.buf = gl.createBuffer()!;
    this.data = new Float32Array(6000 * 6);
  }

  public disableAttribs(): void {
    const gl = this.gl;
    gl.disableVertexAttribArray(this.prog.aPos);
    gl.disableVertexAttribArray(this.prog.aUV);
    gl.disableVertexAttribArray(this.prog.aA);
  }

  public draw(
    view: Matrix4,
    proj: Matrix4,
    env: Env,
    texPuff: WebGLTexture,
    texFire: WebGLTexture,
    cloudEnd: number,
    grayEnd: number,
    stormEnd: number,
    fogEnd: number,
    puffEnd: number,
    fireEnd: number,
  ): number {
    if (fireEnd <= 0) return 0;
    const gl = this.gl;
    let calls = 0;
    gl.useProgram(this.prog.prog);
    gl.uniformMatrix4fv(this.prog.uView, false, view);
    gl.uniformMatrix4fv(this.prog.uProj, false, proj);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, fireEnd), gl.STREAM_DRAW);
    gl.enableVertexAttribArray(this.prog.aPos);
    gl.vertexAttribPointer(this.prog.aPos, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(this.prog.aUV);
    gl.vertexAttribPointer(this.prog.aUV, 2, gl.FLOAT, false, 24, 12);
    gl.enableVertexAttribArray(this.prog.aA);
    gl.vertexAttribPointer(this.prog.aA, 1, gl.FLOAT, false, 24, 20);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(this.prog.uTex, 0);
    gl.uniform3f(this.prog.uTint, env.TINT[0], env.TINT[1], env.TINT[2]);
    gl.bindTexture(gl.TEXTURE_2D, texPuff);
    gl.drawArrays(gl.TRIANGLES, 0, cloudEnd / 6);
    calls++;
    if (grayEnd > cloudEnd) {
      gl.uniform3f(this.prog.uTint, 0.6 * env.TINT[0], 0.63 * env.TINT[1], 0.68 * env.TINT[2]);
      gl.drawArrays(gl.TRIANGLES, cloudEnd / 6, (grayEnd - cloudEnd) / 6);
      calls++;
    }
    if (stormEnd > grayEnd) {
      gl.uniform3f(this.prog.uTint, 0.34 * env.TINT[0], 0.36 * env.TINT[1], 0.42 * env.TINT[2]);
      gl.drawArrays(gl.TRIANGLES, grayEnd / 6, (stormEnd - grayEnd) / 6);
      calls++;
    }
    if (fogEnd > stormEnd) {
      gl.uniform3f(this.prog.uTint, 0.8, 0.82, 0.86);
      gl.drawArrays(gl.TRIANGLES, stormEnd / 6, (fogEnd - stormEnd) / 6);
      calls++;
    }
    if (puffEnd > fogEnd) {
      gl.uniform3f(this.prog.uTint, env.TINT[0], env.TINT[1], env.TINT[2]);
      gl.drawArrays(gl.TRIANGLES, fogEnd / 6, (puffEnd - fogEnd) / 6);
      calls++;
    }
    if (fireEnd > puffEnd) {
      gl.bindTexture(gl.TEXTURE_2D, texFire);
      gl.drawArrays(gl.TRIANGLES, puffEnd / 6, (fireEnd - puffEnd) / 6);
      calls++;
    }
    return calls;
  }
}
