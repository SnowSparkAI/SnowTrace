import { expect, test } from 'vitest';
import { clearLog, count, log, push, report } from '../src/validation';

test('同期の評価項目を集計する', () => {
  clearLog();
  count('captured', 10); count('unshown', 4); count('stale', 2);
  for (const latencyMs of [40, 60]) push(log.displays, { scenario: 'front', mode: 'match', frameId: 1, resultFrameId: 1, captureT: 0, inferDoneT: latencyMs, displayT: latencyMs, latencyMs, syncErrorMs: 0, method: 'model', gazeYaw: 0, gazePitch: 0 });
  const s = report().scenarios[0];
  expect([s.displayDropRate, s.staleResultsDiscarded, s.latencyMs.mean, s.latencyMs.p95, s.modelFrameMismatches]).toEqual([0.4, 2, 50, 60, 0]);
});
