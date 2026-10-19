import { describe, expect, test } from 'bun:test';
import { mapKeys } from '../src/core/input.ts';
import {
  actionForKey,
  DEFAULT_KEYMAP,
  defaultKeymap,
  KEY_ACTIONS,
  parseKeymap,
  rebind,
  serializeKeymap,
} from '../src/core/keymap.ts';

describe('defaultKeymap', () => {
  test('matches the shipped defaults and is a deep copy', () => {
    const m = defaultKeymap();
    expect(m.pitchUp).toEqual(['arrowup']);
    m.pitchUp.push('q');
    expect(DEFAULT_KEYMAP.pitchUp).toEqual(['arrowup']);
  });

  test('every action has at least one default key', () => {
    for (const a of KEY_ACTIONS) expect(DEFAULT_KEYMAP[a].length).toBeGreaterThan(0);
  });
});

describe('parseKeymap', () => {
  test('null yields defaults', () => {
    expect(parseKeymap(null)).toEqual(defaultKeymap());
  });

  test('invalid json yields defaults', () => {
    expect(parseKeymap('{oops')).toEqual(defaultKeymap());
  });

  test('partial maps override only listed actions and lowercase keys', () => {
    const m = parseKeymap(JSON.stringify({ pitchUp: ['KEY_W'], brake: ['x'] }));
    expect(m.pitchUp).toEqual(['key_w']);
    expect(m.brake).toEqual(['x']);
    expect(m.rollLeft).toEqual(['arrowleft']);
  });

  test('malformed entries fall back to the default for that action', () => {
    const m = parseKeymap(JSON.stringify({ pitchUp: [], rollLeft: 'arrowleft', rudderLeft: [1] }));
    expect(m.pitchUp).toEqual(['arrowup']);
    expect(m.rollLeft).toEqual(['arrowleft']);
    expect(m.rudderLeft).toEqual(['a']);
  });
});

describe('rebind', () => {
  test('adds the key and removes it from other actions', () => {
    const m = defaultKeymap();
    rebind(m, 'pitchUp', 'i');
    expect(m.pitchUp).toContain('i');
    rebind(m, 'pitchDown', 'I');
    expect(m.pitchDown).toContain('i');
    expect(m.pitchUp).not.toContain('i');
  });

  test('round-trips through serialize and parse', () => {
    const m = defaultKeymap();
    rebind(m, 'throttleUp', 'q');
    expect(parseKeymap(serializeKeymap(m))).toEqual(m);
  });
});

describe('actionForKey', () => {
  test('maps default one-shot keys to their actions', () => {
    const m = defaultKeymap();
    expect(actionForKey(m, 'r')).toBe('restart');
    expect(actionForKey(m, 'tab')).toBe('directTo');
    expect(actionForKey(m, 'g')).toBe('gear');
    expect(actionForKey(m, 'f')).toBe('flaps');
    expect(actionForKey(m, 't')).toBe('trimReset');
    expect(actionForKey(m, 'c')).toBe('view');
  });

  test('follows rebound keys and unmapped keys return null', () => {
    const m = defaultKeymap();
    rebind(m, 'gear', 'j');
    rebind(m, 'rudderLeft', 'g');
    expect(actionForKey(m, 'j')).toBe('gear');
    expect(actionForKey(m, 'g')).toBe('rudderLeft');
    expect(actionForKey(m, 'escape')).toBeNull();
  });
});

describe('mapKeys with a custom keymap', () => {
  test('uses rebound keys instead of the defaults', () => {
    const m = defaultKeymap();
    m.pitchUp = ['i'];
    expect(mapKeys({ i: true }, false, m).pitch).toBe(1);
    expect(mapKeys({ arrowup: true }, false, m).pitch).toBe(0);
  });

  test('rebound trim and brake keys drive the mapped flags', () => {
    const m = defaultKeymap();
    m.trimUp = ['e'];
    m.brake = ['k'];
    const inp = mapKeys({ e: true, k: true }, false, m);
    expect(inp.trimUp).toBe(true);
    expect(inp.brake).toBe(true);
    expect(inp.pitch).toBe(0);
  });
});
