import { describe, expect, test } from 'bun:test';
import { dot, norm } from '../src/core/noise.ts';
import { AOACRIT, liftCoef, Plane, STALL, TRIM0 } from '../src/core/plane.ts';

const flat = () => 0;

function settle(p: Plane, input: object, steps: number, dt = 0.02, clean = false) {
  for (let i = 0; i < steps; i++) {
    p.update(dt, input);
    if (clean) {
      p.gear = 0;
      p.flap = 0;
    }
  }
}

describe('Plane.reset', () => {
  test('starts with orthonormal axes', () => {
    const p = new Plane(flat);
    expect(Math.hypot(...p.F)).toBeCloseTo(1, 9);
    expect(Math.hypot(...p.R)).toBeCloseTo(1, 9);
    expect(Math.hypot(...p.U)).toBeCloseTo(1, 9);
    expect(Math.abs(dot(p.F, p.R))).toBeLessThan(1e-9);
    expect(Math.abs(dot(p.F, p.U))).toBeLessThan(1e-9);
    expect(Math.abs(dot(p.R, p.U))).toBeLessThan(1e-9);
  });

  test('spawn height follows injected height fn', () => {
    const p = new Plane(() => 1234);
    expect(p.y).toBe(1234 + 500);
    expect(new Plane(flat).y).toBe(500);
  });

  test('reset restores initial state', () => {
    const p = new Plane(flat);
    p.x = 999;
    p.v = 5;
    p.reset();
    expect(p.x).toBe(0);
    expect(p.v).toBe(70);
    expect(p.throttle).toBe(0.7);
    expect(p.trim).toBe(TRIM0);
  });

  test('place clears the integrated body rates', () => {
    const p = new Plane(flat);
    settle(p, { pitch: 1, rudder: 1 }, 200, 0.02, true);
    expect(Math.abs(p.qB) + Math.abs(p.rB)).toBeGreaterThan(0);
    p.place(0, 500, 0, 0, 70, 0.7);
    expect(p.pB).toBe(0);
    expect(p.qB).toBe(0);
    expect(p.rB).toBe(0);
  });
});

describe('liftCoef', () => {
  test('linear below critical AoA, peaks at it, decays after', () => {
    const c1 = liftCoef(0.1, 0);
    const c2 = liftCoef(0.2, 0);
    expect(c2).toBeCloseTo(c1 + (liftCoef(AOACRIT, 0) - liftCoef(0, 0)) * (0.1 / AOACRIT), 6);
    expect(liftCoef(AOACRIT, 0)).toBeGreaterThan(liftCoef(AOACRIT - 0.05, 0));
    expect(liftCoef(AOACRIT + 0.1, 0)).toBeLessThan(liftCoef(AOACRIT, 0));
    expect(liftCoef(AOACRIT + 0.1, 0)).toBeGreaterThan(0);
  });

  test('negative AoA gives negative lift', () => {
    expect(liftCoef(-0.1, 0)).toBeLessThan(0);
  });

  test('flaps raise cl0 and clMax', () => {
    expect(liftCoef(0, 1)).toBeGreaterThan(liftCoef(0, 0));
    expect(liftCoef(AOACRIT, 1)).toBeGreaterThan(liftCoef(AOACRIT, 0));
  });
});

