/** 等速度モデルのKalman Filter。単発の外れ値は捨て、続けば急速な眼球運動として追従する */
export class Kalman {
  private x = 0; private v = 0; private p = [1, 0, 0, 1]; private t: number | null = null; private rejected = 0;
  constructor(private q = 40, private r = 0.0008, private gate = 16) {}
  next(z: number, ms: number): number {
    const dt = this.t === null ? 0 : (ms - this.t) / 1000;
    this.t = ms;
    if (dt <= 0 || dt > 0.25) return this.restart(z);
    const [a, b, c, d] = this.p, q = this.q;
    this.x += this.v * dt;
    const p0 = a + dt * (b + c) + dt * dt * d + q * dt ** 3 / 3;
    const p1 = b + dt * d + q * dt * dt / 2, p2 = c + dt * d + q * dt * dt / 2, p3 = d + q * dt;
    const s = p0 + this.r, y = z - this.x;
    if (y * y / s > this.gate) {
      if (++this.rejected >= 2) return this.restart(z);
      this.p = [p0, p1, p2, p3];
      return this.x;
    }
    this.rejected = 0;
    const k0 = p0 / s, k1 = p2 / s;
    this.x += k0 * y; this.v += k1 * y;
    this.p = [(1 - k0) * p0, (1 - k0) * p1, p2 - k1 * p0, p3 - k1 * p1];
    return this.x;
  }
  private restart(z: number) { this.x = z; this.v = 0; this.p = [this.r, 0, 0, 1]; this.rejected = 0; return z; }
}
