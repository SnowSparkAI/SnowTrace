/** 90ビン(4度刻み)の出力を角度(ラジアン)に変換 */
export function decode(logits: Float32Array): number {
  const max = Math.max(...logits);
  let sum = 0, weighted = 0;
  logits.forEach((v, i) => { const e = Math.exp(v - max); sum += e; weighted += e * i; });
  return (weighted / sum * 4 - 180) * Math.PI / 180;
}
