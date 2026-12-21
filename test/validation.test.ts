import { expect, test } from 'vitest';
import { percentile } from '../src/validation';
test('p50 / p95 / 最大 (nearest-rank)', () => {
  const v = Array.from({ length: 100 }, (_, i) => i + 1);
  expect([percentile(v, 50), percentile(v, 95), percentile(v, 100), percentile([], 50)]).toEqual([50, 95, 100, null]);
});
