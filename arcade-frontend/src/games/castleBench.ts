// Castle Squabble's bench scene (docs/arcade/castle-squabble.md "Performance", P1): the heaviest late game, staged
// without a server. A fixed, seeded state in the server's view format (castle.py `view`/`static`): 10 players (5v5),
// 400 units (40 of each kind, Catapult Wagons included; half fighting, the rest marching), units dying and replaced at
// 6 a second so ~30 corpses lie on the field, 360 buildings (every slot of both 13 x 14 areas but the castles' own
// cells, 13 kinds, 10 colours; plan "Feedback 2026-12-19" step 2, CQ3), both castles at 20% (burning),
// ~5 dragon breaths and ~4 boulders in the air. Levels (plan "Feedback 2026-12-12" step 3, CTO L5): every building
// kind at levels 1-10 (each at L1, L4, L7 and L10 on both sides), units at L1/L4/L7/L10 per kind (both sides, fighting
// and marching), and 2 level-up events ("upgrade", the puff) a second. Pure (tested): castle.ts's bench page feeds it
// at 10 Hz.
import { ORDER } from "./castleBar";
import { castleCell } from "./castlePlace";
import { UNIT_SPEED } from "./castleUnitsLogic";

// the map (castle.py; plan "Feedback 2026-12-19" step 2: W 5050, castles at 1005 / 4045, 13 x 14 build slots from the
// back edge, full height, CASTLE_HP 4000)
export const W = 5050, H = 1050, CELL = 75, COLS = 13, ROWS = 14, CASTLE_R = 60, CASTLE_HP = 4000;
/** castle.py SCREEN_W: the reference screen the server sends as `vw`. */
export const SCREEN_W = 2457;
export const CASTLE_X = [1005, W - 1005];
export const CASTLE_Y = H / 2, ZONE_Y = 0;
export const ZONE_X = [0, W - COLS * CELL];
/** Snapshots a second (castle.py: TICK 20, SEND_EVERY 2). */
export const BENCH_HZ = 10;

/** The unit kinds (castle.py UNITS), 40 of each. */
export const BENCH_KINDS = ["footman", "raider", "knight", "archer", "bowman", "wizard", "catapult", "drake", "wyrm", "troll"];
export const PER_KIND = 40;
export const UNITS = BENCH_KINDS.length * PER_KIND;
/** Every slot of a team's area but its castle's cells (castle.py SLOTS_PER_TEAM: 180). */
export const SLOTS: [number, number][] = [];
for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++)
  if (!castleCell({ x0: ZONE_X[0], y0: ZONE_Y, w: COLS * CELL, h: ROWS * CELL, cell: CELL, castle: { x: CASTLE_X[0], y: CASTLE_Y, r: CASTLE_R } }, c, r)) SLOTS.push([c, r]);
export const BUILDINGS = 2 * SLOTS.length; // 360
/** Deaths (and new units) a second: corpses lie 5 s (td/render/horde.ts CORPSE), so ~30 lie at once. */
export const DEATHS_PER_S = 6;
/** Each slot's unit lives this long before it dies and a new one takes its slot. */
const LIFE = UNITS / DEATHS_PER_S;
export const CASTLE_FRAC = 0.2;
/** A breath every BREATH_EVERY s (each shows ~1 s: ~5 at once); a boulder every BOULDER_EVERY s (~1 s flight: ~4). */
const BREATH_EVERY = 0.2, BOULDER_EVERY = 0.25;
/** The unit tiers on the bench (CTO L5): each kind's 40 units cycle through these in groups of 4 (both sides x
 *  fighting / marching). */
export const UNIT_LEVELS = [1, 4, 7, 10];
/** Level-up puffs a second (castle.py emits "upgrade" {x, y, kind, lvl}). */
export const PUFFS_PER_S = 2;
const PUFF_EVERY = 1 / PUFFS_PER_S;
/** Building `i`'s level: the n-th building of each kind gets level 1 + n % 10 (24 a kind: L1-L10 on both sides). */
export const benchLevel = (i: number) => 1 + (Math.floor(i / ORDER.length) % 10);

