import { describe, expect, test } from 'bun:test';
import {
  deadzone,
  expo,
  GP_LABELS,
  gamepadType,
  KeyAxisRamp,
  mapGamepad,
  mapKeys,
  mapTouch,
  normalizeButtons,
  shape,
  touchZone,
} from '../src/core/input.ts';

describe('mapKeys', () => {
  test('arrow up pitches up by default', () => {
    expect(mapKeys({ arrowup: true }, false).pitch).toBe(1);
  });

  test('invertY flips pitch', () => {
    expect(mapKeys({ arrowup: true }, true).pitch).toBe(-1);
    expect(mapKeys({ arrowdown: true }, true).pitch).toBe(1);
  });

  test('arrowdown pitches down', () => {
    expect(mapKeys({ arrowdown: true }, false).pitch).toBe(-1);
  });

  test('left and right roll', () => {
    expect(mapKeys({ arrowright: true }, false).roll).toBe(1);
    expect(mapKeys({ arrowleft: true }, false).roll).toBe(-1);
    expect(mapKeys({}, false).roll).toBe(0);
  });

  test('a and d rudder', () => {
    expect(mapKeys({ d: true }, false).rudder).toBe(1);
    expect(mapKeys({ a: true }, false).rudder).toBe(-1);
  });

  test('w and s throttle flags', () => {
    const inp = mapKeys({ w: true, s: true }, false);
    expect(inp.throttleUp).toBe(true);
    expect(inp.throttleDown).toBe(true);
  });

  test('no keys means neutral input', () => {
    const inp = mapKeys({}, false);
    expect(inp.pitch).toBe(0);
    expect(inp.roll).toBe(0);
    expect(inp.rudder).toBe(0);
    expect(inp.throttleUp).toBe(false);
    expect(inp.throttleDown).toBe(false);
  });

  test('shift + arrows trim instead of pitching', () => {
    const inp = mapKeys({ shift: true, arrowup: true }, false);
    expect(inp.pitch).toBe(0);
    expect(inp.trimUp).toBe(true);
    expect(inp.trimDown).toBe(false);
    const d = mapKeys({ shift: true, arrowdown: true }, false);
    expect(d.trimDown).toBe(true);
  });

  test('b sets wheel brakes', () => {
    expect(mapKeys({ b: true }, false).brake).toBe(true);
    expect(mapKeys({}, false).brake).toBe(false);
  });
});

describe('mapGamepad', () => {
  test('left stick pitches and rolls, stick up noses up by default', () => {
    const inp = mapGamepad([0, -1, 0, 0], [], false);
    expect(inp.pitch).toBeCloseTo(1);
    expect(inp.roll).toBe(0);
    const inv = mapGamepad([0, -1, 0, 0], [], true);
    expect(inv.pitch).toBeCloseTo(-1);
    const right = mapGamepad([1, 0, 0, 0], [], false);
    expect(right.roll).toBeCloseTo(1);
  });

  test('right stick x axis is rudder', () => {
    const inp = mapGamepad([0, 0, 1, 0], [], false);
    expect(inp.rudder).toBeCloseTo(1);
    expect(inp.pitch).toBeCloseTo(0);
  });

  test('triggers drive throttle flags', () => {
    const up = mapGamepad([0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 1], false);
    expect(up.throttleUp).toBe(true);
    expect(up.throttleDown).toBe(false);
    const down = mapGamepad([0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 1, 0], false);
    expect(down.throttleDown).toBe(true);
  });

  test('shoulder buttons trim, Y brakes', () => {
    const inp = mapGamepad([0, 0, 0, 0], [0, 0, 0, 1, 1, 1, 0, 0], false);
    expect(inp.brake).toBe(true);
    expect(inp.trimDown).toBe(true);
    expect(inp.trimUp).toBe(true);
  });

  test('deadzone ignores small stick deflection', () => {
    const inp = mapGamepad([0.1, -0.1, 0.05, 0], [], false);
    expect(inp.pitch).toBeCloseTo(0);
    expect(inp.roll).toBeCloseTo(0);
    expect(inp.rudder).toBeCloseTo(0);
  });
});

