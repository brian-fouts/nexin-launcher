// Of Fire and Fang, torch and brazier light with buildings in the way, on the page (docs/tech/of-fire-and-fang.md LS-R1 to
// R4, R10, R11): the twin of the server's fang_light.py, tied to it by fangLight.fixture.json, and the small texture the one
// pool shader reads (art/fangMaterials.ts fangPoolLight). It works from what this page's own side knows, its static; the
// server sends no table and no shape. Map metres, y north. Not used by a match yet (step 39), only by the light bench.
import * as THREE from "three";
import { LIGHT, OWN_KIND, POOL_SLOTS, poolFlickerOwn, type GroundPools } from "../art/fangMaterials";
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

const N = LIGHT.bins, C = LIGHT.cells, STEP = (2 * Math.PI) / N, NEVER = 1e18;
const INV_X = Float64Array.from({ length: N }, (_, k) => 1 / Math.cos(k * STEP) || NEVER);
const INV_Y = Float64Array.from({ length: N }, (_, k) => (k ? 1 / Math.sin(k * STEP) : NEVER));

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

/** May the light of `tab` be cut, its soft edge counted, anywhere in the square x0..x1, y0..y1 about the light? */
function cutIn(tab: Table, x0: number, y0: number, x1: number, y1: number): boolean {
  const far = Math.hypot(Math.max(-x0, x1), Math.max(-y0, y1)) + 0.05 - LIGHT.face + LIGHT.soft / 2;
  let from = 0, to = N - 1; // the light's own square: every ray
  if (x0 > 0 || x1 < 0 || y0 > 0 || y1 < 0) {
    const mid = Math.atan2(y0 + y1, x0 + x1), t = [turnOf(Math.atan2(y0, x0) - mid), turnOf(Math.atan2(y0, x1) - mid), turnOf(Math.atan2(y1, x0) - mid), turnOf(Math.atan2(y1, x1) - mid)];
    from = Math.floor((mid + Math.min(...t)) / STEP) - 1; to = Math.ceil((mid + Math.max(...t)) / STEP) + 1;
  }
  for (let q = from; q <= to; q++) if (tab[2 * (q & (N - 1))] < far) return true;
  return false;
}

