export class Scoring {
  score = 0;
  combo = 0;
  comboTimer = 0;
  newBest = false;
  best: number;

  constructor(best = 0) {
    this.best = best;
  }

  reset(): void {
    this.score = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.newBest = false;
  }

  addRing(pts: number): void {
    this.comboTimer = 12;
    this.combo = Math.min(this.combo + 1, 9);
    this.score += this.combo * pts;
  }

  addBonus(pts: number): void {
    this.score += pts;
  }

  update(dt: number): void {
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }
  }

  checkBest(): boolean {
    if (this.score > this.best) {
      this.best = this.score;
      this.newBest = true;
      return true;
    }
    this.newBest = false;
    return false;
  }
}