describe('Plane.update', () => {
  test('axes stay orthonormal after aggressive maneuvering', () => {
    const p = new Plane(flat);
    for (let i = 0; i < 300; i++) {
      p.update(0.016, {
        pitch: i % 3 === 0 ? 1 : -1,
        roll: i % 2 === 0 ? 1 : -1,
        rudder: 0.5,
      });
    }
    expect(Math.abs(dot(p.F, p.R))).toBeLessThan(1e-6);
    expect(Math.abs(dot(p.F, p.U))).toBeLessThan(1e-6);
    expect(Math.abs(norm(p.F)[0] ** 2 + norm(p.F)[1] ** 2 + norm(p.F)[2] ** 2 - 1)).toBeLessThan(
      1e-6,
    );
  });

  test('full throttle level flight settles near cruise speed', () => {
    const p = new Plane(flat);
    p.trim = -0.02;
    settle(p, { throttleHold: 1 }, 3000, 0.02, true);
    expect(p.v).toBeGreaterThan(80);
    expect(p.v).toBeLessThan(120);
    expect(Math.abs(p.vy)).toBeLessThan(6);
  });

  test('idle throttle settles at glide speed with a sane sink', () => {
    const p = new Plane(flat);
    p.trim = 0.09;
    settle(p, { throttleHold: 0 }, 3000, 0.02, true);
    expect(p.v).toBeGreaterThan(40);
    expect(p.v).toBeLessThan(75);
    expect(p.vy).toBeLessThan(0);
    expect(p.vy).toBeGreaterThan(-15);
    expect(p.v / -p.vy).toBeGreaterThan(4);
  });

  test('dive trades altitude for speed', () => {
    const p = new Plane(flat);
    p.throttle = 0;
    p.F = [0, -1, 0];
    p.axes();
    p.vx = 0;
    p.vy = -40;
    p.vz = 0;
    const y0 = p.y;
    settle(p, { throttleHold: 0 }, 100, 0.02, true);
    expect(p.y).toBeLessThan(y0);
    expect(p.v).toBeGreaterThan(40);
  });

  test('pulling up past critical AoA stalls the wing', () => {
    const p = new Plane(flat);
    p.trim = 0;
    settle(p, { pitch: 1 }, 200, 0.02, true);
    expect(p.alpha).toBeGreaterThan(AOACRIT);
    expect(p.isStalled()).toBe(true);
  });

  test('a strong updraft drives alpha negative and stalls the wing', () => {
    const p = new Plane(flat);
    p.place(0, 500, 0, 0, 70, 0.8);
    // Air moving down over a level aircraft is a large negative AoA: the lift
    // model breaks on |alpha|, so the stall flag must fire on this side too.
    p.wind = [0, -40, 0];
    p.update(0.02, {});
    expect(p.alpha).toBeLessThan(-AOACRIT);
    expect(p.isStalled()).toBe(true);
  });

  test('no stall in trimmed cruise', () => {
    const p = new Plane(flat);
    settle(p, { throttleHold: 0.7 }, 1000, 0.02, true);
    expect(p.isStalled()).toBe(false);
    expect(p.alpha).toBeLessThan(AOACRIT * 0.9);
  });

  test('headwind reduces airspeed without changing ground speed', () => {
    const p = new Plane(flat);
    p.wind = [0, 0, 20];
    p.vx = 0;
    p.vy = 0;
    p.vz = 70;
    p.update(0.001, {});
    expect(p.v).toBeCloseTo(50, 1);
  });

  test('throttle is clamped to [0, 1]', () => {
    const p = new Plane(flat);
    p.throttle = 1;
    for (let i = 0; i < 100; i++) p.update(0.05, { throttleUp: true });
    expect(p.throttle).toBe(1);
    p.throttle = 0;
    for (let i = 0; i < 100; i++) p.update(0.05, { throttleDown: true });
    expect(p.throttle).toBe(0);
  });

  test('stall speed reference matches clMax', () => {
    const p = new Plane(flat);
    p.gear = 0;
    p.flap = 0;
    p.trim = AOACRIT;
    settle(p, { throttleHold: 0 }, 4000, 0.02, true);
    expect(p.v).toBeGreaterThan(STALL - 8);
    expect(p.v).toBeLessThan(STALL + 8);
  });
});

describe('Plane sideslip', () => {
  test('sideslip decays as the fin weathervanes the nose into the wind', () => {
    const p = new Plane(flat);
    p.trim = 0;
    p.F = [0, 0, 1];
    p.R = [1, 0, 0];
    p.U = [0, 1, 0];
    p.vx = 14;
    p.vy = 0;
    p.vz = 68;
    p.update(0.02, {});
    const b0 = p.beta;
    expect(b0).toBeGreaterThan(0.1);
    settle(p, {}, 300, 0.02, true);
    expect(Math.abs(p.beta)).toBeLessThan(b0);
  });

  test('keel side force pushes velocity toward the nose axis', () => {
    const p = new Plane(flat);
    p.trim = 0;
    p.F = [0, 0, 1];
    p.R = [1, 0, 0];
    p.U = [0, 1, 0];
    p.vx = 20;
    p.vy = 0;
    p.vz = 67;
    settle(p, {}, 200, 0.02, true);
    expect(Math.abs(p.vx)).toBeLessThan(20);
  });

  test('rudder heading change is mostly held after release', () => {
    const p = new Plane(flat);
    p.place(0, 300, 0, 0, 70, 0.7);
    p.trim = -0.02;
    settle(p, {}, 150, 0.02, true);
    const yaw0 = p.yaw;
    settle(p, { rudder: 1 }, 100, 0.02, true);
    const turned = p.yaw - yaw0;
    expect(Math.abs(turned)).toBeGreaterThan(0.1);
    settle(p, {}, 200, 0.02, true);
    expect(Math.abs(p.yaw - yaw0) / Math.abs(turned)).toBeGreaterThan(0.6);
  });

  test('aileron input produces adverse yaw opposite the roll', () => {
    const p = new Plane(flat);
    p.trim = 0;
    settle(p, { roll: 1 }, 15, 0.02, true);
    const yaw0 = p.yaw;
    settle(p, { roll: 1 }, 15, 0.02, true);
    expect(p.yaw - yaw0).toBeLessThan(-0.002);
  });
});

