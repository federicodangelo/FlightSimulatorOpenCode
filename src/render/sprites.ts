export function makePuffSprites(): HTMLCanvasElement[] {
  const sprites: HTMLCanvasElement[] = [];
  for (let i = 0; i < 3; i++) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d')!;
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    const a = 0.92 - i * 0.08;
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(0.55, `rgba(250,252,255,${a * 0.6})`);
    g.addColorStop(1, 'rgba(245,250,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    sprites.push(c);
  }
  return sprites;
}

export function makeFireSprite(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,235,160,0.95)');
  g.addColorStop(0.35, 'rgba(255,140,50,0.7)');
  g.addColorStop(0.7, 'rgba(170,55,20,0.32)');
  g.addColorStop(1, 'rgba(110,30,10,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  return c;
}