/** Does a light's disc meet the ground the picture shows (map x0, y0, x1, y1)? */
export const discMeets = (l: LightRow, v: Box) => { const dx = Math.max(v[0] - l[0], 0, l[0] - v[2]), dy = Math.max(v[1] - l[1], 0, l[1] - v[3]); return dx * dx + dy * dy < l[2] * l[2]; };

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
  private stale = new Uint8Array(C * C); // squares `cull` must look at again
  private dirty = false;
  private spans: (readonly [number, number, number, number] | null)[] = new Array(POOL_SLOTS).fill(null); // by slot: its disc's squares, u0, u1, v0, v1
  private towers: Box[] = [];
  private rows: { key: string; spot: string; tab: Table }[] = Array.from({ length: POOL_SLOTS }, () => ({ key: "", spot: "", tab: new Float32Array(2 * N) }));
  private lights: (LightRow | undefined)[] = []; // by slot
  private from: number[] = []; // a slot's light in the list `set` was given
  private boxes: Box[] = [];
  private todo: number[] = [];
  private owned = "";
  /** Tables made so far (tests, the bench). */
  built = 0;
  constructor() { this.texture.minFilter = this.texture.magFilter = THREE.NearestFilter; this.texture.generateMipmaps = false;
    const c = this.cellTexture; c.internalFormat = "RGBA32UI"; c.minFilter = c.magFilter = THREE.NearestFilter; c.generateMipmaps = false; }

  /** What this side knows now: lights as the static's, buildings as rows. All that changed is made at once with `all`. */
  set(lights: readonly LightRow[], rows: readonly BuildingRow[], all = false) {
    const spotOf = (l: LightRow) => `${l[0]},${l[1]},${l[2]}`, held = new Map(this.rows.map((r, i) => [r.spot, i])), fresh: number[] = [];
    this.boxes = lightBoxes(rows); this.towers = lightBoxes(rows.filter((r) => r.kind === "tower")); this.own(rows); this.todo = []; this.lights = new Array(POOL_SLOTS).fill(undefined); this.from = [];
    const put = (i: number, n: number) => { this.lights[i] = lights[n]; this.from[i] = n; };
    lights.forEach((l, n) => { if (l[3] === 0) return; const i = held.get(spotOf(l)); if (i === undefined || this.lights[i]) fresh.push(n); else put(i, n); }); // the others keep their rows when one goes out
    for (let i = 0; i < POOL_SLOTS && fresh.length; i++) if (!this.lights[i]) put(i, fresh.shift()!);
    for (let i = 0; i < POOL_SLOTS; i++) { // a light that came or went shows at once; its table follows
      const l = this.lights[i], spot = l ? spotOf(l) : "", row = this.rows[i];
      if (spot !== row.spot) { row.spot = spot; row.key = ""; this.gains[i] = 0; this.mark(i, l, null); }
      if (l && this.keyOf(l) !== row.key) this.todo.push(i);
    }
    this.step(all ? POOL_SLOTS : PER_FRAME); this.cull();
  }
  private keyOf([x, y, r]: LightRow) { return `${x},${y},${r}|${inReach(x, y, r, this.boxes).join(";")}`; }
  /** The next tables (a frame's worth), and one upload for them. */
  step(n = PER_FRAME) {
    if (!this.todo.length) return;
    for (const i of this.todo.splice(0, n)) {
      const row = this.rows[i], l = this.lights[i]!, near = inReach(l[0], l[1], l[2], this.boxes), at = 4 * N * i;
      row.key = this.keyOf(l);
      if (near.length) { lightTable(l[0], l[1], near, row.tab); this.built++; }
      else row.tab.fill(LIGHT.far);
      this.mark(i, l, near.length ? row.tab : null);
      for (let k = 0; k < N; k++) for (let h = 0; h < 2; h++) { const v = THREE.DataUtils.toHalfFloat(h && this.inTower(l, row.tab, k) ? -row.tab[2 * k + 1] : row.tab[2 * k + h]); this.data[at + 4 * k + h] = v; this.data[at + 4 * ((k + N - 1) & (N - 1)) + 2 + h] = v; }
    }
    this.texture.needsUpdate = true; this.cull();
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
  /** Light i's bits in the squares: never one too few (LS-R10: what the shader need not look at). */
  private mark(i: number, l: LightRow | undefined, tab: Table | null) {
    const c = this.near, bit = 2 ** i, S = LIGHT.cell; this.touch(i);
    const was = this.spans[i]; if (was) for (let v = was[2]; v <= was[3]; v++) for (let u = was[0]; u <= was[1]; u++) { const k = 2 * ((v & (C - 1)) * C + (u & (C - 1))); c[k] &= ~bit; c[k + 1] &= ~bit; }
    this.spans[i] = null; if (!l) return;
    const [x, y] = l, r = l[2] + 0.02, span = this.spans[i] = [Math.floor((x - r) / S), Math.floor((x + r) / S), Math.floor((y - r) / S), Math.floor((y + r) / S)] as const; this.touch(i);
    for (let v = span[2]; v <= span[3]; v++) for (let u = span[0]; u <= span[1]; u++) {
      const x0 = u * S - x, y0 = v * S - y, x1 = x0 + S, y1 = y0 + S, nx = Math.max(x0, 0, -x1), ny = Math.max(y0, 0, -y1);
      if (nx * nx + ny * ny > r * r) continue;
      const k = 2 * ((v & (C - 1)) * C + (u & (C - 1))); c[k] |= bit;
      if (tab && cutIn(tab, x0, y0, x1, y1)) c[k + 1] |= bit;
    }
  }
  /** Light i's squares are to be looked at again. */
  private touch(i: number) {
    const s = this.spans[i]; this.dirty = true;
    if (s) for (let v = s[2]; v <= s[3]; v++) for (let u = s[0]; u <= s[1]; u++) this.stale[(v & (C - 1)) * C + (u & (C - 1))] = 1;
  }
  /** Leaves a light out of a square where another one is clear all over it, at its weakest there as strong as this one at its
   *  strongest, and no dimmer: by the one rule a light weaker than a clear one never changes the answer. */
  private cull() {
    if (!this.dirty) return;
    this.dirty = false; this.cellTexture.needsUpdate = true;
    const S = LIGHT.cell, c = this.cells, low = new Float64Array(POOL_SLOTS), high = new Float64Array(POOL_SLOTS), us = new Int32Array(POOL_SLOTS), vs = new Int32Array(POOL_SLOTS), on: number[] = [];
    for (let q = 0; q < C * C; q++) {
      if (!this.stale[q]) continue;
      this.stale[q] = 0;
      const reach = this.near[2 * q], cut = this.near[2 * q + 1]; let keep = reach, first = 31 - Math.clz32(reach & -reach); on.length = 0;
      if (reach & (reach - 1)) {
        let top = -Infinity;
        for (let i = 0; i < POOL_SLOTS; i++) if ((reach >>> i) & 1) {
          const [x, y, r] = this.lights[i]!, [u0, , v0] = this.spans[i]!, u = u0 + (((q & (C - 1)) - u0) & (C - 1)), v = v0 + ((Math.floor(q / C) - v0) & (C - 1)); // the square itself, not one a wrap away
          const x0 = u * S - x, y0 = v * S - y, x1 = x0 + S, y1 = y0 + S, a = Math.max(x0, 0, -x1), b = Math.max(y0, 0, -y1), d = Math.max(-x0, x1), e = Math.max(-y0, y1), far = d * d + e * e;
          us[i] = u; vs[i] = v; high[i] = 1 - (LIGHT.fall * (a * a + b * b)) / (r * r);
          low[i] = this.gains[i] > 0 && this.rows[i].key && !((cut >>> i) & 1) && far < r * r ? 1 - (LIGHT.fall * far) / (r * r) : -Infinity; // -Infinity: it leaves nobody out
          on.push(i);
          const mid = high[i] - (((cut >>> i) & 1) ? 1 : 0); if (mid > top) { top = mid; first = i; }
        }
        for (const i of on) for (const j of on) if (j !== i && low[j] >= high[i] && this.gains[i] > 0 && this.gains[j] >= this.gains[i] - 0.002 && us[j] === us[i] && vs[j] === vs[i]) { keep &= ~(1 << i); break; }
      }
      c[4 * q] = keep; c[4 * q + 1] = cut & keep; c[4 * q + 3] = Math.max(0, first);
    }
  }
  /** Hands the shader what it needs; its materials are compiled with torchShadows. */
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
      if (Math.abs(this.gains[i] - k.x) > 0.001) { this.gains[i] = k.x; this.touch(i); }
    }
    this.cull();
    return n;
  }
  dispose() { this.texture.dispose(); this.cellTexture.dispose(); }
}
