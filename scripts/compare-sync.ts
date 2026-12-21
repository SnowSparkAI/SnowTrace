// 3方式の比較(合成データ)。本番と同じ SyncPipeline を仮想時計で動かす
import { rig } from '../test/rig';
import { stats } from '../src/validation';
import type { Mode } from '../src/sync';

const FPS = 30, FRAMES = 1800;
const truth = (t: number) => 20 * Math.sin(2 * Math.PI * 0.5 * t / 1000); // ±20度、0.5Hz
const f = (x: number | null, d = 1) => x === null ? '-' : x.toFixed(d);
console.log('| 推論往復 | 方式 | モデル線の表示割合 | 角度誤差 平均/p95 (度) | 同期誤差 p95 (ms) | 遅延 平均/p95 (ms) | 表示FPS |\n|---|---|---|---|---|---|---|');
for (const [name, base, jitter] of [['約50ms', 50, 15], ['約300ms', 300, 50], ['約700ms', 700, 50]] as const)
  for (const mode of ['latest', 'delay', 'match'] as Mode[]) {
    let seed = 1;
    const r = rig(mode, () => base + jitter * (2 * ((seed = (seed * 48271) % 2147483647) / 2147483647) - 1), 1000 / FPS);
    r.run(FRAMES);
    const model = r.shown.filter(s => s.result);
    const err = stats(model.map(s => Math.abs(truth(s.frame.grabT) - truth(s.result!.grabT))));
    const lat = stats(r.shown.map(s => s.displayT - s.frame.grabT));
    console.log(`| ${name} | ${mode} | ${f(100 * model.length / r.shown.length)}% | ${f(err.mean)} / ${f(err.p95)} | ${f(stats(model.map(s => s.syncErrorMs!)).p95, 0)} | ${f(lat.mean, 0)} / ${f(lat.p95, 0)} | ${f(r.shown.length / (FRAMES / FPS))} |`);
  }