describe('Plane energy and ground effect', () => {
  test('zoom climb trades airspeed for altitude', () => {
    const p = new Plane(flat);
    p.place(0, 400, 0, 0, 115, 0.3);
    p.trim = -0.02;
    settle(p, { pitch: 0.7 }, 60, 0.02, true);
    const y0 = p.y;
    const v0 = p.v;
    settle(p, {}, 150, 0.02, true);
    expect(p.y).toBeGreaterThan(y0 + 20);
    expect(p.v).toBeLessThan(v0 - 10);
  });

  test('ground effect boosts lift within one wingspan of the surface', () => {
    const high = new Plane(flat);
    high.place(0, 300, 0, 0, 70, 0.5);
    high.update(0.02, {});
    const low = new Plane(flat);
    low.place(0, 2, 0, 0, 70, 0.5);
    low.update(0.02, {});
    expect(low.gLoad).toBeGreaterThan(high.gLoad * 1.05);
  });

  test('ground effect fades out above the wingspan band', () => {
    const p = new Plane(flat);
    p.place(0, 40, 0, 0, 70, 0.5);
    p.update(0.02, {});
    const q = new Plane(flat);
    q.place(0, 2, 0, 0, 70, 0.5);
    q.update(0.02, {});
    expect(p.gLoad).toBeCloseTo(q.gLoad / 1.147, 2);
  });
});

describe('Plane.groundHeight', () => {
  test('uses injected height fn and clamps water to 0', () => {
    const p = new Plane((x) => x);
    p.x = 50;
    expect(p.groundHeight()).toBe(50);
    p.x = -50;
    expect(p.groundHeight()).toBe(0);
  });
});

