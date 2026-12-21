/** フレーム同期の本体。DOMやWorkerに依存しないので、そのまま自動テストと比較に使う */
export type Mode = 'match' | 'delay' | 'latest';
export interface Stamp { id: number; grabT: number; captureT: number }
export interface Captured<I, E> extends Stamp { image: I; eyes: E[]; face: boolean }
export interface Result extends Stamp { doneT: number; v: number[] }
export interface Shown<I, E> { mode: Mode; frame: Captured<I, E>; result: Result | null; eyes: E[]; method: 'model' | 'geometry' | 'none'; syncErrorMs: number | null; displayT: number }
export interface Deps<I, E> {
  now(): number;
  modelActive(): boolean;
  /** 推論を開始できたら true */
  request(f: Captured<I, E>): boolean;
  apply(eyes: E[], v: number[]): E[];
  show(s: Shown<I, E>): void;
  release(image: I): void;
  onStale(): void;
  onUnshown(): void;
}

export const MAX_AGE_MS = 500, DELAY_MS = 200, CAPACITY = 16, MAX_RESULTS = 32;

/** 上限付きのFIFO。あふれた分は古い順に返す */
export class RingBuffer<T> {
  private items: T[] = [];
  constructor(readonly capacity: number) {}
  get size() { return this.items.length; }
  push(x: T): T | undefined { this.items.push(x); return this.items.length > this.capacity ? this.items.shift() : undefined; }
  shiftWhile(test: (x: T) => boolean): T[] { let n = 0; while (n < this.items.length && test(this.items[n])) n++; return this.items.splice(0, n); }
  find(test: (x: T) => boolean) { for (let i = this.items.length - 1; i >= 0; i--) if (test(this.items[i])) return this.items[i]; return undefined; }
  drain() { return this.items.splice(0); }
}

export class SyncPipeline<I, E> {
  private frames = new RingBuffer<Captured<I, E>>(CAPACITY);
  private results = new RingBuffer<Result>(MAX_RESULTS);
  private pending: Captured<I, E> | null = null;
  private latest: Result | null = null;
  private lastShown = 0;
  /** match方式で推論が間に合わない間は、現在の映像+幾何推定を出す(画面を止めない) */
  private behind = true;
  constructor(private d: Deps<I, E>, public mode: Mode = 'match') {}

  get held() { return this.frames.size + (this.pending ? 1 : 0); }

  setMode(mode: Mode) { this.reset(); this.mode = mode; }
  /** 保持中の映像と結果を破棄する。フレームIDは戻さない前提 */
  reset() {
    for (const f of this.frames.drain()) this.d.release(f.image);
    if (this.pending) this.d.release(this.pending.image);
    this.pending = null; this.latest = null; this.results.drain(); this.behind = true;
  }

  capture(f: Captured<I, E>) {
    const active = this.d.modelActive();
    const sent = active && f.face && this.d.request(f);
    if (this.mode === 'latest') {
      const r = active && this.latest && f.grabT - this.latest.grabT <= MAX_AGE_MS ? this.latest : null;
      this.show(f, r);
    } else if (this.mode === 'delay') {
      const old = this.frames.push(f);
      if (old) this.drop(old);
      const due = this.frames.shiftWhile(x => this.d.now() - x.grabT >= DELAY_MS);
      const next = due.pop();
      due.forEach(x => this.drop(x));
      if (next) this.show(next, active ? this.results.find(r => r.grabT <= next.grabT && next.grabT - r.grabT <= MAX_AGE_MS) ?? null : null);
    } else {
      if (this.pending && (!active || this.d.now() - this.pending.grabT > MAX_AGE_MS)) {
        this.drop(this.pending); this.pending = null; this.behind = true;
      }
      if (!active || this.behind) this.show(f, null);
      else if (sent) this.pending = f;
      else if (this.pending) this.drop(f); // 推論しないフレームは表示しない
      else this.show(f, null);
    }
  }

  result(r: Result) {
    if (!this.d.modelActive() || this.d.now() - r.grabT > MAX_AGE_MS) { this.d.onStale(); return; }
    this.behind = false;
    if (this.mode === 'latest') this.latest = r;
    else if (this.mode === 'delay') this.results.push(r);
    else if (this.pending?.id === r.id) { const f = this.pending; this.pending = null; this.show(f, r); }
    else this.d.onStale(); // 対応する映像がもうない結果は描画しない
  }

  /** 推論が失敗したフレームは捨てる */
  failed(id: number) { if (this.pending?.id === id) { this.drop(this.pending); this.pending = null; } }

  private drop(f: Captured<I, E>) { this.d.onUnshown(); this.d.release(f.image); }

  private show(f: Captured<I, E>, result: Result | null) {
    if (f.id <= this.lastShown) return this.drop(f); // 表示は時間を遡らない
    this.lastShown = f.id;
    const eyes = result ? this.d.apply(f.eyes, result.v) : f.eyes;
    const method = !eyes.length ? 'none' : result ? 'model' : 'geometry';
    this.d.show({ mode: this.mode, frame: f, result, eyes, method, syncErrorMs: method === 'none' ? null : result ? f.grabT - result.grabT : 0, displayT: this.d.now() });
    this.d.release(f.image);
  }
}
