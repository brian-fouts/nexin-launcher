// Capture the Flag flag rooms (level art plan 2026-12-11 step 6; brief docs/art/flintlock-flags.md "Flag rooms",
// "Braziers"; tech L1, L2, L5, L6, A1). No ring, no disc: each room is the team flag on its stand, two team banners on
// poles behind it and two stone braziers burning in front of it. DOM-free and three-free (tested in
// flintlockRooms.test.ts): where every piece stands, the braziers' and poles' mesh data in the arena's own stone set
// (stone_fire_pit geometry, its textures never shipped), the flag sway, and the braziers' pooled fire (fixed rates on
// the shared td/render/particles.ts pool, one reused emit record: nothing allocated per frame).
import type { Layout, MeshData, Placement } from "./flintlockArena";
import type { TexSet } from "./flintlockArenaTextures";
import type { KitMesh } from "./flintlockKit";

/** The geometry-only brazier (stone_fire_pit, Poly Haven CC0, decimated to 387 tris; UVs and colour map dropped). */
export const BRAZIER_PATH = "art-textures/flintlock/brazier.glb";
/** Kit flag (Kenney Castle Kit) and banner triangle counts (checked against the GLBs in the test), for the L2 counter. */
export const FLAG_TRIS = 144, BANNER_TRIS = 68;
/** Draw calls of the flag rooms: base flags (one per team material) + banners (one per team) + the room stone mesh. */
export const ROOM_PROP_CALLS = 4, ROOM_CALLS = 5;

export const ROOM = {
  flagH: 125, // the base flag, pole foot to finial
  carried: 0.55, // the carried flag is the same model and material at this scale
  bannerH: 88, // the banner cloth's height (kit 2.17 tall, 0.63 wide)
  bannerTop: 142, // the cloth hangs from the crossbar at this height
  poleH: 150, poleR: 2.4, poleSides: 8, barHalf: 17, barH: 3,
  brazierD: 56, // across the stone ring (kit 1.445)
  /** Room offsets from the flag, as parts of the capture radius: banners behind (-z, away from the game camera, so the
   *  flag never hides them), braziers at the front corners. */
  bannerX: 0.6, bannerZ: -0.9, brazierX: 0.8, brazierZ: 0.62,
  /** Ash bed inside the ring (stone_fire_pit: r < 0.42 of the 0.72 radius, flat at the bottom): drawn dark. */
  ashR: 0.42, ashY: 0.06, ashShade: 0.22, stoneShade: 0.78, // fire-darkened stones, under the arena's stone colour
} as const;

/** The kit flag's cloth hangs along local -z: turned so it faces the game camera (+z) instead of standing edge-on to it,
 *  team 0's cloth flying west, team 1's east (mirror rooms). */
export const FLAG_YAW = [Math.PI / 2, -Math.PI / 2];
/** Slow sway: a yaw of at most ±8° (brief) around the facing, one cycle every ~8 s. Never spins. */
export const SWAY_RAD = 0.135, SWAY_MS = 1300; // 7.7°
export function flagSway(now: number, team: number): number {
  return FLAG_YAW[team] + SWAY_RAD * Math.sin(now / SWAY_MS + team * 1.7);
}

/** The carried flag's side (step 6 live FAIL: trailing straight behind a carrier running north or south, the cloth
 *  was edge-on to the steep camera and only the pole showed). The cloth always faces the camera like the base flags and
 *  trails on the side away from the run along x: -1 flies west (running east), +1 east. Flips only once the run along x
 *  is clear (|cos a| > 0.3), so it never flickers on a north-south run. */
export function carriedSide(a: number, side: number): number {
  const c = Math.cos(a);
  return c > 0.3 ? -1 : c < -0.3 ? 1 : side;
}
/** The carried flag's yaw: FLAG_YAW's camera-facing pose for its side, a small flutter (±0.1 rad). */
export const carriedYaw = (side: number, now: number) => (side < 0 ? FLAG_YAW[0] : FLAG_YAW[1]) + 0.1 * Math.sin(now / 400);

export type FlagAt = { x: number; y: number; z: number; team: number };
export type Rooms = { flags: FlagAt[]; banners: Placement[][]; poles: Placement[]; braziers: Placement[]; fires: [number, number, number][] };

