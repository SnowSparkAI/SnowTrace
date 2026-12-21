import { applyGaze } from './apply';
import { detect, head, load, reset, type Box, type Eye } from './detector';
import { draw } from './draw';
import { forceGeometry, gazeError, listen, modelActive, requestGaze } from './gaze';
import { SyncPipeline, type Captured, type Mode, type Shown } from './sync';
import { clearLog, count, log, push, report } from './validation';

const $ = (id: string) => document.getElementById(id) as HTMLButtonElement;
const c = document.getElementById('c') as HTMLCanvasElement;
const v = document.createElement('video'); v.playsInline = true; v.muted = true;
const say = (t: string) => { $('status').textContent = t; };
let stream: MediaStream | null = null, job = 0, rows: string[] = [], frameId = 0;
let shownCount = 0, lastMethod = 'none';

// 映像のコピー先は使い回す。同時に使うのは最大で CAPACITY + 1 枚
const pool: HTMLCanvasElement[] = [];
const boxes = new WeakMap<HTMLCanvasElement, { box: Box | null; detectMs: number }>();
const labels = { model: 'MODEL: MobileGaze ResNet-18', geometry: 'FALLBACK: 幾何推定(別方式)', none: '推定なし' };
const notes: Record<Mode, string> = { match: '', delay: ' / 比較用: 遅延表示(ずれあり)', latest: ' / 比較用: 最新結果(ずれあり)' };

function present({ mode, frame, result, eyes, method, syncErrorMs, displayT }: Shown<HTMLCanvasElement, Eye>) {
  draw(c, frame.image, eyes);
  // 解析方式を映像上に明示
  const g = c.getContext('2d')!; g.font = `${c.width / 45}px sans-serif`; g.fillStyle = '#fff';
  g.fillText(labels[method] + notes[mode], 16, c.width / 35);
  shownCount++; lastMethod = method;
  push(log.displays, { scenario: log.scenario, mode, frameId: frame.id, resultFrameId: result?.id ?? null, captureT: frame.captureT,
    inferDoneT: result?.doneT ?? null, displayT, latencyMs: displayT - frame.captureT, syncErrorMs, method,
    gazeYaw: eyes[0]?.yaw ?? null, gazePitch: eyes[0]?.pitch ?? null });
  const t = (frame.captureT / 1000).toFixed(3), ms = boxes.get(frame.image)!.detectMs.toFixed(1);
  const tail = `${frame.id},${result?.id ?? ''},${syncErrorMs?.toFixed(1) ?? ''}`;
  const sorted = [...eyes].sort((a, b) => a.x - b.x);
  // 目が検出できないフレームも記録する(遅延・FPSの集計用)
  if (!sorted.length) push(rows, `${t},none,,,0,0,${ms},none,${tail}`);
  sorted.forEach(e => push(rows, `${t},${sorted.length === 2 ? (e === sorted[0] ? 'L' : 'R') : '?'},${e.yaw.toFixed(2)},${e.pitch.toFixed(2)},${e.conf.toFixed(2)},${+e.pupil},${ms},${e.source},${tail}`));
}

const sync = new SyncPipeline<HTMLCanvasElement, Eye>({
  now: () => performance.now(), modelActive,
  request: f => { const box = boxes.get(f.image)?.box; return !!box && requestGaze(f.image, box, f); },
  apply: applyGaze, show: present, release: image => { pool.push(image); },
  onStale: () => count('stale'), onUnshown: () => count('unshown'),
});
listen(r => sync.result(r), id => sync.failed(id));

function stop() {
  job++; stream?.getTracks().forEach(t => t.stop()); stream = null; v.srcObject = null; sync.reset(); reset();
  $('start').disabled = false; $('stop').disabled = true; $('csv').disabled = !rows.length; $('json').disabled = !rows.length;
}
$('stop').onclick = () => { stop(); say('停止しました'); };
const select = document.getElementById('scenario') as HTMLSelectElement;
select.onchange = () => { log.scenario = select.value; };
const modes = document.getElementById('sync') as HTMLSelectElement;
modes.onchange = () => { log.mode = modes.value; sync.setMode(modes.value as Mode); };
$('force').onchange = () => forceGeometry(($('force') as unknown as HTMLInputElement).checked);
function download(name: string, type: string, text: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
}
$('json').onclick = () => download('phase2.json', 'application/json', JSON.stringify(report()));

async function start() {
  stop(); const my = job; $('start').disabled = true; $('stop').disabled = false; $('csv').disabled = true; $('json').disabled = true;
  say('準備中…'); await load();
  const s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 60 } } });
  if (my !== job) { s.getTracks().forEach(t => t.stop()); return; }
  stream = s; v.srcObject = s; await v.play();
  if (my !== job) return;
  rows = []; clearLog(); let presented = 0;
  const zero = performance.now(); let since = zero, captured = 0, total = 0; shownCount = 0;
  const tick: VideoFrameRequestCallback = (_now, meta) => {
    if (my !== job) return;
    // このコピーを解析・推論・描画のすべてで使う(映像とのずれを防ぐ)
    const image = pool.pop() ?? document.createElement('canvas');
    if (image.width !== v.videoWidth || image.height !== v.videoHeight) { image.width = v.videoWidth; image.height = v.videoHeight; }
    const grabT = performance.now();
    image.getContext('2d')!.drawImage(v, 0, 0);
    const { eyes, box } = detect(image, grabT), detectMs = performance.now() - grabT;
    boxes.set(image, { box, detectMs });
    // 撮影時刻はカメラが通知すればそれを使う
    const captureT = meta.captureTime ?? grabT;
    const frame: Captured<HTMLCanvasElement, Eye> = { id: ++frameId, grabT, captureT, image, eyes, face: !!box };
    const dropped = presented ? Math.max(0, meta.presentedFrames - presented - 1) : 0;
    presented = meta.presentedFrames;
    count('captured'); count('cameraDropped', dropped);
    push(log.frames, { scenario: log.scenario, mode: log.mode, frame: frame.id, captureT, captureSource: meta.captureTime === undefined ? 'grab' : 'camera',
      headYaw: head?.yaw ?? null, headPitch: head?.pitch ?? null, dropped, detectMs });
    sync.capture(frame);
    captured++; total += detectMs;
    if (grabT - since > 1000) {
      const per = 1000 / (grabT - since);
      say(`解析 ${Math.round(captured * per)}FPS / 表示 ${Math.round(shownCount * per)}FPS / 処理 ${(total / captured).toFixed(1)}ms / ${v.videoWidth}×${v.videoHeight} / ${gazeError() ? 'モデル失敗(幾何推定)' : lastMethod === 'model' ? '学習済みモデル' : '幾何推定'}`);
      since = grabT; captured = 0; total = 0; shownCount = 0;
    }
    v.requestVideoFrameCallback(tick);
  };
  v.requestVideoFrameCallback(tick);
}
$('start').onclick = () => { start().catch((e: Error) => { stop(); say('エラー: ' + e.message); }); };
$('csv').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['t,eye,yaw,pitch,conf,pupil,latency_ms,source,frame,result_frame,sync_error_ms\n' + rows.join('\n')], { type: 'text/csv' }));
  a.download = 'gaze.csv'; a.click();
};
