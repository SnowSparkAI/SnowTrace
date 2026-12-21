import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import { Kalman } from './kalman';
import { findPupil } from './pupil';
import { direction } from './apply';
import { resetGaze } from './gaze';

export interface Eye { x: number; y: number; size: number; dx: number; dy: number; yaw: number; pitch: number; conf: number; quality: number; pupil: boolean; source: string }

let model: FaceLandmarker | undefined, clock = 0;
let filters = make();
function make() { return [0, 1].map(() => [new Kalman(), new Kalman(), new Kalman()]); }
export const reset = () => { filters = make(); resetGaze(); };

export let head: { yaw: number; pitch: number } | null = null;
export async function load() {
  if (model) return;
  const files = await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm');
  model = await FaceLandmarker.createFromOptions(files, {
    baseOptions: { delegate: 'GPU', modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task' },
    runningMode: 'VIDEO', numFaces: 1, outputFacialTransformationMatrixes: true,
  });
}

const probe = document.createElement('canvas');
const pg = probe.getContext('2d', { willReadFrequently: true })!;
/** 元解像度のまま(拡大・縮小なし)目元を切り出し、瞳孔と白飛び率を調べる */
function analyzeRoi(v: HTMLCanvasElement, x: number, y: number, iris: number) {
  const n = Math.max(8, Math.ceil(iris * 2.5)), left = Math.round(x - n / 2), top = Math.round(y - n / 2);
  probe.width = probe.height = n;
  pg.drawImage(v, left, top, n, n, 0, 0, n, n);
  const d = pg.getImageData(0, 0, n, n).data;
  let white = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 720) white++;
  const p = findPupil(d, n, n, x - left, y - top, iris);
  return { glare: white / (n * n), pupil: p && { x: p.x + left, y: p.y + top } };
}
const clamp = (n: number) => Math.max(-1, Math.min(1, n));
const deg = 180 / Math.PI;

export type Box = [number, number, number, number];
/** 左右の目を独立に幾何推定する(閉眼時と顔がない時は返さない)。box はモデル入力用の顔の範囲 */
export function detect(v: HTMLCanvasElement, ms: number): { eyes: Eye[]; box: Box | null } {
  if (!model) return { eyes: [], box: null };
  const r = model.detectForVideo(v, (clock += 40));
  const lm = r.faceLandmarks[0], m = r.facialTransformationMatrixes[0]?.data;
  head = null;
  if (!lm || !m) return { eyes: [], box: null };
  head = { yaw: Math.atan2(m[8], m[10]) * deg, pitch: Math.asin(clamp(m[9])) * deg };
  const P = (i: number) => ({ x: lm[i].x * v.width, y: lm[i].y * v.height });
  const xs = lm.map(p => p.x * v.width), ys = lm.map(p => p.y * v.height);
  const x0 = Math.max(0, Math.min(...xs)), y0 = Math.max(0, Math.min(...ys));
  const bw = Math.min(v.width, Math.max(...xs)) - x0, bh = Math.min(v.height, Math.max(...ys)) - y0;
  const box: Box | null = bw >= 1 && bh >= 1 ? [Math.round(x0), Math.round(y0), Math.round(bw), Math.round(bh)] : null;
  const eyes = [[33, 133, 159, 145, 468, 469], [362, 263, 386, 374, 473, 474]].flatMap(([a, b, t, d, c, rim], n) => {
    const A = P(a), B = P(b), I = P(c), size = Math.hypot(B.x - A.x, B.y - A.y) || 1;
    const open = Math.hypot(P(t).x - P(d).x, P(t).y - P(d).y) / size;
    if (open < 0.15) return [];
    const ux = (B.x - A.x) / size, uy = (B.y - A.y) / size;
    const R = P(rim), radius = Math.hypot(R.x - I.x, R.y - I.y);
    const roi = analyzeRoi(v, I.x, I.y, radius);
    const E = roi.pupil ? { x: (I.x + roi.pupil.x) / 2, y: (I.y + roi.pupil.y) / 2 } : I;
    const cx = E.x - (A.x + B.x) / 2, cy = E.y - (A.y + B.y) / 2;
    // 顔座標系での眼球の回転角を求め、頭部の回転行列でカメラ座標系へ
    const ey = Math.asin(clamp(2.2 * (cx * ux + cy * uy) / size));
    const ep = Math.asin(clamp(-3 * (cy * ux - cx * uy) / size));
    const l = [Math.sin(ey) * Math.cos(ep), Math.sin(ep), Math.cos(ey) * Math.cos(ep)];
    const w = [0, 1, 2].map(k => filters[n][k].next(m[k] * l[0] + m[4 + k] * l[1] + m[8 + k] * l[2], ms));
    const quality = Math.min(1, open / 0.25) * Math.max(0, 1 - 4 * roi.glare);
    return [{ x: I.x, y: I.y, size, ...direction(w, quality), quality, pupil: !!roi.pupil, source: 'geometry' }];
  });
  return { eyes, box };
}
