import { SyncPipeline, type Mode, type Shown } from '../src/sync';

/** 仮想時計でカメラと非同期推論を再現する。推論は同時に1件 */
export function rig(mode: Mode, latency: (n: number) => number, period = 1000 / 30) {
  let now = 0, id = 0, requests = 0;
  let job: { done: number; id: number; t: number } | null = null;
  const state = {
    active: true, stale: 0, unshown: 0, live: 0, maxLive: 0,
    shown: [] as Shown<{ id: number }, number>[],
    sync: null as unknown as SyncPipeline<{ id: number }, number>,
    run(frames: number) {
      for (let k = 0; k < frames; k++) {
        const next = (id + 1) * period;
        if (job && job.done <= next) {
          const j = job; job = null; now = j.done;
          state.sync.result({ id: j.id, grabT: j.t, captureT: j.t, doneT: now, v: [j.id] });
        }
        now = next; id++;
        state.maxLive = Math.max(state.maxLive, ++state.live);
        state.sync.capture({ id, grabT: now, captureT: now, image: { id }, eyes: [-1], face: true });
      }
    },
  };
  state.sync = new SyncPipeline({
    now: () => now, modelActive: () => state.active,
    request: f => { if (job) return false; job = { done: now + latency(requests++), id: f.id, t: f.grabT }; return true; },
    apply: (_e, v) => v,
    // 長時間テストでメモリを使わないよう直近だけ残す
    show: s => { if (state.shown.length >= 5000) state.shown.shift(); state.shown.push(s); },
    release: () => { state.live--; }, onStale: () => { state.stale++; }, onUnshown: () => { state.unshown++; },
  }, mode);
  return state;
}
