const COMBO_WINDOW_S = 12;
const COMBO_MAX = 9;

export class Scoring {
  public score = 0;
  public combo = 0;
  public comboTimer = 0;
  public newBest = false;
  public best: number;

  constructor(best = 0) {
    this.best = best;
  }

  public reset(): void {
    this.score = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.newBest = false;
  }

  public addRing(pts: number): void {
    this.comboTimer = COMBO_WINDOW_S;
    this.combo = Math.min(this.combo + 1, COMBO_MAX);
    this.score += this.combo * pts;
  }

  public addBonus(pts: number): void {
    this.score += pts;
  }

  public update(dt: number): void {
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }
  }

  public checkBest(): boolean {
    if (this.score > this.best) {
      this.best = this.score;
      this.newBest = true;
      return true;
    }
    this.newBest = false;
    return false;
  }
}
