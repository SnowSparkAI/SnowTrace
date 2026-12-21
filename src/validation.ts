/** PHASE 2 検証用の記録と集計 */
export function percentile(values: number[], p: number): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.max(0, Math.ceil(p / 100 * s.length) - 1)];
}
export const stats = (v: number[]) => ({ n: v.length, mean: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null, p50: percentile(v, 50), p95: percentile(v, 95), max: percentile(v, 100) });
const range = (v: number[]) => v.length ? (percentile(v, 95)! - percentile(v, 5)!) : null;

/** 記録の上限(30FPSで約20分)。超えたら古い順に1割捨てる */
export const LOG_LIMIT = 36000;
export function push<T>(a: T[], x: T, limit = LOG_LIMIT) {
  if (a.length >= limit) a.splice(0, Math.ceil(limit / 10));
  a.push(x);
}

export interface Inference { scenario: string; sourceFrame: number; captureT: number; inferDoneT: number; rawYaw: number; rawPitch: number; yaw: number; pitch: number; filteredYaw: number; filteredPitch: number; inferMs: number; roundTripMs: number }
export interface Frame { scenario: string; mode: string; frame: number; captureT: number; captureSource: string; headYaw: number | null; headPitch: number | null; dropped: number; detectMs: number }
export interface Display { scenario: string; mode: string; frameId: number; resultFrameId: number | null; captureT: number; inferDoneT: number | null; displayT: number; latencyMs: number; syncErrorMs: number | null; method: 'model' | 'geometry' | 'none'; gazeYaw: number | null; gazePitch: number | null }

export const log = {
  scenario: 'front', mode: 'match', provider: 'unknown', gpu: 'unknown', ok: 0, skippedBusy: 0,
  inferences: [] as Inference[], frames: [] as Frame[], displays: [] as Display[], errors: [] as string[],
  /** キーは scenario|mode。上限で記録が削られても件数は残る */
  counts: {} as Record<string, { captured: number; unshown: number; stale: number; cameraDropped: number }>,
};
export function count(key: 'captured' | 'unshown' | 'stale' | 'cameraDropped', n = 1) {
  (log.counts[`${log.scenario}|${log.mode}`] ??= { captured: 0, unshown: 0, stale: 0, cameraDropped: 0 })[key] += n;
}
export function clearLog() { log.inferences = []; log.frames = []; log.displays = []; log.errors = []; log.counts = {}; log.ok = 0; log.skippedBusy = 0; }

export function report() {
  const scenarios = Object.entries(log.counts).map(([key, c]) => {
    const [name, mode] = key.split('|');
    const same = (x: { scenario: string }) => x.scenario === name;
    const f = log.frames.filter(x => same(x) && x.mode === mode), d = log.displays.filter(x => same(x) && x.mode === mode), i = log.inferences.filter(same);
    const model = d.filter(x => x.method === 'model');
    const heads = f.filter(x => x.headYaw !== null);
    return {
      name, mode, captured: c.captured, unshown: c.unshown, staleResultsDiscarded: c.stale,
      cameraDropRate: c.cameraDropped / (c.cameraDropped + c.captured || 1),
      displayDropRate: c.unshown / (c.captured || 1),
      methods: { model: model.length, geometry: d.filter(x => x.method === 'geometry').length, none: d.filter(x => x.method === 'none').length },
      latencyMs: stats(d.map(x => x.latencyMs)), modelLatencyMs: stats(model.map(x => x.latencyMs)),
      modelSyncErrorMs: stats(model.map(x => x.syncErrorMs!)),
      modelFrameMismatches: model.filter(x => x.resultFrameId !== x.frameId).length,
      // 推論は方式をまたいで集計
      inferMs: stats(i.map(x => x.inferMs)), roundTripMs: stats(i.map(x => x.roundTripMs)),
      modelYawRange: range(i.map(x => x.yaw)), modelPitchRange: range(i.map(x => x.pitch)),
      headYawRange: range(heads.map(x => x.headYaw!)), headPitchRange: range(heads.map(x => x.headPitch!)),
    };
  });
  const ng = log.errors.length;
  return {
    environment: { userAgent: navigator.userAgent, cpuThreads: navigator.hardwareConcurrency, gpu: log.gpu, provider: log.provider },
    successRate: log.ok + ng ? log.ok / (log.ok + ng) : null, failureRate: log.ok + ng ? ng / (log.ok + ng) : null, skippedBusy: log.skippedBusy,
    units: '時刻と遅延はms(performance.now基準)。角度は度、カメラ座標系(x: 画像の右, y: 上)。range は5-95パーセンタイル幅',
    logLimit: LOG_LIMIT, scenarios, errors: log.errors, inferences: log.inferences, displays: log.displays, frames: log.frames,
  };
}