/** Every flag-room piece, from the layout's bases (bases stand on flat floor; pieces at the base's level). */
export function roomLayout(L: Layout): Rooms {
  const R: Rooms = { flags: [], banners: [], poles: [], braziers: [], fires: [] };
  L.bases.forEach((b, team) => {
    const r = b.r;
    R.flags.push({ x: b.x, y: b.y, z: b.z, team });
    R.banners[team] = [];
    for (const side of [-1, 1]) {
      const px = b.x + side * r * ROOM.bannerX, pz = b.z + r * ROOM.bannerZ, py = L.heights.ground(px, pz);
      R.poles.push({ x: px, y: py, z: pz, rotY: 0 });
      // the cloth hangs in front of the pole (toward the camera), its face toward +z
      R.banners[team].push({ x: px, y: py + ROOM.bannerTop - ROOM.bannerH, z: pz + ROOM.poleR + 0.5, rotY: -Math.PI / 2 });
      const bx = b.x + side * r * ROOM.brazierX, bz = b.z + r * ROOM.brazierZ, by = L.heights.ground(bx, bz);
      R.braziers.push({ x: bx, y: by, z: bz, rotY: side * 0.6 + team });
      R.fires.push([bx, by + 3, bz]);
    }
  });
  return R;
}

/** Scale that makes the kit banner cloth ROOM.bannerH tall. */
export const BANNER_SCALE = ROOM.bannerH / 2.17;
/** Scale that makes the stone ring ROOM.brazierD across. */
export const brazierScale = (raw: KitMesh) => {
  let r = 0;
  for (let i = 0; i < raw.pos.length; i += 3) r = Math.max(r, Math.hypot(raw.pos[i], raw.pos[i + 2]));
  return ROOM.brazierD / 2 / r;
};

/** Box-projection UV in world units at the set's repeat: up-facing triangles (normal.y > 0.5) top-down, the rest by
 *  their dominant horizontal axis, with the set's grain angle on side faces (step 5 ruling: one projection for tops). */
export function boxUv(p: [number, number, number], n: [number, number, number], set: TexSet): [number, number] {
  if (n[1] > 0.5) return [p[0] / set.repeat, -p[2] / set.repeat];
  const u = (Math.abs(n[0]) > Math.abs(n[2]) ? p[2] : p[0]) / set.repeat, v = p[1] / set.repeat;
  const a = ((set.grainDeg ?? 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [u * c - v * s, u * s + v * c];
}

export type ColMesh = MeshData & { col: number[] };

/** Appends triangles (flat-projected per triangle so a triangle never smears across two projections; vertex normals
 *  kept smooth for shading). `shade(local)`: the vertex colour from its local position. */
function addTris(m: ColMesh, pos: number[], nrm: number[], idx: number[], at: Placement, scale: number, set: TexSet,
  shade: (x: number, y: number, z: number) => number) {
  const c = Math.cos(at.rotY), s = Math.sin(at.rotY);
  const world = (i: number): [number, number, number] => {
    const x = pos[3 * i] * scale, y = pos[3 * i + 1] * scale, z = pos[3 * i + 2] * scale;
    return [x * c + z * s + at.x, y + at.y, -x * s + z * c + at.z];
  };
  const wn = (i: number): [number, number, number] => {
    const x = nrm[3 * i], z = nrm[3 * i + 2];
    return [x * c + z * s, nrm[3 * i + 1], -x * s + z * c];
  };
  for (let t = 0; t < idx.length; t += 3) {
    const v = [idx[t], idx[t + 1], idx[t + 2]], P = v.map(world);
    const e1 = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], e2 = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]];
    const fn: [number, number, number] = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(...fn) || 1;
    fn[0] /= l; fn[1] /= l; fn[2] /= l;
    const base = m.pos.length / 3;
    v.forEach((i, k) => {
      m.pos.push(...P[k]);
      m.nrm.push(...wn(i));
      m.uv.push(...boxUv(P[k], fn, set));
      const g = shade(pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]);
      m.col.push(g, g, g);
    });
    m.idx.push(base, base + 1, base + 2);
  }
}

/** The brazier's vertex grey: the ash bed inside the ring is dark (the pooled fire burns on it), the stones a little
 *  darker than the set (sooted). Local kit units. */
