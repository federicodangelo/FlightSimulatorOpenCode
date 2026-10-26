import { describe, expect, test } from 'bun:test';
import { Camera } from '../src/core/camera.ts';
import { Plane } from '../src/core/plane.ts';

const flat = () => 0;

describe('Camera.project', () => {
  test('returns null without a position', () => {
    const c = new Camera();
    expect(c.project([0, 0, 100])).toBeNull();
  });

  test('point behind the camera is culled', () => {
    const c = new Camera();
    c.pos = [0, 0, 0];
    c.focal = 600;
    c.resize(800, 600);
    expect(c.project([0, 0, -5])).toBeNull();
  });

  test('center point projects to screen center', () => {
    const c = new Camera();
    c.pos = [0, 0, 0];
    c.focal = 600;
    c.resize(800, 600);
    const p = c.project([0, 0, 100]);
    expect(p).not.toBeNull();
    expect(p![0]).toBeCloseTo(400, 6);
    expect(p![1]).toBeCloseTo(300, 6);
    expect(p![2]).toBeCloseTo(100, 6);
  });

  test('right and up offsets project with correct sign', () => {
    const c = new Camera();
    c.pos = [0, 0, 0];
    c.focal = 600;
    c.resize(800, 600);
    const right = c.project([10, 0, 100])!;
    const up = c.project([0, 10, 100])!;
    expect(right[0]).toBeGreaterThan(400);
    expect(right[1]).toBeCloseTo(300, 6);
    expect(up[1]).toBeLessThan(300);
    expect(up[0]).toBeCloseTo(400, 6);
  });
});

describe('Camera.follow', () => {
  test('chase camera snaps behind and above the plane', () => {
    const c = new Camera();
    c.resize(800, 600);
    const p = new Plane(flat);
    c.follow(p, 0.016);
    expect(c.pos).not.toBeNull();
    expect(c.pos![2]).toBeLessThan(p.z);
    expect(c.pos![1]).toBeGreaterThan(p.y);
  });

  test('follow converges toward the moving target', () => {
    const c = new Camera();
    c.resize(800, 600);
    const p = new Plane(flat);
    c.follow(p, 0.016);
    const target = (): [number, number] => [
      p.x - 26 * p.F[0] + 7 * p.U[0],
      p.z - 26 * p.F[2] + 7 * p.U[2],
    ];
    p.z += 500;
    const t0 = target();
    const d0 = Math.hypot(t0[0] - c.pos![0], t0[1] - c.pos![2]);
    for (let i = 0; i < 60; i++) c.follow(p, 0.016);
    const t1 = target();
    const d1 = Math.hypot(t1[0] - c.pos![0], t1[1] - c.pos![2]);
    expect(d1).toBeLessThan(d0);
    expect(d1).toBeLessThan(1);
  });

  test('follow smoothing is frame-rate independent', () => {
    const p = new Plane(flat);
    const c1 = new Camera();
    const c2 = new Camera();
    c1.resize(800, 600);
    c2.resize(800, 600);
    c1.follow(p, 0.016);
    c2.follow(p, 0.016);
    p.z += 300;
    c1.follow(p, 0.05);
    c2.follow(p, 0.025);
    c2.follow(p, 0.025);
    const gap = Math.hypot(
      c1.pos![0] - c2.pos![0],
      c1.pos![1] - c2.pos![1],
      c1.pos![2] - c2.pos![2],
    );
    expect(gap).toBeLessThan(0.5);
  });

  test('cockpit focal is wider than chase', () => {
    const c = new Camera();
    c.resize(800, 600);
    const p = new Plane(flat);
    c.viewMode = 'chase';
    c.follow(p, 0.016);
    const chaseFocal = c.focal;
    c.viewMode = 'cockpit';
    c.follow(p, 0.016);
    expect(c.focal).toBeGreaterThan(chaseFocal);
  });
});

