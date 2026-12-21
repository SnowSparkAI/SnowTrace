import * as ort from 'onnxruntime-web/webgpu';
import { decode } from './decode';

ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/';
const canvas = new OffscreenCanvas(448, 448);
const g = canvas.getContext('2d', { willReadFrequently: true })!;
let provider = 'webgpu', gpu = 'unknown';
let session: Promise<ort.InferenceSession> | undefined;

async function create(url: string) {
  try {
    const info = (await (navigator as any).gpu?.requestAdapter())?.info;
    if (info) gpu = [info.vendor, info.architecture, info.description].filter(Boolean).join(' ');
    return await ort.InferenceSession.create(url, { executionProviders: ['webgpu'] });
  }
  catch { provider = 'wasm'; return ort.InferenceSession.create(url, { executionProviders: ['wasm'] }); }
}

self.onmessage = async ({ data }: MessageEvent<{ bitmap: ImageBitmap; grabT: number; captureT: number; url: string; id: number; epoch: number }>) => {
  const { bitmap, url, id, grabT, captureT, epoch } = data;
  try {
    const s = await (session ??= create(url));
    const start = performance.now();
    g.drawImage(bitmap, 0, 0, 448, 448); bitmap.close();
    const p = g.getImageData(0, 0, 448, 448).data, n = 448 * 448, x = new Float32Array(3 * n);
    const mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225];
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) x[k * n + i] = (p[i * 4 + k] / 255 - mean[k]) / std[k];
    const out = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, 448, 448]) });
    const [yaw, pitch] = s.outputNames.map(name => decode(out[name].data as Float32Array));
    self.postMessage({ id, grabT, captureT, epoch, yaw, pitch, ms: performance.now() - start, provider, gpu });
  } catch (e) {
    session = undefined; // 次回は作り直す
    self.postMessage({ id, epoch, error: String(e) });
  }
};