export function brazierShade(raw: KitMesh) {
  let r = 0;
  for (let i = 0; i < raw.pos.length; i += 3) r = Math.max(r, Math.hypot(raw.pos[i], raw.pos[i + 2]));
  return (x: number, y: number, z: number) => (Math.hypot(x, z) < ROOM.ashR * r && y < ROOM.ashY ? ROOM.ashShade : ROOM.stoneShade);
}

/** A pole: an n-sided prism (no caps at the foot) with a crossbar at the top, along z. Local units, foot at 0. */
export function poleMesh(): { pos: number[]; nrm: number[]; idx: number[] } {
  const pos: number[] = [], nrm: number[] = [], idx: number[] = [];
  const { poleH: H, poleR: R, poleSides: N, barHalf: B, barH } = ROOM;
  const quad = (a: number[], b: number[], c: number[], d: number[], n: number[]) => {
    const i = pos.length / 3;
    for (const p of [a, b, c, d]) { pos.push(...p); nrm.push(...n); }
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  for (let k = 0; k < N; k++) {
    const a0 = (k / N) * Math.PI * 2, a1 = ((k + 1) / N) * Math.PI * 2, am = (a0 + a1) / 2;
    const p = (a: number, y: number) => [Math.cos(a) * R, y, Math.sin(a) * R];
    // counter-clockwise seen from outside
    quad(p(a0, 0), p(a0, H), p(a1, H), p(a1, 0), [Math.cos(am), 0, Math.sin(am)]);
  }
  const top = H; // finial cap
  for (let k = 1; k < N - 1; k++) {
    const i = pos.length / 3;
    for (const a of [0, k, k + 1]) { const t = (a / N) * Math.PI * 2; pos.push(Math.cos(t) * R, top, Math.sin(t) * R); nrm.push(0, 1, 0); }
    idx.push(i, i + 2, i + 1);
  }
  // crossbar: a square bar along z just under the top
  const y0 = H - 8, y1 = y0 + barH, x0 = -barH / 2, x1 = barH / 2;
  quad([x0, y1, -B], [x0, y1, B], [x1, y1, B], [x1, y1, -B], [0, 1, 0]);
  quad([x0, y0, -B], [x1, y0, -B], [x1, y0, B], [x0, y0, B], [0, -1, 0]);
  quad([x1, y0, -B], [x1, y1, -B], [x1, y1, B], [x1, y0, B], [1, 0, 0]);
  quad([x0, y0, -B], [x0, y0, B], [x0, y1, B], [x0, y1, -B], [-1, 0, 0]);
  quad([x0, y0, B], [x1, y0, B], [x1, y1, B], [x0, y1, B], [0, 0, 1]);
  quad([x0, y0, -B], [x0, y1, -B], [x1, y1, -B], [x1, y0, -B], [0, 0, -1]);
  return { pos, nrm, idx };
}

/** The flag rooms' stone: every brazier and banner pole, merged into one static mesh (one draw call) in the arena's
 *  stone set, box-projected at the set's repeat, with vertex greys (dark ash bed). */
export function roomStoneMesh(R: Rooms, raw: KitMesh, set: TexSet): ColMesh {
  const m: ColMesh = { pos: [], uv: [], nrm: [], idx: [], col: [] };
  const k = brazierScale(raw), shade = brazierShade(raw);
  for (const at of R.braziers) addTris(m, raw.pos, raw.nrm, raw.idx, at, k, set, shade);
  const pole = poleMesh();
  // the crossbar runs across the banner (along x for a camera-facing banner): poles turn a quarter
  for (const at of R.poles) addTris(m, pole.pos, pole.nrm, pole.idx, { ...at, rotY: Math.PI / 2 }, 1, set, () => 1);
  return m;
}

// ------------------------------------------------------------------ fire (the Effects-page fire on the shared pool)
/** What the fire needs of td/render/particles.ts (Particles.emit; colours as numbers: no string parsing per emit). */
export type FireEmit = { x: number; y: number; z: number; vx: number; vy: number; vz: number; spread: number; life: number;
  size: number; endSize: number; color: number; endColor: number; alpha: number; gravity: number; drag: number; count: number };
export type FireSink = { emit(e: FireEmit): void };

/** The Effects-page "Fire" recipe (a white-hot core cooling to orange and red, rising smoke, embers), scaled to a
 *  brazier, per brazier per second. Lives are the pool's ×0.75-1.25 jitter around `life`. */
export const FIRE = {
  flame: { rate: 46, life: 0.62, size: 17, endSize: 6, vy: 62, spread: 7, jitter: 7, color: 0xfff0b8, endColor: 0xff4412, alpha: 1, gravity: -30, drag: 1 },
  bed: { rate: 10, life: 0.9, size: 22, endSize: 16, vy: 5, spread: 2, jitter: 10, color: 0xff8a2a, endColor: 0x8a1a06, alpha: 0.8, gravity: 0, drag: 0 },
  ember: { rate: 6, life: 1.5, size: 3.5, endSize: 1.5, vy: 95, spread: 26, jitter: 9, color: 0xffd27a, endColor: 0xff5a14, alpha: 1, gravity: 25, drag: 0.4 },
  smoke: { rate: 5, life: 2.6, size: 14, endSize: 40, vy: 34, spread: 7, jitter: 5, color: 0x5f5a54, endColor: 0x7d776f, alpha: 0.22, gravity: -6, drag: 0.3 },
} as const;
export type FireStream = keyof typeof FIRE;
const STREAMS = Object.keys(FIRE) as FireStream[];
/** Pool use at steady state, all braziers: rate × the longest life (1.25 × life). */
export function fireLive(braziers: number, streams: FireStream[]): number {
  return braziers * streams.reduce((s, k) => s + FIRE[k].rate * FIRE[k].life * 1.25, 0);
}

/** The braziers' fire: fixed emission rates per stream (an accumulator, so the look doesn't change with the frame
 *  rate and a long frame can't burst), into the additive pool (flame, bed, embers) and the smoke pool. One emit record,
 *  reused for every particle: no allocation per frame (A1). */
export class BrazierFire {
  private acc: Float64Array;
  private e: FireEmit = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spread: 0, life: 0, size: 0, endSize: 0, color: 0, endColor: 0,
    alpha: 1, gravity: 0, drag: 0, count: 1 };
  constructor(readonly at: [number, number, number][], private glow: FireSink, private smoke: FireSink,
    private rand: () => number = Math.random) {
    this.acc = new Float64Array(at.length * STREAMS.length);
    for (let i = 0; i < this.acc.length; i++) this.acc[i] = this.rand(); // braziers out of step
  }
  /** dt in seconds (clamped to 0.1: a tab coming back doesn't burst). */
  update(dt: number) {
    const d = Math.min(Math.max(dt, 0), 0.1), e = this.e;
    for (let b = 0; b < this.at.length; b++) {
      const [x, y, z] = this.at[b];
      for (let s = 0; s < STREAMS.length; s++) {
        const k = STREAMS[s], f = FIRE[k], i = b * STREAMS.length + s;
        this.acc[i] += f.rate * d;
        while (this.acc[i] >= 1) {
          this.acc[i] -= 1;
          const a = this.rand() * Math.PI * 2, r = this.rand() * f.jitter;
          e.x = x + Math.cos(a) * r; e.y = y + (k === "smoke" ? 34 : k === "ember" ? 8 : 0); e.z = z + Math.sin(a) * r;
          e.vx = 0; e.vz = 0; e.vy = f.vy * (0.8 + 0.4 * this.rand());
          e.spread = f.spread; e.life = f.life; e.size = f.size; e.endSize = f.endSize;
          e.color = f.color; e.endColor = f.endColor; e.alpha = f.alpha; e.gravity = f.gravity; e.drag = f.drag; e.count = 1;
          (k === "smoke" ? this.smoke : this.glow).emit(e);
        }
      }
    }
  }
}

// ------------------------------------------------------------------ the HUD hint (H1)
/** The standing hint in the HUD's hint row (one line across the bottom bar, ellipsized by hud.css, never a new row):
 *  at the base, what the shops do; elsewhere, where the base is (brief: the flag between your banners and braziers). */
export function baseHint(atBase: boolean): string {
  return atBase ? "Supplies (B) sell gadgets; the Armory (C) swaps guns"
    : "Your base (the flag between your banners and braziers) has Supplies (B) and the Armory (C)";
}