describe('deadzone', () => {
  test('rescales past the threshold and clamps to unit range', () => {
    expect(deadzone(0.05)).toBe(0);
    expect(deadzone(0.12)).toBe(0);
    expect(deadzone(1)).toBe(1);
    expect(deadzone(-1)).toBe(-1);
    expect(deadzone(0.56)).toBeCloseTo(0.5);
  });
});

describe('gamepadType', () => {
  test('detects xbox pads by name', () => {
    expect(gamepadType('Xbox Wireless Controller')).toBe('xbox');
    expect(gamepadType('Xbox 360 Controller (XInput STANDARD GAMEPAD)')).toBe('xbox');
  });

  test('detects playstation pads by name', () => {
    expect(gamepadType('Wireless Controller')).toBe('ps');
    expect(gamepadType('DualSense Wireless Controller')).toBe('ps');
    expect(gamepadType('Sony Interactive Entertainment Wireless Controller')).toBe('ps');
  });

  test('vendor/product hex wins over ambiguous names', () => {
    expect(gamepadType('Wireless Controller (vendor-0x045e product-0x02ea)')).toBe('xbox');
    expect(gamepadType('Gamepad (vendor-0x054c product-0x09cc)')).toBe('ps');
  });

  test('bare vendor ids without 0x prefix are detected', () => {
    expect(gamepadType('Wireless Controller (vendor-054c&product-09cc)')).toBe('ps');
    expect(gamepadType('Xbox One Controller (vendor-045e&product-02fd)')).toBe('xbox');
    expect(gamepadType('Pro Controller (057e-2009)')).toBe('generic');
  });

  test('unknown pads fall back to generic', () => {
    expect(gamepadType('Some Random Joystick')).toBe('generic');
    expect(gamepadType('')).toBe('generic');
  });

  test('every type has full button labels', () => {
    for (const t of ['xbox', 'ps', 'generic'] as const) {
      const l = GP_LABELS[t];
      for (const v of Object.values(l)) expect(v.length).toBeGreaterThan(0);
    }
    expect(GP_LABELS.ps.lt).toBe('L2');
    expect(GP_LABELS.xbox.lt).toBe('LT');
  });
});

describe('normalizeButtons', () => {
  test('standard mapping passes through untouched', () => {
    const raw = [0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0];
    expect(normalizeButtons(raw, 'standard', 'xbox')).toEqual(raw);
  });

  test('non-standard xbox/ps pads shift 1-based buttons down one slot', () => {
    const raw = [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0];
    const out = normalizeButtons(raw, '', 'xbox');
    expect(out[3]).toBe(1);
    expect(out[9]).toBe(1);
    expect(out.length).toBe(raw.length - 1);
    expect(normalizeButtons(raw, '', 'ps')).toEqual(out);
  });

  test('generic non-standard pads are left alone', () => {
    const raw = [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0];
    expect(normalizeButtons(raw, '', 'generic')).toEqual(raw);
  });
});

describe('mapTouch', () => {
  test('stick drag up noses up by default, down pitches down', () => {
    const up = mapTouch(0, -1, null, false);
    expect(up.pitch).toBeCloseTo(1);
    const down = mapTouch(0, 1, null, false);
    expect(down.pitch).toBeCloseTo(-1);
    const inv = mapTouch(0, -1, null, true);
    expect(inv.pitch).toBeCloseTo(-1);
  });

  test('stick drag sideways rolls', () => {
    const inp = mapTouch(1, 0, null, false);
    expect(inp.roll).toBeCloseTo(1);
    expect(inp.pitch).toBeCloseTo(0);
  });

  test('throttle slider becomes an absolute throttleHold, clamped', () => {
    const half = mapTouch(0, 0, 0.5, false);
    expect(half.throttleHold).toBeCloseTo(0.5);
    const over = mapTouch(0, 0, 1.4, false);
    expect(over.throttleHold).toBe(1);
    const none = mapTouch(0, 0, null, false);
    expect(none.throttleHold).toBeUndefined();
  });

  test('stick deflection inside the deadzone is ignored', () => {
    const inp = mapTouch(0.1, -0.05, 0.3, false);
    expect(inp.pitch).toBeCloseTo(0);
    expect(inp.roll).toBeCloseTo(0);
    expect(inp.throttleHold).toBeCloseTo(0.3);
  });
});