describe('Plane control surfaces', () => {
  test('surfaces follow inputs and stay bounded', () => {
    const p = new Plane(flat);
    p.v = 90;
    for (let i = 0; i < 60; i++) p.update(0.05, { pitch: 1, roll: -1, rudder: 1 });
    expect(p.elev).toBeGreaterThan(0.9);
    expect(p.ail).toBeLessThan(-0.9);
    expect(p.rud).toBeGreaterThan(0.9);
    for (let i = 0; i < 200; i++) p.update(0.05, {});
    expect(Math.abs(p.elev)).toBeLessThan(0.05);
    expect(Math.abs(p.ail)).toBeLessThan(0.05);
    expect(Math.abs(p.rud)).toBeLessThan(0.05);
  });

  test('gear retracts when commanded and stays retracted when slow', () => {
    const p = new Plane(flat);
    p.trim = -0.02;
    p.vx = 0;
    p.vy = 0;
    p.vz = 95;
    for (let i = 0; i < 200; i++) p.update(0.05, { gearSet: 0 });
    expect(p.gear).toBeLessThan(0.1);
    p.vx = 0;
    p.vy = 0;
    p.vz = 50;
    p.throttle = 0;
    for (let i = 0; i < 200; i++) p.update(0.05, {});
    expect(p.gear).toBeLessThan(0.1);
  });

  test('gear cannot be retracted above VLO', () => {
    const p = new Plane(flat);
    p.trim = -0.05;
    p.vx = 0;
    p.vy = 0;
    p.vz = 115;
    for (let i = 0; i < 40; i++) p.update(0.05, { gearSet: 0 });
    expect(p.gearCmd).toBe(1);
    expect(p.gear).toBeGreaterThan(0.9);
  });

  test('flap detents follow commands and overspeed clears them', () => {
    const p = new Plane(flat);
    p.trim = -0.02;
    p.vx = 0;
    p.vy = 0;
    p.vz = 110;
    for (let i = 0; i < 200; i++) p.update(0.05, { flapSet: 2 });
    expect(p.flap).toBeLessThan(0.05);
    p.vx = 0;
    p.vy = 0;
    p.vz = 55;
    p.throttle = 0;
    for (let i = 0; i < 400; i++) {
      p.update(0.05, { flapSet: 1 });
      p.vx = 0;
      p.vy = 0;
      p.vz = 55;
    }
    expect(p.flap).toBeCloseTo(0.5, 1);
    p.vx = 0;
    p.vy = 0;
    p.vz = 95;
    p.throttle = 1;
    for (let i = 0; i < 200; i++) {
      p.update(0.05, {});
      p.vx = 0;
      p.vy = 0;
      p.vz = 95;
    }
    expect(p.flap).toBeLessThan(0.05);
  });

  test('flaps lower the 1g stall speed reference', () => {
    const run = (flap: number) => {
      const p = new Plane(flat);
      p.trim = AOACRIT;
      for (let i = 0; i < 4000; i++) {
        p.gear = 0;
        p.flap = flap;
        p.update(0.02, { throttleHold: 0 });
      }
      return p.v;
    };
    expect(run(1)).toBeLessThan(run(0) - 5);
  });

  test('pitch trim moves the neutral stick point', () => {
    const p = new Plane(flat);
    const t0 = p.trim;
    settle(p, { trimUp: true }, 100, 0.02, true);
    expect(p.trim).toBeGreaterThan(t0);
    settle(p, { trimDown: true }, 400, 0.02, true);
    expect(p.trim).toBeLessThan(t0);
    expect(p.trim).toBeGreaterThanOrEqual(-0.12);
    settle(p, { trimUp: true }, 400, 0.02, true);
    expect(p.trim).toBeLessThanOrEqual(0.3);
  });

  test('trim reset captures the current angle of attack', () => {
    const p = new Plane(flat);
    settle(p, { trimUp: true }, 100, 0.02, true);
    expect(p.trim).toBeGreaterThan(TRIM0);
    p.update(0.02, { trimReset: true });
    expect(Math.abs(p.trim - p.alpha)).toBeLessThan(0.01);
  });

  test('trim reset compensates for vertical wind at the moment of press', () => {
    const p = new Plane(flat);
    p.place(0, 300, 0, 0, 70, 0.7);
    settle(p, {}, 150, 0.02, true);
    const a0 = p.alpha;
    p.wind = [0, 6, 0];
    settle(p, {}, 10, 0.02, true);
    const a = p.alpha;
    p.update(0.02, { trimReset: true });
    expect(Math.abs(p.trim - a)).toBeLessThan(0.02);
    expect(p.trim).toBeGreaterThan(a0);
  });

  test('wheel brakes slow the plane on the ground', () => {
    const p = new Plane(flat);
    p.place(0, 0.4, 0, 0, 30, 0);
    settle(p, { brake: true }, 100, 0.02, true);
    expect(Math.hypot(p.vx, p.vz)).toBeLessThan(5);
    const q = new Plane(flat);
    q.place(0, 0.4, 0, 0, 30, 0);
    settle(q, {}, 100, 0.02, true);
    expect(Math.hypot(q.vx, q.vz)).toBeGreaterThan(15);
  });

  test('rudder steers the nose while taxiing', () => {
    const p = new Plane(flat);
    p.place(0, 0.4, 0, 0, 20, 0.2);
    settle(p, { rudder: 1 }, 100, 0.02, true);
    expect(Math.abs(p.yaw)).toBeGreaterThan(0.1);
  });

  test('nosewheel steering turns effectively at slow taxi speed', () => {
    const p = new Plane(flat);
    p.place(0, 0.4, 0, 0, 8, 0);
    const y0 = p.yaw;
    for (let i = 0; i < 100; i++) {
      p.update(0.02, { rudder: 1 });
      p.y = p.groundHeight() + 0.9;
      p.vy = 0;
    }
    expect(Math.abs(p.yaw - y0)).toBeGreaterThan(0.5);
  });

  test('rudder does not pivot the plane in place when parked', () => {
    const p = new Plane(flat);
    p.place(0, 0.4, 0, 0, 0, 0);
    for (let i = 0; i < 100; i++) {
      p.update(0.02, { rudder: 1 });
      p.y = p.groundHeight() + 0.9;
      p.vy = 0;
    }
    expect(Math.abs(p.yaw)).toBeLessThan(0.05);
  });
});

