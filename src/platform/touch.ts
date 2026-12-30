import { touchZone } from '../core/input.ts';
import { clamp } from '../core/noise.ts';

export interface TouchState {
  active: boolean;
  stickOn: boolean;
  stickX: number;
  stickY: number;
  stickCx: number;
  stickCy: number;
  throttle: number | null;
  throttleY: number;
}

export class TouchInput {
  public state: TouchState = {
    active: false,
    stickOn: false,
    stickX: 0,
    stickY: 0,
    stickCx: 0,
    stickCy: 0,
    throttle: null,
    throttleY: 0,
  };
  private stickId = -1;
  private thrId = -1;
  private ox = 0;
  private oy = 0;

  public attach(cv: HTMLCanvasElement, capture: () => boolean): void {
    cv.style.touchAction = 'none';
    const h = (e: TouchEvent) => {
      if (capture()) e.preventDefault();
      this.handle(e);
    };
    cv.addEventListener('touchstart', h, { passive: false });
    cv.addEventListener('touchmove', h, { passive: false });
    cv.addEventListener('touchend', h, { passive: false });
    cv.addEventListener('touchcancel', h, { passive: false });
  }

  public reset(): void {
    this.stickId = -1;
    this.thrId = -1;
    const s = this.state;
    s.active = false;
    s.stickOn = false;
    s.stickX = 0;
    s.stickY = 0;
    s.throttle = null;
  }

  private handle(e: TouchEvent): void {
    // The caller decides whether a touch is swallowed: with a menu up the
    // capture() gate at attach time leaves the event to the browser, and an
    // unconditional preventDefault here would undo that every time.
    const w = window.innerWidth;
    const h = window.innerHeight;
    const s = this.state;
    const ids = new Set<number>();
    for (let i = 0; i < e.touches.length; i++) ids.add(e.touches[i].identifier);
    if (this.stickId >= 0 && !ids.has(this.stickId)) {
      this.stickId = -1;
      s.stickOn = false;
      s.stickX = 0;
      s.stickY = 0;
    }
    if (this.thrId >= 0 && !ids.has(this.thrId)) {
      this.thrId = -1;
      s.throttle = null;
    }
    for (let i = 0; i < e.touches.length; i++) {
      const t = e.touches[i];
      if (t.identifier === this.stickId) {
        s.stickX = clamp((t.clientX - this.ox) / 60, -1, 1);
        s.stickY = clamp((t.clientY - this.oy) / 60, -1, 1);
        s.stickCx = this.ox;
        s.stickCy = this.oy;
      } else if (t.identifier === this.thrId) {
        s.throttle = clamp(1 - t.clientY / h, 0, 1);
        s.throttleY = t.clientY;
      } else {
        const zone = touchZone(t.clientX, w, this.stickId >= 0, this.thrId >= 0);
        if (zone === 'stick') {
          this.stickId = t.identifier;
          this.ox = t.clientX;
          this.oy = t.clientY;
          s.stickOn = true;
          s.stickX = 0;
          s.stickY = 0;
          s.stickCx = this.ox;
          s.stickCy = this.oy;
        } else if (zone === 'throttle') {
          this.thrId = t.identifier;
          s.throttle = clamp(1 - t.clientY / h, 0, 1);
          s.throttleY = t.clientY;
        }
      }
    }
    s.active = this.stickId >= 0 || this.thrId >= 0;
  }
}
