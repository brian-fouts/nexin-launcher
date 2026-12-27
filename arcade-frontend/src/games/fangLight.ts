// Of Fire and Fang, torch and brazier light with buildings in the way, on the page (docs/tech/of-fire-and-fang.md LS-R1 to
// R4, R10, R11): the twin of the server's fang_light.py, tied to it by fangLight.fixture.json, and the small texture the one
// pool shader reads (art/fangMaterials.ts fangPoolLight). It works from what this page's own side knows, its static; the
// server sends no table and no shape. Map metres, y north.
import * as THREE from "three";
import { LIGHT, LIGHT_EVEN, OWN_KIND, POOL_SLOTS, poolFlickerOwn, type GroundPools } from "../art/fangMaterials";
import { boxOn, type BuildingRow, type Kind } from "./fangVillage";

export const LIGHT_BLOCKERS: ReadonlySet<Kind> = new Set<Kind>(["storehouse", "forge", "tower"]);
/** Tables made a frame at most (LS-R10); a page's first static brings them all. */
export const PER_FRAME = 2;
export type Box = readonly [number, number, number, number];
/** One light's table: LIGHT.bins pairs, where the ray enters the first box and where it leaves it. */
export type Table = Float32Array;
/** [x, y, R, lit (absent: lit)], as the static's lights. */
export type LightRow = readonly number[];
export interface Entry { x: number; y: number; r: number; tab: Table | null }

/** Squares `cull` looks at in one frame. */
export const CULL_PER_FRAME = 96;
const N = LIGHT.bins, C = LIGHT.cells, STEP = (2 * Math.PI) / N, NEVER = 1e18;
const INV_X = Float64Array.from({ length: N }, (_, k) => 1 / Math.cos(k * STEP) || NEVER);
const INV_Y = Float64Array.from({ length: N }, (_, k) => (k ? 1 / Math.sin(k * STEP) : NEVER));

const OPEN = 2, WAITS = 1, FAR = THREE.DataUtils.toHalfFloat(LIGHT.far);
const LOW = new Float64Array(POOL_SLOTS), HIGH = new Float64Array(POOL_SLOTS), US = new Int32Array(POOL_SLOTS), VS = new Int32Array(POOL_SLOTS); // `cull`'s own
const COS = Float64Array.from({ length: N }, (_, k) => Math.cos(k * STEP)), SIN = Float64Array.from({ length: N }, (_, k) => Math.sin(k * STEP));

const blocks = (r: BuildingRow) => LIGHT_BLOCKERS.has(r.kind) && r.hp > 0 && r.solid !== false;
/** The boxes that block light: BOX as drawn in the footprint's middle, turned with it (rubble and ghost sites don't). */
export function lightBoxes(rows: readonly BuildingRow[]): Box[] {
  const out: Box[] = [];
  for (const r of rows) {
    if (!blocks(r)) continue;
    const [x0, y0, x1, y1] = boxOn(r.kind, r)!;
    out.push([x0, y0, x1, y1]);
  }
  return out.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}
