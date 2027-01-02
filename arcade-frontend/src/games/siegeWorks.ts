// Nexin Siege: the turrets, barricades and sensors this page knows of (the server's: arcade-backend/arcade/games/siege_works.py). Your side's are always
// known; an enemy's from when you saw it, and as you saw it last until you see its place again. They stand in the page's own copy of the
// map too, so that your soldier and the shots stop at them at once.
import { BUILDS, BUILD_REACH, type BuildKey } from "./siegeGear";
import { KERB, WORKS, type SiegeMap } from "./siegeMapLogic";

export interface Work { id: number; key: BuildKey; x: number; y: number; ours: boolean; /** 0 to 1 */ done: number; health: number;
  /** where it points, where it is shown to point, and when it last turned (s) */
  a: number; ta: number; turned: number; cells: [number, number][] }
/** What there is to hear of a turret: it found somebody, or swings round. */
export type Heard = { k: "lock" | "turn"; x: number; y: number };
const KEYS = Object.keys(BUILDS) as BuildKey[], QUIET = 2, SWING = 0.5;
const floor = (w: Work) => (w.cells.length > 1 ? WORKS : KERB);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Works {
  readonly all = new Map<number, Work>();
  /** the map with nothing built on it */
  private readonly bare: Uint8Array;
  constructor(private m: SiegeMap) { this.bare = m.cells.slice(); }

  /** Rows of an update: [id, kind, x, y, facing, your side's, built (%), health (%)], and what is gone: [id, how]. `t`: now, in s. */
  told(rows: readonly number[][] | undefined, t: number): Heard[] {
    const heard: Heard[] = [];
    for (const [id, n, cx, cy, ca, ours, done, health] of rows ?? []) {
      const key = KEYS.find((k) => BUILDS[k].n === n), x = cx / 100, y = cy / 100, a = ca / 100; let w = this.all.get(id);
      if (!key) continue;
      if (!w) {
        const u = Math.floor(x), v = Math.floor(y), cells: [number, number][] = BUILDS[key].cells < 2 ? [[u, v]] : Math.abs(x - Math.round(x)) < 0.01 ? [[u - 1, v], [u, v]] : [[u, v - 1], [u, v]];
        w = { id, key, x, y, ours: ours > 0, done: 0, health: 0, a, ta: a, turned: t, cells };
        for (const [i, j] of cells) this.m.put(i, j, floor(w));
        this.all.set(id, w);
      } else if (a !== w.ta) {
        if (w.done >= 1 && t - w.turned > QUIET) heard.push({ k: "lock", x, y }); else if (Math.abs(wrap(a - w.ta)) > SWING) heard.push({ k: "turn", x, y });
        w.ta = a; w.turned = t;
      }
      w.done = done / 100; w.health = health / 100;
    }
    return heard;
  }
  /** It is gone: what it was. Something newer may stand in its place already, told of in the same update: then that stays. */
  gone(id: number): Work | undefined {
    const w = this.all.get(id); if (!w) return undefined;
    this.all.delete(id);
    for (const [i, j] of w.cells) { let c = this.bare[j * this.m.size + i]; for (const o of this.all.values()) if (o.cells.some(([u, v]) => u === i && v === j)) c = floor(o); this.m.put(i, j, c); }
    return w;
  }
  /** A new connection counts them anew. */
  clear(): number[] { const ids = [...this.all.keys()]; for (const id of ids) this.gone(id); return ids; }

  step(dt: number): void { const k = 1 - Math.exp(-dt * 14); for (const w of this.all.values()) w.a += wrap(w.ta - w.a) * k; }
  /** The turret a shot that starts here came from. */
  from(x: number, y: number): Work | undefined { for (const w of this.all.values()) if (w.key.startsWith("turret") && (w.x - x) ** 2 + (w.y - y) ** 2 < 1) return w; return undefined; }
  /** What an engineer's tool would work on from here. */
  job(x: number, y: number): Work | undefined {
    let best = BUILD_REACH ** 2, job: Work | undefined;
    for (const w of this.all.values()) { const d = (w.x - x) ** 2 + (w.y - y) ** 2; if (w.ours && (w.done < 1 || w.health < 1) && d <= best) { best = d; job = w; } }
    return job;
  }
}