/** A tiny seeded generator (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Slot = { kind: string; tm: number; fight: boolean; x0: number; y: number; speed: number; phase: number; hp: number; lvl: number };
export type Bench = { seed: number; slots: Slot[]; b: any[][]; board: any[] };

/** The walkers walk the road at their one pace (castle.py UNITS speed; owner 2026-12-19: no march speed). */
const SPEED: Record<string, number> = UNIT_SPEED;

/** The fixed scene for `seed`. */
export function benchScene(seed = 1): Bench {
  const r = rng(seed);
  const slots: Slot[] = [];
  const mid = (CASTLE_X[0] + CASTLE_X[1]) / 2;
  for (let i = 0; i < UNITS; i++) {
    const kind = BENCH_KINDS[i % BENCH_KINDS.length], tm = Math.floor(i / BENCH_KINDS.length) % 2;
    const fight = Math.floor(i / (2 * BENCH_KINDS.length)) % 2 === 0; // half of each kind and side
    // the fight: two lines face to face across the middle; the marchers fill the road between the castles
    const x0 = fight ? mid + (tm === 0 ? -1 : 1) * (30 + r() * 420) : CASTLE_X[0] + 150 + r() * (CASTLE_X[1] - CASTLE_X[0] - 300);
    slots.push({ kind, tm, fight, x0, y: CASTLE_Y - 240 + r() * 480, speed: SPEED[kind], phase: r() * LIFE,
      hp: Math.round((0.3 + r() * 0.7) * 100) / 100, lvl: UNIT_LEVELS[Math.floor(i / (4 * BENCH_KINDS.length)) % UNIT_LEVELS.length] });
  }
  // 180 buildings a side: every slot of both build areas (East mirrors West), 13 kinds round, each side's 5 players' colours
  const b: any[][] = [];
  for (let i = 0; i < BUILDINGS; i++) {
    const tm = i < BUILDINGS / 2 ? 0 : 1, [c0, row] = SLOTS[i % (BUILDINGS / 2)], c = tm === 0 ? c0 : COLS - 1 - c0;
    const x = ZONE_X[tm] + (c + 0.5) * CELL, y = ZONE_Y + (row + 0.5) * CELL;
    const col = tm * 5 + (i % 5);
    const lvl = benchLevel(i); // castle.py view: the level only past 1 (r[8])
    b.push([1 + i, ORDER[i % ORDER.length], tm, col, x, y, i % 7 === 0 ? 0.6 : 1, col === 0, ...(lvl > 1 ? [lvl] : [])]);
  }
  const board = Array.from({ length: 10 }, (_, q) => ({ id: q === 0 ? "me" : `p${q}`, n: `Player ${q + 1}`, tm: q < 5 ? 0 : 1, c: q,
    k: 0, inc: 40, rs: true }));
  return { seed, slots, b, board };
}

/** Slot `s`'s generation at time `t` (s): it changes when its unit dies and a new one takes the slot. */
const gen = (s: Slot, t: number) => Math.floor((t + s.phase) / LIFE);
const idOf = (i: number, g: number) => 1000 + i + UNITS * g;

/** Where slot `s`'s unit is at time `t`: fighters stand; marchers walk the road and turn at its ends. */
function pos(s: Slot, t: number): [number, number] {
  if (s.fight) return [s.x0, s.y];
  const lo = CASTLE_X[0] + 150, span = CASTLE_X[1] - 150 - lo;
  const d = (s.x0 - lo + (s.tm === 0 ? 1 : -1) * s.speed * t) % (2 * span);
  const m = d < 0 ? d + 2 * span : d;
  return [lo + (m <= span ? m : 2 * span - m), s.y];
}

/** The snapshot (castle.py `view` for player "me") and its events at tick `k` (BENCH_HZ a second). `zoom` "game"
 *  sends the server's view width; "map" (the bench) the whole map's. */