/** Those of `boxes` a light's disc touches, without one it stands in. */
export function inReach(x: number, y: number, r: number, boxes: readonly Box[]): Box[] {
  return boxes.filter((b) => {
    const dx = Math.max(b[0] - x, 0, x - b[2]), dy = Math.max(b[1] - y, 0, y - b[3]), d2 = dx * dx + dy * dy;
    return d2 > 0 && d2 < r * r;
  });
}
const turnOf = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
/** A light's table, into `out`. */
export function lightTable(x: number, y: number, boxes: readonly Box[], out: Table = new Float32Array(2 * N)): Table {
  out.fill(LIGHT.far);
  for (const b of boxes) {
    const x0 = b[0] - x, y0 = b[1] - y, x1 = b[2] - x, y1 = b[3] - y, mid = Math.atan2(y0 + y1, x0 + x1);
    const t = [turnOf(Math.atan2(y0, x0) - mid), turnOf(Math.atan2(y0, x1) - mid), turnOf(Math.atan2(y1, x0) - mid), turnOf(Math.atan2(y1, x1) - mid)];
    for (let q = Math.floor((mid + Math.min(...t)) / STEP), end = Math.ceil((mid + Math.max(...t)) / STEP); q <= end; q++) {
      const k = q & (N - 1), a = x0 * INV_X[k], c = x1 * INV_X[k], d = y0 * INV_Y[k], e = y1 * INV_Y[k];
      const t0 = Math.max(Math.min(a, c), Math.min(d, e)), t1 = Math.min(Math.max(a, c), Math.max(d, e));
      if (t0 > 0 && t0 < t1 && t0 < out[2 * k]) { out[2 * k] = t0; out[2 * k + 1] = t1; }
    }
  }
  return out;
}
/** Does the light of `tab` reach the spot (dx, dy), d metres from it? */
export function clearOf(tab: Table, dx: number, dy: number, d: number): boolean {
  const k = Math.floor(Math.atan2(dy, dx) / STEP + N + 0.5) & (N - 1);
  return d <= tab[2 * k] + LIGHT.face || d < tab[2 * k + 1] - LIGHT.skin;
}
/** The one rule (LS-R1): the light the lit `entries` give at (x, y): 0, or 0.4 and up. */
export function lightAt(entries: readonly Entry[], x: number, y: number): number {
  let best = 0, cut = 0;
  for (const e of entries) {
    const dx = x - e.x, dy = y - e.y, d2 = dx * dx + dy * dy, r2 = e.r * e.r;
    if (d2 > r2) continue;
    const p = 1 - (LIGHT.fall * d2) / r2;
    if (p <= best) continue;
    if (!e.tab || clearOf(e.tab, dx, dy, Math.sqrt(d2))) best = p;
    else if (p > cut) cut = p;
  }
  return best >= cut || best >= LIGHT.close ? best : 0;
}
/** The lights of a static with their tables, the unlit ones left out (tests, the bench). */
export function lightEntries(lights: readonly LightRow[], boxes: readonly Box[]): Entry[] {
  return lights.filter((l) => l[3] !== 0).map(([x, y, r]) => { const near = inReach(x, y, r, boxes); return { x, y, r, tab: near.length ? lightTable(x, y, near) : null }; });
}

/** atan2 to 0.0002 (0.02 of a ray), as the shader's (fangAtan): Math.atan2 was most of what a light's squares cost. */
function atan(y: number, x: number): number {
  const a = Math.abs(x), b = Math.abs(y), m = a > b ? b / a : b > 0 ? a / b : 0, s = m * m; let r = ((-0.0464964749 * s + 0.15931422) * s - 0.327622764) * s * m + m;
  if (b > a) r = Math.PI / 2 - r;
  if (x < 0) r = Math.PI - r;
  return y < 0 ? -r : r;
}
const LEAST = new Float64Array(N / 8); // the nearest box over eight rays each
/** Does one of the rays from..to of `tab` meet a box nearer than `far`? */
function anyNear(tab: Table, from: number, to: number, far: number): boolean {
  for (let q = from; q <= to;) {
    const k = q & (N - 1);
    if (!(k & 7) && q + 7 <= to) { if (LEAST[k >> 3] < far) return true; q += 8; } else { if (tab[2 * k] < far) return true; q++; }
  }
  return false;
}
let LO: Float64Array = new Float64Array(2 * C + 2), HI: Float64Array = new Float64Array(2 * C + 2); // the rays of the corners along a row of squares' lower and upper side

/** Does a light's disc meet the ground the picture shows (map x0, y0, x1, y1)? */
export const discMeets = (l: LightRow, v: Box) => { const dx = Math.max(v[0] - l[0], 0, l[0] - v[2]), dy = Math.max(v[1] - l[1], 0, l[1] - v[3]); return dx * dx + dy * dy < l[2] * l[2]; };

