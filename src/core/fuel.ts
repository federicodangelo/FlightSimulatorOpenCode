export const FUEL_CAP = 1200;
export const FUEL_IDLE = 0.05;
export const FUEL_MAX = 0.25;
export const REFUEL_RATE = 5;

export class Fuel {
  public cap: number;
  public level: number;

  constructor(cap = FUEL_CAP) {
    this.cap = cap;
    this.level = cap;
  }

  public update(dt: number, throttle: number): void {
    this.level = Math.max(0, this.level - (FUEL_IDLE + throttle * FUEL_MAX) * dt);
  }

  public refuel(dt: number): void {
    this.level = Math.min(this.cap, this.level + REFUEL_RATE * dt);
  }

  public percent(): number {
    return this.level / this.cap;
  }

  public empty(): boolean {
    return this.level <= 0;
  }

  public endurance(throttle = 0.7): number {
    return this.level / (FUEL_IDLE + throttle * FUEL_MAX);
  }
}
