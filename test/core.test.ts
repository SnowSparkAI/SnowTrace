import { expect, test } from 'vitest';
import { Kalman } from '../src/kalman';
import { findPupil } from '../src/pupil';

test('単発の外れ値を除き、続く急な移動には追従する', () => {
  const k = new Kalman();
  for (let i = 0; i < 30; i++) k.next(0, i * 33);
  expect(Math.abs(k.next(0.8, 990))).toBeLessThan(0.05);
  k.next(0, 1023);
  k.next(0.5, 1056);
  expect(k.next(0.5, 1089)).toBeCloseTo(0.5, 2);
});

test('合成画像の瞳孔を検出し、一様な画像では null', () => {
  const img = new Uint8ClampedArray(40 * 40 * 4).fill(120);
  expect(findPupil(img, 40, 40, 20, 20, 14)).toBeNull();
  for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++)
    if (Math.hypot(x - 22, y - 20) <= 4) img.fill(10, (y * 40 + x) * 4, (y * 40 + x) * 4 + 3);
  const p = findPupil(img, 40, 40, 20, 20, 14)!;
  expect(p.x).toBeCloseTo(22, 0);
  expect(p.y).toBeCloseTo(20, 0);
});
