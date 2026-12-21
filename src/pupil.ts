/** 虹彩内の暗部の重心を瞳孔とみなす。判別できなければ null (虹彩中心を使う) */
export function findPupil(rgba: Uint8ClampedArray, w: number, h: number, cx: number, cy: number, iris: number) {
  if (iris < 6) return null; // 解像度不足
  const px: [number, number, number][] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (Math.hypot(x - cx, y - cy) > iris * 0.8) continue;
    const i = (y * w + x) * 4;
    px.push([x, y, 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]]);
  }
  if (px.length < 30) return null;
  const sorted = px.map(p => p[2]).sort((a, b) => a - b);
  const limit = sorted[Math.floor(px.length * 0.12)], median = sorted[px.length >> 1];
  if (median - limit < 12) return null; // コントラスト不足
  const dark = px.filter(p => p[2] <= limit);
  const x = dark.reduce((s, p) => s + p[0], 0) / dark.length;
  const y = dark.reduce((s, p) => s + p[1], 0) / dark.length;
  return Math.hypot(x - cx, y - cy) < iris * 0.35 ? { x, y } : null;
}
