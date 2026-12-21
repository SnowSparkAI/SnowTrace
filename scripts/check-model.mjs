import * as ort from 'onnxruntime-web';
import { readFile } from 'node:fs/promises';
ort.env.wasm.numThreads = 1;
const s = await ort.InferenceSession.create(await readFile('public/models/resnet18_gaze.onnx'));
const x = new ort.Tensor('float32', new Float32Array(3 * 448 * 448), [1, 3, 448, 448]);
const t = performance.now();
const out = await s.run({ [s.inputNames[0]]: x });
console.log(s.inputNames, s.outputNames.map(n => [n, out[n].dims]), `${Math.round(performance.now() - t)}ms`);
