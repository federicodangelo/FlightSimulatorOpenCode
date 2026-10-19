import { type GamepadType, gamepadType, mapGamepad, normalizeButtons } from '../core/input.ts';
import type { InputState } from '../core/types.ts';

export class KeyInput {
  public keys: Record<string, boolean> = {};

  public attach(press: (key: string, e: KeyboardEvent) => void): void {
    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      this.keys[k] = true;
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'tab'].includes(k))
        e.preventDefault();
      press(k, e);
    });
    window.addEventListener('keyup', (e) => {
      this.keys[e.key.toLowerCase()] = false;
    });
    window.addEventListener('blur', () => {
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
