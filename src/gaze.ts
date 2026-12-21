import { Kalman } from './kalman';
import { log, push } from './validation';
import type { Result, Stamp } from './sync';

const worker = new Worker(new URL('./gaze.worker.ts', import.meta.url), { type: 'module' });
const url = new URL('models/resnet18_gaze.onnx', location.href).href;
let busy = false, failed = false, errorsInRow = 0, epoch = 0;
let forced = false;
/** 検証用: モデルを止めて幾何推定へ切り替える */
export const forceGeometry = (on: boolean) => { forced = on; };
const deg = 180 / Math.PI;
let filters = [new Kalman(), new Kalman(), new Kalman()];
let onResult: (r: Result) => void = () => {};
let onFail: (id: number) => void = () => {};
export function listen(result: typeof onResult, fail: typeof onFail) { onResult = result; onFail = fail; }

/** epoch を進めることで、停止前に送った推論の結果は無視される */
export const resetGaze = () => { epoch++; failed = false; errorsInRow = 0; filters = [new Kalman(), new Kalman(), new Kalman()]; };
export const gazeError = () => failed;
export const modelActive = () => !forced && !failed;

worker.onmessage = ({ data }) => {
  busy = false;
  if (data.epoch !== epoch) return;
  if (data.error) { push(log.errors, data.error); failed = ++errorsInRow >= 3; console.error(data.error); onFail(data.id); return; }
  const { yaw, pitch, id, grabT, captureT, ms, provider, gpu } = data;
  const doneT = performance.now();
  errorsInRow = 0; log.ok++; log.provider = provider; log.gpu = gpu;
  if (forced) { onFail(id); return; }
  const raw = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
  const v = raw.map((z, i) => filters[i].next(z, grabT));
  const [x, y, z] = v, len = Math.hypot(x, y, z) || 1;
  push(log.inferences, { scenario: log.scenario, sourceFrame: id, captureT, inferDoneT: doneT, rawYaw: yaw * deg, rawPitch: pitch * deg,
    yaw: Math.atan2(raw[0], raw[2]) * deg, pitch: Math.asin(raw[1]) * deg,
    filteredYaw: Math.atan2(x, z) * deg, filteredPitch: Math.asin(y / len) * deg, inferMs: ms, roundTripMs: doneT - grabT });
  onResult({ id, grabT, captureT, doneT, v });
};
worker.onerror = e => { busy = false; failed = true; push(log.errors, 'worker: ' + e.message); };

/** 推論が空いていれば、固定済みフレームの顔を切り出して送る。IDと時刻はこの時点の値を使う */
export function requestGaze(image: HTMLCanvasElement, box: [number, number, number, number], { id, grabT, captureT }: Stamp): boolean {
  if (!modelActive()) return false;
  if (busy) { log.skippedBusy++; return false; }
  busy = true;
  const sent = epoch;
  createImageBitmap(image, ...box).then(
    bitmap => worker.postMessage({ bitmap, url, id, grabT, captureT, epoch: sent }, [bitmap]),
    e => { busy = false; if (sent === epoch) { push(log.errors, 'bitmap: ' + e); onFail(id); } });
  return true;
}
