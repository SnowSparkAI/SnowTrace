import type { Eye } from './detector';

/** 視線ラインと左下の目元拡大だけを描く */
export function draw(c: HTMLCanvasElement, v: HTMLCanvasElement, eyes: Eye[]) {
  const g = c.getContext('2d')!;
  if (c.width !== v.width || c.height !== v.height) { c.width = v.width; c.height = v.height; }
  g.drawImage(v, 0, 0);
  g.save();
  g.strokeStyle = '#8ff'; g.shadowColor = '#8ff'; g.shadowBlur = 8; g.lineWidth = Math.max(1.5, c.width / 800);
  for (const e of eyes) {
    if (e.conf < 0.35) continue;
    g.globalAlpha = Math.min(1, e.conf * 1.3);
    g.beginPath(); g.moveTo(e.x, e.y); g.lineTo(e.x + e.dx * e.size * 7, e.y + e.dy * e.size * 7); g.stroke();
  }
  g.restore();
  const w = c.width * 0.18, h = w * 0.55;
  [...eyes].sort((a, b) => a.x - b.x).forEach((e, i) => {
    const x = 16 + i * (w + 8), y = c.height - h - 16, sw = e.size * 1.5;
    g.drawImage(v, e.x - sw / 2, e.y - sw * 0.275, sw, sw * 0.55, x, y, w, h);
    g.strokeStyle = '#fff'; g.lineWidth = 1; g.strokeRect(x, y, w, h);
  });
}