/** What the shadows of a static are made of, as a text: the lights in it and what stands in light's way. `set` is for a change of this
 *  alone (LS-R10): a wall hit or a building's health is none. */
export const lightsKey = (lights: readonly LightRow[], rows: readonly BuildingRow[]) => `${lights.map(String).join(";")}|${rows.filter(blocks).map((r) => `${r.kind} ${boxOn(r.kind, r)}`).sort().join(";")}`;

/** The torch shadows of a page: a table a light, kept while the light and what stands in its way stay the same, and the
 *  texture. A light keeps its row and its pool slot; one whose disc the picture doesn't meet gets R 0 (`place`). */
export class LightShadows {
  /** A texel a ray: its own pair and the next ray's, so the shader looks once a pool. */
  readonly data = new Uint16Array(4 * N * POOL_SLOTS);
  readonly texture = new THREE.DataTexture(this.data, N, POOL_SLOTS, THREE.RGBAFormat, THREE.HalfFloatType);
  /** Per square of LIGHT.cell m, wrapped: the lights that reach it (but for those `cull` leaves out), those of them that something may cut there, the
   *  building in whose middle it lies (OWN_KIND and its box's sides), by which its walls know whose they are, and the light likely to be the strongest
   *  clear one, for the shader to begin with. */
  readonly cells = new Uint32Array(4 * C * C);
  readonly cellTexture = new THREE.DataTexture(this.cells, C, C, THREE.RGBAIntegerFormat, THREE.UnsignedIntType);
  private near = new Uint32Array(2 * C * C); // every light that reaches a square, and may be cut there
  private gains = new Float32Array(POOL_SLOTS); // by slot, 0: not known yet
  private stale = new Uint8Array(C * C); // a square's state: OPEN something changed in it, WAITS for `cull`, 0 done
  private opened = false; // is a square OPEN
  private waits = 0; // how many WAIT
  private unread = 0; // lights that came since `cull` last looked at a square: all of theirs still wait for it
  private at = 0; // where `cull` goes on
  private whole = false; // the next `place` may take the time to do them all (the load gate)
  private spans: (readonly [number, number, number, number] | null)[] = new Array(POOL_SLOTS).fill(null); // by slot: its disc's squares, u0, u1, v0, v1
  private towers: Box[] = [];
  private rows: { made: boolean; due: boolean; spot: string; tab: Table }[] = Array.from({ length: POOL_SLOTS }, () => ({ made: false, due: false, spot: "", tab: new Float32Array(2 * N) }));
  private lights: (LightRow | undefined)[] = []; // by slot
  private from: number[] = []; // a slot's light in the list `set` was given
  private boxes: Box[] = [];
  private todo: number[] = [];
  private tabled = false; // this frame made tables: `cull` waits for the next
  private busy = false; // `set` had this frame: its tables start with the next
  private skipped = false; // the last `step` left the tables to this one
  private owned = "";
  /** Tables made so far (tests, the bench). */
  built = 0;
  constructor() { this.texture.minFilter = this.texture.magFilter = THREE.NearestFilter; this.texture.generateMipmaps = false;
    const c = this.cellTexture; c.internalFormat = "RGBA32UI"; c.minFilter = c.magFilter = THREE.NearestFilter; c.generateMipmaps = false;
    this.texture.needsUpdate = c.needsUpdate = true; } // there before the first light: a GPU draws nothing with a whole-number texture missing

