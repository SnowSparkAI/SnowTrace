/** 学習済みモデルの視線ベクトル(カメラ座標系)を両目に適用する */
export interface Directed { dx: number; dy: number; yaw: number; pitch: number; conf: number; quality: number; source: string }
export function direction(w: number[], quality: number) {
  const len = Math.hypot(...w) || 1;
  return { dx: w[0] / len, dy: -w[1] / len, yaw: Math.atan2(w[0], w[2]) * 180 / Math.PI, pitch: Math.asin(Math.max(-1, Math.min(1, w[1] / len))) * 180 / Math.PI, conf: Math.max(0, w[2] / len) * quality };
}
export const applyGaze = <E extends Directed>(eyes: E[], v: number[]): E[] => eyes.map(e => ({ ...e, ...direction(v, e.quality), source: 'model' }));