describe('Plane inertia and rate limits', () => {
  test('roll rate ramps in instead of snapping instantly', () => {
    const p = new Plane(flat);
    p.place(0, 400, 0, 0, 90, 0.7);
    p.update(0.02, { roll: 1 });
    const r0 = Math.abs(p.roll);
    for (let i = 0; i < 20; i++) p.update(0.02, { roll: 1 });
    const r1 = Math.abs(p.roll - r0);
    for (let i = 0; i < 40; i++) p.update(0.02, { roll: 1 });
    const r2 = Math.abs(p.roll - (r0 + r1));
    expect(r1).toBeLessThan(r2);
  });

  test('roll rate saturates at the control limit', () => {
    const p = new Plane(flat);
    p.place(0, 400, 0, 0, 90, 0.7);
    settle(p, { roll: 1 }, 100, 0.02, true);
    expect(Math.abs(p.qB)).toBeLessThanOrEqual(1.5 + 1e-9);
    expect(Math.abs(p.qB)).toBeGreaterThan(1);
  });

  test('gLoad rises through a pull-up and stays reported', () => {
    const p = new Plane(flat);
    p.place(0, 600, 0, 0, 100, 0.8);
    settle(p, {}, 100, 0.02, true);
    const g0 = p.gLoad;
    settle(p, { pitch: 1 }, 60, 0.02, true);
    expect(p.gLoad).toBeGreaterThan(g0 + 0.3);
    expect(p.gLoad).toBeGreaterThan(0);
  });

  test('peakG starts at 1, never trails gLoad and rises through a pull-up', () => {
    const p = new Plane(flat);
    expect(p.peakG).toBe(1);
    p.place(0, 600, 0, 0, 100, 0.8);
    expect(p.peakG).toBe(1);
    settle(p, { pitch: 1 }, 60, 0.02, true);
    expect(p.peakG).toBeGreaterThanOrEqual(p.gLoad);
    expect(p.peakG).toBeGreaterThan(1.2);
  });

  test('peakG decays toward gLoad in level flight', () => {
    const p = new Plane(flat);
    p.place(0, 600, 0, 0, 100, 0.8);
    settle(p, { pitch: 1 }, 60, 0.02, true);
    const peak = p.peakG;
    settle(p, {}, 400, 0.02, true);
    expect(p.peakG).toBeLessThan(peak);
    expect(p.peakG).toBeGreaterThanOrEqual(p.gLoad);
  });
});

describe('Plane wind gusts', () => {
  test('a vertical gust perturbs the angle of attack instead of bypassing the aero', () => {
    const p = new Plane(flat);
    p.place(0, 500, 0, 0, 80, 0.7);
    settle(p, {}, 100, 0.02, true);
    const alpha0 = p.alpha;
    p.wind = [0, -6, 0];
    settle(p, {}, 15, 0.02, true);
    expect(Math.abs(p.alpha - alpha0)).toBeGreaterThan(0.01);
  });

  test('a lateral gust kicks the nose via sideslip', () => {
    const p = new Plane(flat);
    p.place(0, 500, 0, 0, 80, 0.7);
    settle(p, {}, 100, 0.02, true);
    const beta0 = p.beta;
    p.wind = [8, 0, 0];
    settle(p, {}, 15, 0.02, true);
    expect(Math.abs(p.beta - beta0)).toBeGreaterThan(0.01);
  });
});

describe('Plane attitude assist', () => {
  function pitchDrift(assist: boolean) {
    const p = new Plane(flat);
    p.place(0, 600, 0, 0, 90, 0.8);
    p.assist = assist;
    settle(p, { pitch: 0.5 }, 80, 0.02, true);
    const held = p.pitch;
    settle(p, {}, 400, 0.02, true);
    return Math.abs(p.pitch - held);
  }

  test('assist trims toward the attitude held at stick release', () => {
    expect(pitchDrift(true)).toBeLessThan(pitchDrift(false));
    expect(pitchDrift(false)).toBeGreaterThan(0.02);
  });

  test('assist rolls the wings level on a neutral roll stick', () => {
    const p = new Plane(flat);
    p.place(0, 500, 0, 0, 80, 0.7);
    p.assist = true;
    settle(p, { roll: 0.5 }, 30, 0.02, true);
    const bank = p.roll;
    expect(Math.abs(bank)).toBeGreaterThan(0.1);
    settle(p, {}, 150, 0.02, true);
    expect(Math.abs(p.roll)).toBeLessThan(Math.abs(bank) - 0.05);
  });

  test('without assist the bank survives a neutral stick', () => {
    const p = new Plane(flat);
    p.place(0, 500, 0, 0, 80, 0.7);
    p.assist = false;
    settle(p, { roll: 0.5 }, 30, 0.02, true);
    const bank = p.roll;
    settle(p, {}, 150, 0.02, true);
    expect(Math.abs(p.roll)).toBeGreaterThan(Math.abs(bank) - 0.05);
  });
});