  /** What this side knows now: lights as the static's, buildings as rows. A light shows at once, its table comes with `step`,
   *  every frame's; all that changed is made at once with `all` (the load gate). */
  set(lights: readonly LightRow[], rows: readonly BuildingRow[], all = false) {
    const spotOf = (l: LightRow) => `${l[0]},${l[1]},${l[2]}`, held = new Map(this.rows.map((r, i) => [r.spot, i])), fresh: number[] = [], had = this.boxes;
    this.boxes = lightBoxes(rows); const same = (a: Box[], b: Box[]) => { const k = new Set(b.map(String)); return a.filter((q) => !k.has(String(q))); }, moved = [...same(had, this.boxes), ...same(this.boxes, had)]; // boxes that came or went
    this.towers = lightBoxes(rows.filter((r) => r.kind === "tower")); this.own(rows); this.todo = []; this.lights = new Array(POOL_SLOTS).fill(undefined); this.from = [];
    const put = (i: number, n: number) => { this.lights[i] = lights[n]; this.from[i] = n; };
    lights.forEach((l, n) => { if (l[3] === 0) return; const i = held.get(spotOf(l)); if (i === undefined || this.lights[i]) fresh.push(n); else put(i, n); }); // the others keep their rows when one goes out
    for (let i = 0; i < POOL_SLOTS && fresh.length; i++) if (!this.lights[i]) put(i, fresh.shift()!);
    for (let i = 0; i < POOL_SLOTS; i++) { // a light that came or went shows at once; its table follows
      const l = this.lights[i], spot = l ? spotOf(l) : "", row = this.rows[i];
      if (spot !== row.spot) { this.clear(i); row.spot = spot; row.made = false; row.due = !!l; this.gains[i] = 0; if (l) { this.mark(i, l, null); this.unread |= 1 << i; } }
      else if (l && moved.length && inReach(l[0], l[1], l[2], moved).length) row.due = true;
      if (row.due) this.todo.push(i);
    }
    if (all) { this.whole = true; this.step(POOL_SLOTS); } else this.busy = true;
    this.open();
  }
  /** The next tables (a frame's worth), and one upload for them. */
  step(n = PER_FRAME) {
    const wait = this.busy && !this.skipped && n === PER_FRAME; // one frame at most, or a `set` every frame would put them off for good
    this.busy = false; this.skipped = wait; if (wait) return;
    if (!this.todo.length) return;
    for (const i of this.todo.splice(0, n)) {
      const row = this.rows[i], l = this.lights[i]!, near = inReach(l[0], l[1], l[2], this.boxes), at = 4 * N * i;
      row.due = false;
      if (near.length) { lightTable(l[0], l[1], near, row.tab); this.built++; }
      else row.tab.fill(LIGHT.far);
      this.mark(i, l, near.length ? row.tab : null, row.made); row.made = true;
      for (let k = 0; k < N; k++) {
        const t = row.tab, clear = t[2 * k] >= LIGHT.far, enter = clear ? FAR : THREE.DataUtils.toHalfFloat(t[2 * k]), leave = clear ? FAR : THREE.DataUtils.toHalfFloat(this.inTower(l, t, k) ? -t[2 * k + 1] : t[2 * k + 1]);
        const own = at + 4 * k, last = at + 4 * ((k + N - 1) & (N - 1)) + 2, d = this.data; d[own] = d[last] = enter; d[own + 1] = d[last + 1] = leave;
      }
    }
    this.texture.needsUpdate = this.tabled = true; this.open();
  }
  /** Is it a watchtower that ray k meets first? (The drawn ground under one: art/fangMaterials.ts fangClear.) */
  private inTower([x, y]: LightRow, tab: Table, k: number): boolean {
    if (tab[2 * k] >= LIGHT.far) return false;
    const m = (tab[2 * k] + tab[2 * k + 1]) / 2, px = x + m * COS[k], py = y + m * SIN[k];
    return this.towers.some((b) => px > b[0] && px < b[2] && py > b[1] && py < b[3]);
  }
  /** The buildings' own numbers, in the squares round their middles (a middle may lie on a line). */
  private own(rows: readonly BuildingRow[]) {
    const c = this.cells, S = LIGHT.cell, own = rows.filter(blocks).map((r) => ({ b: boxOn(r.kind, r)!, k: OWN_KIND[r.kind as keyof typeof OWN_KIND] })), sig = own.map((o) => `${o.k},${o.b}`).sort().join(";");
    if (sig === this.owned) return;
    this.owned = sig; this.cellTexture.needsUpdate = true;
    for (let k = 2; k < c.length; k += 4) c[k] = 0;
    for (const { b: [x0, y0, x1, y1], k } of own) for (const dx of [-0.5, 0.5]) for (const dy of [-0.5, 0.5]) {
      const u = Math.floor(((x0 + x1) / 2 + dx) / S) & (C - 1), v = Math.floor(((y0 + y1) / 2 + dy) / S) & (C - 1);
      c[4 * (v * C + u) + 2] = k | (Math.round((x1 - x0) * 10) << 2) | (Math.round((y1 - y0) * 10) << 10);
    }
  }
  /** Takes light i out of its squares. */
  private clear(i: number) {
    const s = this.spans[i], c = this.near, bit = 1 << i; if (!s) return;
    this.touch(i); this.spans[i] = null;
    for (let v = s[2]; v <= s[3]; v++) for (let u = s[0], w = (v & (C - 1)) * C; u <= s[1]; u++) { const k = 2 * (w + (u & (C - 1))); c[k] &= ~bit; c[k + 1] &= ~bit; }
  }
  /** Light i's bits in the squares: never one too few (LS-R10: what the shader need not look at). `had`: it had a table before,
   *  so only squares where the answer changes are written again. */
  private mark(i: number, [x, y, R]: LightRow, tab: Table | null, had = false) {
    const c = this.near, st = this.stale, bit = 1 << i, S = LIGHT.cell, r = R + 0.02, v0 = Math.floor((y - r) / S), v1 = Math.floor((y + r) / S), uA = Math.floor((x - r) / S), uB = Math.floor((x + r) / S);
    this.spans[i] = [uA, uB, v0, v1]; this.opened = true;
    let near = Infinity;
    const corners = (to: Float64Array, v: number) => { for (let u = uA - 1; u <= uB + 1; u++) to[u - uA + 1] = atan(v * S - y, u * S - x) / STEP; };
    if (tab) {
      for (let k = 0; k < N; k += 8) { let m = Infinity; for (let j = 0; j < 8; j++) if (tab[2 * (k + j)] < m) m = tab[2 * (k + j)]; LEAST[k >> 3] = m; if (m < near) near = m; }
      corners(HI, v0);
    }
    for (let v = v0; v <= v1; v++) {
      const row = (v & (C - 1)) * C, b0 = v * S - y, b1 = b0 + S, ny = Math.max(b0, 0, -b1), w = Math.sqrt(Math.max(0, r * r - ny * ny)), u0 = Math.ceil((x - w) / S) - 1, end = Math.floor((x + w) / S);
      if (!tab && !had) { // a light that shows, its table to come: a dusk marks all of them on one frame
        for (let u = u0; u <= end; u++) { const q = row + (u & (C - 1)); c[2 * q] |= bit; c[2 * q + 1] &= ~bit; st[q] = OPEN; }
        continue;
      }
      if (!tab) {
        for (let u = u0; u <= end; u++) { const q = row + (u & (C - 1)), k = 2 * q, was = c[k + 1] & bit; c[k] |= bit; c[k + 1] &= ~bit; if (was) st[q] = OPEN; }
        continue;
      }
      const lo = HI, hi = LO, up = b0 > 0, down = b1 < 0, ey = -b0 > b1 ? -b0 : b1; LO = lo; HI = hi; corners(hi, v + 1);
      for (let u = u0; u <= end; u++) {
        const q = row + (u & (C - 1)), k = 2 * q, a0 = u * S - x, a1 = a0 + S, ex = -a0 > a1 ? -a0 : a1, far = Math.sqrt(ex * ex + ey * ey) + 0.05 - LIGHT.face + LIGHT.soft / 2; let on = 0;
        if (near < far) { // else nothing stands as near to it as that. May the light be cut, its soft edge counted, anywhere in the square?
          const right = a0 > 0, left = a1 < 0, m = u - uA + 1; let a = 0, b: number = N;
          if (up) { a = left ? hi[m + 1] : lo[m + 1]; b = right ? hi[m] : lo[m]; } // between its two outer corners as the light sees them, anticlockwise
          else if (down) { a = left || !right ? hi[m] : lo[m]; b = left ? lo[m + 1] : hi[m + 1]; }
          else if (right) { a = lo[m]; b = hi[m]; } else if (left) { a = hi[m + 1]; b = lo[m + 1]; }
          if (b < a) b += N;
          if (up || down || right || left ? anyNear(tab, Math.floor(a) - 1, Math.ceil(b) + 1, far) : true) on = bit; // its own square: every ray
        }
        const was = c[k + 1] & bit; c[k] |= bit; if (was !== on) c[k + 1] ^= bit;
        if (!had || was !== on) st[q] = OPEN;
      }
    }
  }
  /** Something changed in light i's squares. */
  private touch(i: number) {
    const s = this.spans[i]; if (!s) return;
    this.opened = true;
    for (let v = s[2]; v <= s[3]; v++) for (let u = s[0], w = (v & (C - 1)) * C; u <= s[1]; u++) this.stale[w + (u & (C - 1))] = OPEN;
  }
  /** Light i got brighter or dimmer: `cull` looks again at the squares it is done with, but for those with one light. The others
   *  still hold every light. */
  private regain(i: number) {
    const s = this.spans[i], st = this.stale, near = this.near; if (!s) return;
    for (let v = s[2]; v <= s[3]; v++) for (let u = s[0], w = (v & (C - 1)) * C; u <= s[1]; u++) {
      const q = w + (u & (C - 1)), reach = near[2 * q];
      if (st[q] === 0 && reach & (reach - 1)) { st[q] = OPEN; this.opened = true; }
    }
  }
  /** Writes the changed squares with every light that reaches them: always right, only slower to draw, until `cull` comes by. */
  private open() {
    if (!this.opened) return;
    const c = this.cells, near = this.near, st = this.stale; let waits = 0;
    for (let q = 0; q < C * C; q++) {
      if (st[q] === OPEN) {
        const reach = near[2 * q]; c[4 * q] = reach; c[4 * q + 1] = near[2 * q + 1]; c[4 * q + 3] = reach ? 31 - Math.clz32(reach & -reach) : 0;
        st[q] = reach & (reach - 1) ? WAITS : 0;
      }
      waits += st[q];
    }
    this.opened = false; this.waits = waits; this.cellTexture.needsUpdate = true;
  }
  /** Leaves a light out of a square where another one is clear all over it, at its weakest there as strong as this one at its
   *  strongest, and no dimmer: by the one rule a light weaker than a clear one never changes the answer. A light that may be cut there goes only when it is
   *  LIGHT_EVEN weaker: nearer than that it still draws half of the soft line. At most `n` squares. */
  private cull(n: number) {
    if (!this.waits) return;
    this.unread = 0;
    this.cellTexture.needsUpdate = true;
    const S = LIGHT.cell, c = this.cells, low = LOW, high = HIGH, us = US, vs = VS, on: number[] = [];
    for (; n > 0 && this.waits > 0; this.at = (this.at + 1) & (C * C - 1)) {
      const q = this.at; if (this.stale[q] !== WAITS) continue;
      this.stale[q] = 0; this.waits--; n--;
      const reach = this.near[2 * q], cut = this.near[2 * q + 1]; let keep = reach, first = 0, top = -Infinity, best = -Infinity; on.length = 0;
      for (let i = 0; i < POOL_SLOTS; i++) if ((reach >>> i) & 1) {
        const l = this.lights[i]!, s = this.spans[i]!, x = l[0], y = l[1], r = l[2], u0 = s[0], v0 = s[2], u = u0 + (((q & (C - 1)) - u0) & (C - 1)), v = v0 + ((Math.floor(q / C) - v0) & (C - 1)); // the square itself, not one a wrap away
        const x0 = u * S - x, y0 = v * S - y, x1 = x0 + S, y1 = y0 + S, a = Math.max(x0, 0, -x1), b = Math.max(y0, 0, -y1), d = Math.max(-x0, x1), e = Math.max(-y0, y1), far = d * d + e * e;
        us[i] = u; vs[i] = v; high[i] = 1 - (LIGHT.fall * (a * a + b * b)) / (r * r);
        low[i] = this.gains[i] > 0 && this.rows[i].made && !((cut >>> i) & 1) && far < r * r ? 1 - (LIGHT.fall * far) / (r * r) : -Infinity; // -Infinity: it leaves nobody out
        if (low[i] > best) best = low[i];
        on.push(i);
        const mid = high[i] - (((cut >>> i) & 1) ? 1 : 0); if (mid > top) { top = mid; first = i; }
      }
      for (const i of on) {
        const need = high[i] + ((cut >>> i) & 1) * LIGHT_EVEN, gain = this.gains[i] - 0.002, u = us[i], v = vs[i];
        if (need > best || this.gains[i] <= 0) continue; // not even the best of them does it: most lights, most squares
        for (const j of on) if (low[j] >= need && j !== i && this.gains[j] >= gain && us[j] === u && vs[j] === v) { keep &= ~(1 << i); break; }
      }
      c[4 * q] = keep; c[4 * q + 1] = cut & keep; c[4 * q + 3] = first;
    }
  }
  /** Hands the shader what it needs; its materials compile with torchShadows. */
  bind(u: GroundPools) { u.gPoolCut.value = this.texture; u.gPoolCell.value = this.cellTexture; }
  /** The pool slots, off (R 0) when the light's disc doesn't meet the ground in the picture; what a slot holds is the caller's
   *  (`put`: position, gain, phase of light i of the list given to `set`). Returns how many are on. */
  place(u: GroundPools, view: Box | null, put: (i: number, pos: THREE.Vector4, k: THREE.Vector2) => void): number {
    let n = 0;
    for (let i = 0; i < POOL_SLOTS; i++) {
      const l = this.lights[i], p = u.gPoolPos.value[i];
      if (!l || (view && !discMeets(l, view))) { p.w = 0; continue; }
      const k = u.gPoolK.value[i]; put(this.from[i], p, k); n++;
      p.y = k.x; k.y = poolFlickerOwn(u.gPoolTime.value, k.y); // what the shader needs of them: the gain (not the flame's height), and the flicker now (not its phase)
      if (Math.abs(this.gains[i] - k.x) > 0.001) { this.gains[i] = k.x; if (!((this.unread >>> i) & 1)) this.regain(i); }
    }
    this.open(); if (this.whole || !(this.tabled || this.todo.length)) this.cull(this.whole ? C * C : CULL_PER_FRAME); // not beside the tables: the next would open its squares again
    this.whole = this.tabled = false;
    return n;
  }
  /** Does a building stand between the light at (lx, ly) and the spot (x, y), as this page draws it? No light there, or its table isn't made yet: no. */
  cuts(lx: number, ly: number, x: number, y: number): boolean {
    for (let i = 0; i < this.lights.length; i++) {
      const l = this.lights[i], r = this.rows[i]; if (!l || !r.made || !r.tab || Math.abs(l[0] - lx) > 0.3 || Math.abs(l[1] - ly) > 0.3) continue;
      return !clearOf(r.tab, x - l[0], y - l[1], Math.hypot(x - l[0], y - l[1]));
    }
    return false;
  }
  /** Is (x, y) in a shadow this page draws: in reach of a light, and by the one rule lit by none? A light whose table isn't made yet cuts nothing. */
  hides(x: number, y: number): boolean {
    const near: Entry[] = [];
    this.lights.forEach((l, i) => { if (l && Math.hypot(x - l[0], y - l[1]) <= l[2]) near.push({ x: l[0], y: l[1], r: l[2], tab: this.rows[i].made ? this.rows[i].tab : null }); });
    return near.length > 0 && lightAt(near, x, y) === 0;
  }
  dispose() { this.texture.dispose(); this.cellTexture.dispose(); }
}