describe('Camera head pan', () => {
  test('cockpit follow rotates the view toward the pan target', () => {
    const c = new Camera();
    c.resize(800, 600);
    c.viewMode = 'cockpit';
    const p = new Plane(flat);
    c.addPan(0.3, 0);
    for (let i = 0; i < 30; i++) c.follow(p, 0.016);
    expect(c.F[0]).toBeGreaterThan(0.05);
    expect(Math.hypot(...c.F)).toBeCloseTo(1, 9);
    expect(Math.abs(c.F[0] * c.R[0] + c.F[1] * c.R[1] + c.F[2] * c.R[2])).toBeLessThan(1e-9);
  });

  test('chase view head pan orbits the camera around the plane', () => {
    const c = new Camera();
    c.resize(800, 600);
    const p = new Plane(flat);
    c.addPan(0.5, 0.3);
    for (let i = 0; i < 60; i++) c.follow(p, 0.016);
    expect(Math.abs(c.F[0])).toBeGreaterThan(0.05);
    expect(c.F[0] * p.F[0] + c.F[1] * p.F[1] + c.F[2] * p.F[2]).toBeLessThan(0.999);
    expect(Math.hypot(...c.F)).toBeCloseTo(1, 9);
    expect(Math.abs(c.F[0] * c.R[0] + c.F[1] * c.R[1] + c.F[2] * c.R[2])).toBeLessThan(1e-9);
    const d = Math.hypot(c.pos![0] - p.x, c.pos![1] - p.y, c.pos![2] - p.z);
    expect(d).toBeGreaterThan(20);
    expect(d).toBeLessThan(34);
  });

  test('pan targets decay back to center and the view follows', () => {
    const c = new Camera();
    c.addPan(0.5, 0.3);
    for (let i = 0; i < 600; i++) c.updatePan(0.016);
    expect(Math.abs(c.panTYaw)).toBeLessThan(1e-6);
    expect(Math.abs(c.panTPitch)).toBeLessThan(1e-6);
    expect(Math.abs(c.panYaw)).toBeLessThan(1e-6);
    expect(Math.abs(c.panPitch)).toBeLessThan(1e-6);
  });

  test('panYaw stays continuous when the wrapped chase target crosses +/-pi', () => {
    const c = new Camera();
    c.panHold = true;
    let maxStep = 0;
    let prev = c.panYaw;
    for (let i = 0; i < 300; i++) {
      c.addPan(0.02, 0);
      c.updatePan(0.016);
      maxStep = Math.max(maxStep, Math.abs(c.panYaw - prev));
      prev = c.panYaw;
    }
    expect(c.panTYaw).toBeLessThanOrEqual(Math.PI);
    expect(c.panTYaw).toBeGreaterThanOrEqual(-Math.PI);
    expect(maxStep).toBeLessThan(0.1);
    expect(Math.abs(c.panYaw)).toBeLessThan(Math.PI * 2);
  });

  test('pan targets are held while panHold is set, then resume decaying', () => {
    const c = new Camera();
    c.addPan(0.5, 0.3);
    c.panHold = true;
    for (let i = 0; i < 600; i++) c.updatePan(0.016);
    expect(c.panTYaw).toBe(0.5);
    expect(c.panTPitch).toBe(0.3);
    expect(c.panYaw).toBeCloseTo(0.5, 6);
    expect(c.panPitch).toBeCloseTo(0.3, 6);
    c.panHold = false;
    for (let i = 0; i < 600; i++) c.updatePan(0.016);
    expect(Math.abs(c.panTYaw)).toBeLessThan(1e-6);
    expect(Math.abs(c.panYaw)).toBeLessThan(1e-6);
  });

  test('cockpit addPan clamps travel and resetPan zeroes the state', () => {
    const c = new Camera();
    c.viewMode = 'cockpit';
    c.addPan(10, 10);
    expect(c.panTYaw).toBe(0.7);
    expect(c.panTPitch).toBe(0.4);
    c.addPan(-10, -10);
    expect(c.panTYaw).toBe(-0.7);
    expect(c.panTPitch).toBe(-0.4);
    c.resetPan();
    expect(c.panYaw + c.panPitch + c.panTYaw + c.panTPitch).toBe(0);
  });

  test('chase addPan allows full 360 yaw and wraps past pi', () => {
    const c = new Camera();
    for (let i = 0; i < 30; i++) c.addPan(0.15, 0);
    expect(c.panTYaw).toBeCloseTo(30 * 0.15 - 2 * Math.PI, 6);
    expect(Math.abs(c.panTYaw)).toBeGreaterThan(Math.PI / 2);
    c.addPan(10, 10);
    expect(Math.abs(c.panTYaw)).toBeLessThanOrEqual(Math.PI);
    expect(c.panTPitch).toBe(0.4);
  });
});

