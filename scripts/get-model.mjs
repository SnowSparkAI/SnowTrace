// MobileGaze ResNet-18 (Gaze360学習: 非商用の研究用途に限定)
import { writeFile, mkdir } from 'node:fs/promises';
const r = await fetch('https://github.com/yakhyo/gaze-estimation/releases/download/weights/resnet18_gaze.onnx');
if (!r.ok) throw new Error('download failed: ' + r.status);
await mkdir('public/models', { recursive: true });
await writeFile('public/models/resnet18_gaze.onnx', Buffer.from(await r.arrayBuffer()));
console.log('saved');
