// Nexin Tanks: what the page works out by itself, without a canvas (docs/arcade/nexin-tanks.md, docs/art/nexin-tanks.md).
import type { TeamCol } from "./hudLogic";
import { BEAM, ROCKET, FIRE, FWD, BACK, LEFT, RIGHT, DT } from "./tanksDrive";

export const TEAM_NAMES = ["Red", "Blue", "Green", "Yellow", "Purple", "Cyan", "Pink", "White"] as const;
export const TEAM_HEX = ["#cc2b30", "#2560dc", "#72b84c", "#f0de2c", "#b07ae2", "#46d8e4", "#f28fb4", "#eceeea"] as const;

const KEYS: Record<string, number> = { KeyW: FWD, ArrowUp: FWD, KeyS: BACK, ArrowDown: BACK, KeyA: LEFT, ArrowLeft: LEFT, KeyD: RIGHT, ArrowRight: RIGHT, Space: FIRE, KeyE: BEAM, KeyQ: ROCKET };

/** The keys held now, as the bits the server takes. A tap shorter than one step still counts for one. */
export class Held {
  private down = new Set<string>(); private taps = 0; mouse = false; right = false;
  press(code: string): boolean { const k = KEYS[code]; if (!k) return false; this.down.add(code); this.taps |= k; return true; }
  release(code: string) { this.down.delete(code); }
  click() { this.mouse = true; this.taps |= FIRE; }
  beam(once = false) { if (!once) this.right = true; this.taps |= BEAM; }
  rocket() { this.taps |= ROCKET; }
  clear() { this.down.clear(); this.mouse = this.right = false; this.taps = 0; }
  /** This step's keys. */
  take(): number {
    let k = this.taps | (this.mouse ? FIRE : 0) | (this.right ? BEAM : 0); this.taps = 0;
    for (const c of this.down) k |= KEYS[c];
    return k;
  }
}

/** When the gun may fire again: the server's word plus the steps it hasn't used yet. */
export class Gun {
  left = 0; lasers = 0; rockets = 0;
  constructor(public every = 0.5, public beamEvery = 0.5, public rocketEvery = 0.6) {}
  /** One step; 1 when this step fires the cannon, 2 a laser, 4 a rocket: one more than the kind of shot. */
  step(keys: number): 0 | 1 | 2 | 4 {
    this.left = Math.max(0, this.left - DT);
    if (this.left > 1e-3) return 0;
    if (keys & ROCKET && this.rockets > 0) { this.rockets--; this.left = this.rocketEvery; return 4; }
    if (keys & BEAM && this.lasers > 0) { this.lasers--; this.left = this.beamEvery; return 2; }
    if (!(keys & FIRE)) return 0;
    this.left = this.every; return 1;
  }
  view(left: number, pending: Iterable<number>, lasers = 0, rockets = 0) { this.left = left; this.lasers = lasers; this.rockets = rockets; for (const k of pending) this.step(k); }
}

/** How far along its line a shot at (x, y) first comes within r of (cx, cy); null if it never does. */
export function firstTouch(x: number, y: number, ux: number, uy: number, cx: number, cy: number, r: number): number | null {
  const fx = x - cx, fy = y - cy, c = fx * fx + fy * fy - r * r;
  if (c <= 0) return 0;
  const b = fx * ux + fy * uy, d = b * b - c;
  return b >= 0 || d < 0 ? null : -b - Math.sqrt(d);
}

export interface Row { n: number; name: string; team: number; kills: number; deaths: number; here: boolean; score: number }
export const rowsOf = (board: any[]): Row[] => board.map((r) => ({ n: r[0], name: String(r[1]), team: r[2], kills: r[3], deaths: r[4], here: !!r[5], score: r[6] ?? 0 }));

/** The player list: a column per city, best score first; who lost the connection is dim. */
export function columns(rows: readonly Row[], cities: number, me: number): TeamCol[] {
  return Array.from({ length: cities }, (_, t) => {
    const of = rows.filter((r) => r.team === t).sort((a, b) => b.score - a.score || b.kills - a.kills || a.deaths - b.deaths || a.n - b.n);
    return { name: TEAM_NAMES[t], color: TEAM_HEX[t], score: of.reduce((s, r) => s + r.score, 0),
      rows: of.map((r) => ({ name: r.name, color: TEAM_HEX[t], score: String(r.score), me: r.n === me, dead: !r.here })) };
  });
}

/** A kill as the message log tells it. */
export function killLine(v: Row | undefined, by: Row | undefined, me: number, team = -1): { text: string; kind: string } | null {
  if (!v) return null;
  const own = !!by && by.team === v.team, whom = v.n === me ? "you" : v.name;
  if (!by) return { text: team >= 0 ? `${TEAM_NAMES[team]}'s defences destroyed ${whom}` : `${v.n === me ? "Your" : `${v.name}'s`} tank was destroyed`, kind: v.n === me ? "warn" : "normal" };
  if (by.n === me) return { text: own ? `You destroyed ${v.name}, your own teammate` : `You destroyed ${v.name}`, kind: own ? "warn" : "good" };
  return { text: `${by.name} destroyed ${whom}${own && v.n !== me ? ", a teammate" : ""}`, kind: v.n === me ? "warn" : "normal" };
}

/** Which of `n` headings is nearest to angle `a` (0 = right, clockwise), and how far the picture must still turn. */
export function heading(a: number, n: number): [number, number] {
  const step = (2 * Math.PI) / n, i = Math.round(a / step);
  return [((i % n) + n) % n, a - i * step];
}

/** A track's picture: 4 steps of one link as the ground goes by, or the blurred one at speed. `d`: tiles driven by that side. */
export const trackFrame = (d: number, speed: number) => (Math.abs(speed) > 3 ? 4 : ((Math.floor(d / 0.0625) % 4) + 4) % 4);

/** Where there is too little room for a column per city: yours, and one line for each of the others. */
export function shortColumns(rows: readonly Row[], cities: number, me: number, team: number): TeamCol[] {
  const all = columns(rows, cities, me); if (team < 0) return all;
  return [all[team], { name: "Rivals", color: "#8b8f95", score: "", rows: all.map((c, i) => ({ name: `${c.name} (${c.rows.length})`, color: TEAM_HEX[i], score: String(c.score), dead: !c.rows.length })).filter((_, i) => i !== team) } as TeamCol];
}

/** Where at the screen's edge the way to (x, y) shows: `inset` tiles in from the edge, on the straight line there. */
export function atEdge(eye: { x: number; y: number }, w: number, h: number, x: number, y: number, inset: number): { x: number; y: number; a: number } {
  const dx = x - eye.x, dy = y - eye.y, k = Math.min((w / 2 - inset) / Math.max(1e-6, Math.abs(dx)), (h / 2 - inset) / Math.max(1e-6, Math.abs(dy)));
  return { x: eye.x + dx * k, y: eye.y + dy * k, a: Math.atan2(dy, dx) };
}
