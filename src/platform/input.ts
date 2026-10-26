import { type GamepadType, gamepadType, mapGamepad, normalizeButtons } from '../core/input.ts';
import type { InputState } from '../core/types.ts';

export class KeyInput {
  public keys: Record<string, boolean> = {};

  public attach(
    press: (key: string, e: KeyboardEvent) => void,
    target: EventTarget = window,
  ): void {
    target.addEventListener('keydown', (e) => {
      const ev = e as KeyboardEvent;
      const k = ev.key.toLowerCase();
      this.keys[k] = true;
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'tab'].includes(k))
        ev.preventDefault();
      // Held keys only refresh the key map: the OS repeats keydowns, and every
      // press handler here is a toggle (gear, flaps, direct-to, view, pause),
      // so a long press would flip it at the repeat rate.
      if (!ev.repeat) press(k, ev);
    });
    target.addEventListener('keyup', (e) => {
      this.keys[(e as KeyboardEvent).key.toLowerCase()] = false;
    });
    target.addEventListener('blur', () => {
      this.keys = {};
    });
  }
}

export interface GamepadFrame {
  state: InputState | null;
  pressed: number[];
  type: GamepadType;
}

export class GamepadInput {
  private prev: number[] = [];

  public poll(invertY: boolean): GamepadFrame {
    const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()) : [];
    const gp = pads.find((p) => p != null);
    if (!gp) {
      this.prev = [];
      return { state: null, pressed: [], type: 'generic' };
    }
    const type = gamepadType(gp.id);
    const raw = gp.buttons.map((b) => (typeof b.value === 'number' ? b.value : b.pressed ? 1 : 0));
    const vals = normalizeButtons(raw, gp.mapping, type);
    const pressed: number[] = [];
    for (let i = 0; i < vals.length; i++) {
      if (vals[i] > 0.5 && (this.prev[i] ?? 0) <= 0.5) pressed.push(i);
    }
    this.prev = vals;
    return {
      state: mapGamepad(Array.from(gp.axes), vals, invertY),
      pressed,
      type,
    };
  }
}
