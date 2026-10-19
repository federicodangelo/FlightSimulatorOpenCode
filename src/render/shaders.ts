export const VS_MAIN = [
  'attribute vec3 aPos;',
  'attribute vec4 aCol;',
  'uniform mat4 uView;',
  'uniform mat4 uProj;',
  'varying vec4 vCol;',
  'varying mediump vec3 vVP;',
  'void main() {',
  '  vec4 vp = uView * vec4(aPos, 1.0);',
  '  vVP = vp.xyz;',
  '  gl_Position = uProj * vp;',
  '  vCol = aCol;',
  '}',
].join('\n');

export const FS_MAIN = [
  'precision mediump float;',
  'varying vec4 vCol;',
  'varying mediump vec3 vVP;',
  'uniform vec3 uFog;',
  'uniform vec2 uFogR;',
  'void main() {',
  '  float t = clamp((length(vVP) - uFogR.x) / uFogR.y, 0.0, 0.92);',
  '  vec3 c = mix(vCol.rgb, uFog, t);',
  '  gl_FragColor = vec4(c, vCol.a);',
  '}',
].join('\n');

export const VS_TERRAIN = [
  'attribute vec3 aPos;',
  'attribute vec3 aCol;',
  'attribute vec3 aNor;',
  'uniform mat4 uView;',
  'uniform mat4 uProj;',
  'uniform float uAmb;',
  'uniform vec3 uL;',
  'varying vec4 vCol;',
  'varying mediump vec3 vVP;',
  'void main() {',
  '  vec4 vp = uView * vec4(aPos, 1.0);',
  '  vVP = vp.xyz;',
  '  gl_Position = uProj * vp;',
  '  float lit = uAmb + (1.0 - uAmb) * max(0.0, dot(aNor, uL));',
  '  vCol = vec4(aCol * lit, 1.0);',
  '}',
].join('\n');

export const VS_SPR = [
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

export const FS_SPR = [
  'precision mediump float;',
  'varying vec2 vUV;',
  'varying float vA;',
  'uniform sampler2D uTex;',
  'uniform vec3 uTint;',
  'void main() {',
  '  vec4 c = texture2D(uTex, vUV);',
  '  gl_FragColor = vec4(c.rgb * vA * uTint, c.a * vA);',
  '}',
].join('\n');
