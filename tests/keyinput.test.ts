import { describe, expect, test } from 'bun:test';
import { KeyInput } from '../src/platform/input.ts';

// KeyInput.attach() registers on an injectable target so the handler can be
// driven with plain Events instead of a real window (Bun has no DOM).
function wiring(): {
  keys: KeyInput;
  press: string[];
  fire: (key: string, repeat: boolean) => void;
  send: (type: string, key: string, repeat?: boolean) => void;
} {
  const target = new EventTarget();
  const keys = new KeyInput();
  const press: string[] = [];
  keys.attach((k) => press.push(k), target);
  const send = (type: string, key: string, repeat = false): void => {
    const ev = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'key', { value: key });
    Object.defineProperty(ev, 'repeat', { value: repeat });
    target.dispatchEvent(ev);
  };
  return { keys, press, fire: (key, repeat) => send('keydown', key, repeat), send };
}

describe('KeyInput press handling', () => {
  test('a keydown auto-repeat does not re-fire the one-shot press handler', () => {
    const w = wiring();
    w.fire('g', false);
    w.fire('g', true);
    w.fire('g', true);
    expect(w.press).toEqual(['g']);
    // Held-key state is what drives continuous actions, so it must stay set.
    expect(w.keys.keys.g).toBe(true);
  });

  test('keyup clears the held state on the injected target', () => {
    const w = wiring();
    w.fire('g', false);
    w.send('keyup', 'g');
    expect(w.keys.keys.g).toBe(false);
  });

  test('separate presses of the same key each fire once', () => {
    const w = wiring();
    w.fire('d', false);
    w.send('keyup', 'd');
    w.fire('d', false);
    expect(w.press).toEqual(['d', 'd']);
  });

  test('the handler receives the original event object', () => {
    const target = new EventTarget();
    const keys = new KeyInput();
    let seen: Event | null = null;
    keys.attach((_k, e) => (seen = e), target);
    const ev = new Event('keydown', { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'key', { value: 'f' });
    Object.defineProperty(ev, 'repeat', { value: false });
    target.dispatchEvent(ev);
    expect(seen).toBe(ev);
  });
});
