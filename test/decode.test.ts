import { expect, test } from 'vitest';
import { decode } from '../src/decode';
test('中央のビン45は0度', () => {
  const x = new Float32Array(90); x[45] = 50;
  expect(decode(x)).toBeCloseTo(0, 5);
});