export function benchTick(sc: Bench, k: number, zoom: "map" | "game" = "map", frac = CASTLE_FRAC): { g: any; events: any[] } {
  const t = k / BENCH_HZ, tp = (k - 1) / BENCH_HZ;
  const events: any[] = [];
  const u: any[][] = [];
  sc.slots.forEach((s, i) => {
    const gi = gen(s, t), [x, y] = pos(s, t);
    if (k > 0 && gen(s, tp) !== gi) {
      const [px, py] = pos(s, tp);
      events.push({ k: "die", id: idOf(i, gi - 1), kind: s.kind, x: px, y: py });
    }
    // castleSnap.ts UnitRow: [id, kind, team, x, y, hp, fighting, level, slowed]
    u.push([idOf(i, gi), s.kind, s.tm, Math.round(x * 10) / 10, Math.round(y * 10) / 10, s.hp, s.fight ? 1 : 0, s.lvl, 0]);
  });
  const fighters = (kind: string) => sc.slots.map((s, i) => ({ s, i })).filter((q) => q.s.kind === kind && q.s.fight);
  const every = (p: number) => Math.floor(t / p) !== Math.floor(tp / p);
  if (k > 0 && every(BREATH_EVERY)) { // a fighting Fire Dragon breathes on the line in front of it
    const d = fighters("drake"), q = d[Math.floor(t / BREATH_EVERY) % d.length], [x, y] = pos(q.s, t);
    events.push({ k: "shot", a: "fire", x, y, x2: x + (q.s.tm === 0 ? 110 : -110), y2: y });
  }
  if (k > 0 && every(BOULDER_EVERY)) { // a fighting Catapult Wagon throws over the line
    const w = fighters("catapult"), q = w[Math.floor(t / BOULDER_EVERY) % w.length], [x, y] = pos(q.s, t);
    events.push({ k: "shot", a: "siege", x, y, x2: x + (q.s.tm === 0 ? 220 : -220), y2: y });
  }
  if (k > 0 && every(PUFF_EVERY)) { // a building levels up (castle.py `upgrade` event): the level-up puff
    const up = sc.b.filter((r) => r.length > 8), r = up[Math.floor(t / PUFF_EVERY) % up.length];
    events.push({ k: "upgrade", x: r[4], y: r[5], kind: r[1], lvl: r[8] });
  }
  const castle = [CASTLE_HP * frac, CASTLE_HP * frac];
  const g = { w: W, h: H, vw: zoom === "map" ? W : SCREEN_W, cell: CELL, cols: COLS, rows: ROWS, zy: ZONE_Y, zx: ZONE_X,
    cx: CASTLE_X, cyy: CASTLE_Y, cr: CASTLE_R, castle, cmax: CASTLE_HP, t: Math.round(t), tl: 1800, income_in: 5,
    b: sc.b, u, strikes: [], board: sc.board,
    me: { id: "me", tm: 0, gold: 500, inc: 40, strike: true, reach: 600, prices: { tower: 150 } } };
  return { g, events };
}

/** castle.py `static` as far as the HUD reads it (labels, costs, which unit each building spawns). */
export function benchStatic(): any {
  const spawns: Record<string, string | null> = { barracks: "footman", kennel: "raider", stable: "knight", quarry: "troll",
    range: "archer", archery: "bowman", mage: "wizard", workshop: "catapult", roost: "drake", aerie: "wyrm",
    tower: null, shrine: null, bank: null };
  const buildings = Object.fromEntries(ORDER.map((k) => [k, { label: k, cost: 150, unit: spawns[k], income: 2 }]));
  const units = Object.fromEntries(BENCH_KINDS.map((k) => [k, { name: k, range: 30, atk: "normal", armor: "light",
    hits: ["ground"], fly: k === "drake" || k === "wyrm", splash: 0 }]));
  return { buildings, units, matrix: { normal: { light: 1, medium: 1.5, heavy: 1, fort: 0.6 } },
    tower: { dmg: 24, range: 230, cd: 1, atk: "pierce", vs_air: 0.5, step: 50 } };
}