describe('expo response curve', () => {
  test('endpoints are preserved', () => {
    expect(expo(0)).toBeCloseTo(0);
    expect(expo(1)).toBeCloseTo(1);
    expect(expo(-1)).toBeCloseTo(-1);
  });

  test('mid-range deflection is softened', () => {
    expect(Math.abs(expo(0.5))).toBeLessThan(0.5);
    expect(Math.abs(expo(0.5))).toBeGreaterThan(0);
    expect(expo(-0.5)).toBeLessThan(0);
  });

  test('shape zeroes the deadzone and bounds the output', () => {
    expect(shape(0.1)).toBe(0);
    expect(shape(-0.1)).toBe(0);
    expect(shape(1)).toBeCloseTo(1);
    for (let i = -20; i <= 20; i++) {
      const s = shape(i / 20);
      expect(Math.abs(s)).toBeLessThanOrEqual(1);
    }
  });
});

describe('KeyAxisRamp', () => {
  test('deflection ramps in instead of snapping to full', () => {
    const ramp = new KeyAxisRamp();
    const first = ramp.sample(1, 1 / 60);
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(0.1);
    let last = 0;
    for (let i = 0; i < 180; i++) last = ramp.sample(1, 1 / 60);
    expect(last).toBeCloseTo(1);
  });

  test('returning to center is quicker than building deflection', () => {
    const up = new KeyAxisRamp();
    let upFrames = 0;
    while (up.value < 0.95 && upFrames < 1000) {
      up.sample(1, 1 / 60);
      upFrames++;
    }
    const down = new KeyAxisRamp();
    down.value = 1;
    let downFrames = 0;
    while (down.value > 0.05 && downFrames < 1000) {
      down.sample(0, 1 / 60);
      downFrames++;
    }
    expect(downFrames).toBeLessThan(upFrames);
  });

  test('reset returns the axis to center', () => {
    const ramp = new KeyAxisRamp();
    ramp.sample(-1, 0.5);
    ramp.reset();
    expect(ramp.value).toBe(0);
  });
});

describe('gamepad response curve', () => {
  test('full deflection still passes through at unity', () => {
    const inp = mapGamepad([0, -1, 0], [], false);
    expect(inp.pitch).toBeCloseTo(1);
    expect(shape(0)).toBe(0);
  });

  test('mid-range stick deflection is softened', () => {
    const inp = mapGamepad([0.5, 0, 0], [], false);
    expect(inp.roll!).toBeLessThan(0.5);
    expect(inp.roll!).toBeGreaterThan(0);
  });
});

describe('touchZone', () => {
  test('the left half owns the virtual stick, the right half the throttle', () => {
    expect(touchZone(100, 800, false, false)).toBe('stick');
    expect(touchZone(700, 800, false, false)).toBe('throttle');
  });

  test('a stray second finger on the stick side cannot grab the throttle', () => {
    expect(touchZone(120, 800, true, false)).toBeNull();
    expect(touchZone(399, 800, true, false)).toBeNull();
  });

  test('a second finger on the throttle side cannot steal the stick', () => {
    expect(touchZone(500, 800, false, true)).toBeNull();
    expect(touchZone(401, 800, false, true)).toBeNull();
  });

  test('both controls taken means no touch claims anything', () => {
    expect(touchZone(10, 800, true, true)).toBeNull();
    expect(touchZone(790, 800, true, true)).toBeNull();
  });

  test('the exact half-way line belongs to the throttle side', () => {
    expect(touchZone(400, 800, false, false)).toBe('throttle');
  });
});