describe('Camera matrices', () => {
  test('view and proj are 4x4 column-major', () => {
    const c = new Camera();
    c.resize(800, 600);
    c.pos = [10, 20, 30];
    expect(c.buildView().length).toBe(16);
    expect(c.buildProj().length).toBe(16);
  });

  test('proj encodes aspect and near/far', () => {
    const c = new Camera();
    c.resize(800, 600);
    c.focal = 600;
    const proj = c.buildProj();
    expect(proj[0]).toBeCloseTo((2 * 600) / 600 / (800 / 600), 6);
    expect(proj[10]).toBeCloseTo((12000 + 2) / (2 - 12000), 6);
    expect(proj[11]).toBe(-1);
  });
});

describe('Camera.updateShake', () => {
  test('shake decays and offsets stay bounded', () => {
    const c = new Camera();
    c.shake = 1;
    let maxOff = 0;
    for (let i = 0; i < 100 && c.shake > 0; i++) {
      c.updateShake(0.016);
      maxOff = Math.max(maxOff, Math.abs(c.sx), Math.abs(c.sy));
    }
    expect(c.shake).toBe(0);
    expect(maxOff).toBeLessThanOrEqual(16);
  });

  test('no shake means zero offsets', () => {
    const c = new Camera();
    c.updateShake(0.016);
    expect(c.sx).toBe(0);
    expect(c.sy).toBe(0);
  });

  test('the jitter comes from the injected stream, not global randomness', () => {
    const scripted = (...vals: number[]) => {
      let i = 0;
      return () => vals[i++ % vals.length];
    };
    // dt = 0 leaves `shake` at 1, so the two draws map straight onto the
    // offsets: 0.75 -> +0.5 of the amplitude, 0.25 -> -0.5, x before y.
    const read = (rand: () => number) => {
      const c = new Camera(rand);
      c.shake = 1;
      c.updateShake(0);
      return [c.sx, c.sy];
    };
    const first = read(scripted(0.75, 0.25));
    expect(read(scripted(0.75, 0.25))).toEqual(first);
    expect(first[0]).toBeGreaterThan(0);
    expect(first[1]).toBeLessThan(0);
    expect(first[1]).toBe(-first[0]);
    // A different stream has to land elsewhere, or the replay proves nothing.
    expect(read(scripted(0.9, 0.1))[0]).not.toBe(first[0]);
  });
});

describe('Camera.fogT', () => {
  test('clamped fog ramp', () => {
    const c = new Camera();
    expect(c.fogT(0)).toBe(0);
    expect(c.fogT(1800)).toBe(0);
    expect(c.fogT(5050)).toBeCloseTo(0.5, 6);
    expect(c.fogT(8300)).toBe(0.92);
    expect(c.fogT(99999)).toBe(0.92);
  });
});

describe('Camera.setViewScale', () => {
  test('scale 1 keeps the base far clip and fog ramp', () => {
    const c = new Camera();
    c.setViewScale(1);
    expect(c.far).toBe(12000);
    expect(c.fogT(5050)).toBeCloseTo(0.5, 6);
  });

  test('scale 2 shifts the fog ramp and doubles the far clip', () => {
    const c = new Camera();
    c.resize(800, 600);
    c.setViewScale(2);
    expect(c.far).toBe(24000);
    expect(c.fogT(3600)).toBe(0);
    expect(c.fogT(10100)).toBeCloseTo(0.5, 6);
    expect(c.fogT(99999)).toBe(0.92);
    const proj = c.buildProj();
    expect(proj[10]).toBeCloseTo((24000 + 2) / (2 - 24000), 6);
  });

  test('scale 4 ramp saturates before the far clip', () => {
    const c = new Camera();
    c.setViewScale(4);
    expect(c.far).toBe(48000);
    expect(c.fogT(7200)).toBe(0);
    expect(c.fogT(4 * 8300)).toBe(0.92);
    expect(c.fogT(50000)).toBe(0.92);
  });
});
