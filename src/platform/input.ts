export class KeyInput {
  keys: Record<string, boolean> = {};

  attach(press: (key: string, e: KeyboardEvent) => void): void {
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
