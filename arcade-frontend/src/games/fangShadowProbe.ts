// SH9 shadow probe statistics (step 11 task 8, coordinator 2026-12-20): the probe renders frames with and without a
// shadow-map update in alternation (A B A B ...) and keeps one difference per pair. Load on a shared Mac then hits
// both sides of a pair alike, where the old probe (30 with, then 30 without, mean minus mean) counted a load spike
// during its first batch as shadow cost. Pure, so it is tested without WebGL.

/** Linear-interpolated quantile of an ascending array (q in 0..1). */
export function quantile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return NaN;
  const p = (sorted.length - 1) * q, i = Math.floor(p), f = p - i;
  return i + 1 < sorted.length ? sorted[i] + (sorted[i + 1] - sorted[i]) * f : sorted[i];
}

export interface PairStats { median: number; q1: number; q3: number; iqr: number; pairs: number }

/** Per-pair differences withMs[i] - withoutMs[i]: their median, quartiles and IQR (ms, 2 decimals). */
export function pairStats(withMs: readonly number[], withoutMs: readonly number[]): PairStats {
  const n = Math.min(withMs.length, withoutMs.length);
  const d = Array.from({ length: n }, (_, i) => withMs[i] - withoutMs[i]).sort((a, b) => a - b);
  const r = (x: number) => Math.round(x * 100) / 100;
  const q1 = quantile(d, 0.25), q3 = quantile(d, 0.75);
  return { median: r(quantile(d, 0.5)), q1: r(q1), q3: r(q3), iqr: r(q3 - q1), pairs: n };
}

/** The render order for `pairs` pairs: true = with the shadow map. Pairs alternate AB, BA so slow drift cancels too. */
export function pairOrder(pairs: number): boolean[] {
  const out: boolean[] = [];
  for (let i = 0; i < pairs; i++) out.push(...(i % 2 === 0 ? [true, false] : [false, true]));
  return out;
}
