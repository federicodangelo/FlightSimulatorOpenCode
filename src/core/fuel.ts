export const FUEL_CAP = 1200;
export const FUEL_IDLE = 0.05;
export const FUEL_MAX = 0.25;

export class Fuel {
  cap: number;
  level: number;

  constructor(cap = FUEL_CAP) {
    this.cap = cap;
    this.level = cap;
  }

  update(dt: number, throttle: number): void {
    this.level = Math.max(0, this.level - (FUEL_IDLE + throttle * FUEL_MAX) * dt);
  }

  refuel(dt: number): void {
    this.level = Math.min(this.cap, this.level + 5 * dt);
  }

  percent(): number {
    return this.level / this.cap;
  }

  empty(): boolean {
    return this.level <= 0;
  }

  endurance(throttle = 0.7): number {
    return this.level / (FUEL_IDLE + throttle * FUEL_MAX);
  }
}
