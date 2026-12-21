import { expect, test } from 'vitest';
import { applyGaze } from '../src/apply';
import { CAPACITY, MAX_AGE_MS, RingBuffer, SyncPipeline, type Mode, type Shown } from '../src/sync';
import { LOG_LIMIT, push } from '../src/validation';
import { rig } from './rig';

/** 画像の中身=撮影したフレームID。推論結果の v[0] も元フレームのID */
const exact = (s: Shown<{ id: number }, number>) => !s.result || (s.result.id === s.frame.id && s.eyes[0] === s.frame.image.id);

test('match: モデル結果は元のフレームにだけ描く(推論時間がばらついても)', () => {
  const r = rig('match', i => 20 + (i * 37) % 300);
  r.run(3000);
  const model = r.shown.filter(s => s.result);
  expect(model.length).toBeGreaterThan(100);
  expect(r.shown.every(exact)).toBe(true);
  expect(model.every(s => s.syncErrorMs === 0)).toBe(true);
  expect(r.shown.every((s, i) => !i || s.frame.id > r.shown[i - 1].frame.id)).toBe(true);
});

test('match: 推論が遅すぎる場合は結果を捨て、現在の映像を出し続ける', () => {
  const r = rig('match', () => MAX_AGE_MS + 200);
  r.run(300);
  expect(r.shown.length).toBe(300);
  expect(r.shown.every(s => s.method === 'geometry')).toBe(true);
  expect(r.stale).toBeGreaterThan(5);
});

test('match: 急に遅くなっても停止は上限時間まで、回復後はモデルに戻る', () => {
  const r = rig('match', i => i === 10 ? 2000 : 40);
  r.run(300);
  const gaps = r.shown.slice(1).map((s, i) => s.displayT - r.shown[i].displayT);
  expect(Math.max(...gaps)).toBeLessThanOrEqual(MAX_AGE_MS + 70);
  expect(r.shown.at(-1)!.method).toBe('model');
  expect(r.shown.every(exact)).toBe(true);
});

test('モデル停止(強制切替・失敗)中は全フレームを幾何推定で表示し、後着の結果は捨てる', () => {
  for (const mode of ['match', 'delay', 'latest'] as Mode[]) {
    const r = rig(mode, () => 100);
    r.run(60);
    r.active = false;
    const n = r.shown.length;
    r.run(60);
    expect(r.shown.slice(n).every(s => s.method === 'geometry' && !s.result)).toBe(true);
    expect(r.shown.length - n).toBeGreaterThanOrEqual(50);
  }
});

test('推論の失敗やリセットで映像が残らない', () => {
  const r = rig('match', () => 100);
  r.run(31);
  r.sync.reset();
  expect(r.sync.held).toBe(0);
  expect(r.live).toBe(0);
  let held: number | undefined;
  const p = new SyncPipeline<number, number>({ now: () => 0, modelActive: () => true, request: f => { held = f.id; return true; }, apply: e => e, show: () => {}, release: () => {}, onStale: () => {}, onUnshown: () => {} });
  const frame = (id: number) => ({ id, grabT: 0, captureT: 0, image: id, eyes: [], face: true });
  p.capture(frame(1));
  p.result({ id: 1, grabT: 0, captureT: 0, doneT: 0, v: [] });
  p.capture(frame(2));
  expect([held, p.held]).toEqual([2, 1]);
  p.failed(2);
  expect(p.held).toBe(0);
});

test('長時間動作しても保持枚数と記録が上限を超えない', () => {
  for (const mode of ['match', 'delay', 'latest'] as Mode[]) {
    const r = rig(mode, i => i % 50 ? 40 : 3000, 1000 / 240); // 30分相当より速い入力
    r.run(100_000);
    expect(r.maxLive).toBeLessThanOrEqual(CAPACITY + 1);
  }
  const a: number[] = [];
  for (let i = 0; i < LOG_LIMIT * 3; i++) push(a, i);
  expect(a.length).toBeLessThanOrEqual(LOG_LIMIT);
  expect(a.at(-1)).toBe(LOG_LIMIT * 3 - 1);
});

test('RingBufferは古い順にあふれる', () => {
  const b = new RingBuffer<number>(2);
  expect([b.push(1), b.push(2), b.push(3), b.size]).toEqual([undefined, undefined, 1, 2]);
});

test('モデル視線の適用は位置を変えず、向きと信頼度だけ置き換える', () => {
  const [e] = applyGaze([{ x: 5, dx: 0, dy: 0, yaw: 0, pitch: 0, conf: 1, quality: 0.5, source: 'geometry' }], [1, 0, 1]);
  expect([e.x, e.source]).toEqual([5, 'model']);
  expect(e.yaw).toBeCloseTo(45);
  expect(e.conf).toBeCloseTo(0.354, 2);
});
