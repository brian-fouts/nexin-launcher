// Bounty Hunters plan step 3 (feedback 30c1ef55: "there's way more lag than you would expect for 0.6 seconds"; CTO BH4):
// where the time goes from a move key going down to your own hunter starting to move on screen, as a sum of known
// waits. Pure math (an exact convolution on a 0.5 ms grid, no simulation); scripts/bounty-lag.mjs measures the same
// path on the live site and the plan doc records both side by side.
import { Snapshots } from "../util";
import { INPUT_EVERY } from "./input";

/** Server tick rate and views per tick (arcade-backend room.py TICK, bounty.py SEND_EVERY). */
export const SERVER_TICK_HZ = 30;
export const SEND_EVERY = 2;
/** Bounty's interpolation delay (bounty.ts `new Snapshots(100)`). */
export const DRAW_DELAY = 100;
/** One display frame at 60 Hz (ms). */
export const FRAME_MS = 1000 / 60;

const STEP = 0.5; // grid, ms

/** One wait on the path: a distribution on the grid plus its range for the table. */
export interface Term { name: string; lo: number; hi: number; mean: number; pmf: number[] }

const uniform = (name: string, lo: number, hi: number): Term => {
  const a = Math.round(lo / STEP), b = Math.round(hi / STEP), pmf = new Array(b + 1).fill(0);
  if (a === b) pmf[a] = 1; else for (let i = a; i < b; i++) pmf[i] = 1 / (b - a);
  return { name, lo, hi, mean: (lo + hi) / 2, pmf };
};
const fixed = (name: string, v: number) => uniform(name, v, v);
const choice = (name: string, vals: number[]): Term => {
  const hi = Math.max(...vals), pmf = new Array(Math.round(hi / STEP) + 1).fill(0);
  for (const v of vals) pmf[Math.round(v / STEP)] += 1 / vals.length;
  return { name, lo: Math.min(...vals), hi, mean: vals.reduce((s, v) => s + v, 0) / vals.length, pmf };
};

function convolve(a: number[], b: number[]): number[] {
  const out = new Array(a.length + b.length - 1).fill(0);
  for (let i = 0; i < a.length; i++) if (a[i]) for (let j = 0; j < b.length; j++) out[i + j] += a[i] * b[j];
  return out;
}

export interface BudgetInput {
  /** Round trip (ms), from the page's ping (fpsMeter.ts PingMeter). Split evenly up and down. */
  rtt: number;
  /** How far the Snapshots stamps sit behind the real arrival (ms, 0..SLACK), measured live; default SLACK / 2. */
  stampLag?: number;
  /** The input timer wait (ms max): INPUT_EVERY today, ~0 once moves send on change (BH3). */
  inputEvery?: number;
}

export interface Budget { terms: Term[]; mean: number; median: number; p90: number }

/** The key-down -> own hunter moves on screen budget today. Terms, in order:
 *  input timer wait U(0, INPUT_EVERY); uplink rtt/2; wait for the next server tick U(0, 1/TICK); the view cadence after
 *  the tick that moved you (0 or one more tick, SEND_EVERY 2); downlink rtt/2; the draw delay: the moved view blends in
 *  from its predecessor's stamp + DRAW_DELAY, i.e. max(0, DRAW_DELAY - view interval - stampLag) after arrival;
 *  the next display frame U(0, FRAME_MS). */
export function latencyBudget(o: BudgetInput): Budget {
  const tick = 1000 / SERVER_TICK_HZ, view = tick * SEND_EVERY;
  const lag = Math.max(0, Math.min(Snapshots.SLACK, o.stampLag ?? Snapshots.SLACK / 2));
  const terms = [
    uniform("input timer (input.ts)", 0, o.inputEvery ?? INPUT_EVERY),
    fixed("uplink (rtt/2)", o.rtt / 2),
    uniform("next server tick", 0, tick),
    choice("view cadence (SEND_EVERY)", Array.from({ length: SEND_EVERY }, (_, i) => i * tick)),
    fixed("downlink (rtt/2)", o.rtt / 2),
    fixed("draw delay (Snapshots)", Math.max(0, DRAW_DELAY - view - lag)),
    uniform("next frame", 0, FRAME_MS),
  ];
  let pmf = [1];
  for (const t of terms) pmf = convolve(pmf, t.pmf);
  const q = (p: number) => { let c = 0; for (let i = 0; i < pmf.length; i++) { c += pmf[i]; if (c >= p - 1e-9) return i * STEP; } return (pmf.length - 1) * STEP; };
  return { terms, mean: terms.reduce((s, t) => s + t.mean, 0), median: q(0.5), p90: q(0.9) };
}

/** Median and p90 of measured samples (nearest rank). */
export function quantiles(xs: number[]): { n: number; median: number; p90: number } {
  const s = [...xs].sort((a, b) => a - b), at = (p: number) => s[Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1))];
  return { n: s.length, median: s.length ? at(0.5) : NaN, p90: s.length ? at(0.9) : NaN };
}
