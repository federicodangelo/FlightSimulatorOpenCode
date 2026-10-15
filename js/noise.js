var SIM = window.SIM || (window.SIM = {});

SIM.hash = function (x, y) {
  let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n = n ^ (n >>> 16);
  return (n >>> 0) / 4294967295;
};

SIM.smooth = function (t) { return t * t * (3 - 2 * t); };

SIM.vnoise = function (x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const a = SIM.hash(ix, iy), b = SIM.hash(ix + 1, iy);
  const c = SIM.hash(ix, iy + 1), d = SIM.hash(ix + 1, iy + 1);
  const u = SIM.smooth(fx), v = SIM.smooth(fy);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};

SIM.fbm = function (x, y) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < 4; i++) { s += a * SIM.vnoise(x * f, y * f); f *= 2; a *= 0.5; }
  return s;
};

SIM.terrainHeight = function (x, z) {
  const m = Math.pow(SIM.fbm(x * 0.0012 + 13.7, z * 0.0012 + 7.3), 2.4);
  const hills = SIM.fbm(x * 0.00035 + 3.1, z * 0.00035 + 9.7);
  return m * 1100 + hills * 300 - 120;
};

SIM.clamp = (v, a, b) => v < a ? a : v > b ? b : v;
SIM.cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
SIM.dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
SIM.norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
