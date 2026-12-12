// Castle Squabble's Catapult Wagon (brief docs/arcade/castle-squabble.md "Roster", art docs/art/README.md "Vehicles"):
// the Kenney Castle Kit siege-catapult (CC0) in the castle style, its rigid parts moved in code. A vehicle has no
// skeleton, so its four "clips" are poses of its parts over time: move (wheels roll at the ground speed, a slight bob),
// attack (the arm swings up and lets the boulder go, then is winched back), hit (a shake) and die (it breaks apart and
// collapses). The sums live here, free of WebGL (catapultWagon.ts draws them).

/** The kit file (arcade-frontend/public/models/castle) and its parts (node names in the .glb). */
export const WAGON_FILE = "siege-catapult";
export const WAGON_NODES = { body: "siege-catapult", arm: "catapult", wheel: "wheel" } as const;
/** Every part a wagon is drawn with: the kit's frame, arm and 4 wheels, plus a kit rock as the boulder and a kit flag
 *  as its banner (the owner's colour: the only painted part; wood and iron stay grey like the buildings' stone). */
export const WAGON_PARTS = ["body", "arm", "wheel0", "wheel1", "wheel2", "wheel3", "boulder", "banner"] as const;
export type WagonPart = (typeof WAGON_PARTS)[number];
/** The four clips a unit must have (owner's hard rule), here as code-driven poses. */
export const WAGON_CLIPS = ["move", "attack", "hit", "die"] as const;
export type WagonClip = (typeof WAGON_CLIPS)[number];

/** Kit measures (tiles, read from the .glb): the wheels' radius and centre height, the frame's top, the arm's pivot,
 *  length and where its cup is (arm space: the arm lies along -x from its pivot). */
export const KIT = { wheelR: 0.201, wheelY: 0.0524, top: 1.181, pivot: [0.4193, 0.1772] as const, cupX: -1.28 };
/** The kit wagon stands on its wheels: their bottom is the ground. */
export const KIT_GROUND = KIT.wheelY - KIT.wheelR;
/** Drawn height in game units (frame top above the ground): an orc grunt is 80; the wagon is "about a grunt's footprint,
 *  a bit lower" (its 1.47-tile frame is ~48 units long, ~40 wide over the wheels). */
export const WAGON_HEIGHT = 44;
export const WAGON_SCALE = WAGON_HEIGHT / (KIT.top - KIT_GROUND);

/** The wagon drawn longer than the kit (owner 2026-12-10: "the catapult looks fine, but id make it longer"): the frame
 *  stretched along its length (kit x) and the axles, arm pivot and banner moved out with it; same height and width,
 *  round wheels (a ~48-unit frame becomes ~65). */
export const WAGON_LENGTH = 1.35;
/** A kit x position on the longer wagon. */
export const stretched = (x: number) => x * WAGON_LENGTH;

/** The light the wagon is seen in, in the Menagerie (menagerieScene.ts builds its lights from this) and in the game
 *  (castleUnits.ts draws the wagons in their own pass under it). Owner 2026-12-11: in matches the wagons read faded and
 *  see-through, the Menagerie's is "good": the units' rig (exposure 2, a 2.6 hemisphere and a frontal fill, for the dark
 *  character skins) washed the grey kit out to the paving's tone and flattened its shading, so the open frame melted
 *  into the cobbles and the banner went pink. The wood is drawn in its kit colour (no tone-down) under this rig. */
export const WAGON_RIG = {
  exposure: 1,
  sun: { color: "#fff1dc", intensity: 2.8, from: [6, 12, 5] as const },
  sky: { color: "#dfe8f4", ground: "#5c5444", intensity: 1.2 },
};

/** Wheel spin (radians about the axle) after rolling `dist` game units: rolls without slipping, forward = -z rotation. */
export function wheelSpin(dist: number): number {
  return -dist / (KIT.wheelR * WAGON_SCALE);
}

/** The spin blur (art step 3, README "Fast travel gaits"): at march (800 u/s) a wheel turns ~115 deg a frame at 60 fps, so
 *  any spoke pattern strobes or seems to spin backwards. From `from` to `to` u/s the spokes fade under a smeared disc of
 *  the wheel's own wood colour (`alpha` at most, darker toward the hub); below `from` the real spokes, turning. */
export const BLUR = { from: 150, to: 250, alpha: 0.7, hub: 0.9, color: "#6f6658", hubColor: "#3a352e" };
/** How much of the spin blur shows at `speed` (u/s): 0 at or below BLUR.from, 1 at or above BLUR.to, smooth between. */
export function blurWeight(speed: number): number {
  const k = Math.min(1, Math.max(0, (speed - BLUR.from) / (BLUR.to - BLUR.from)));
  return k * k * (3 - 2 * k);
}
/** Degrees a wheel turns in one frame of `dt` s at `speed` u/s (the strobe test: > ~20 deg a frame strobes). */
export const wheelDegPerFrame = (speed: number, dt = 1 / 60) => (speed * dt / (KIT.wheelR * WAGON_SCALE)) * 180 / Math.PI;

/** At march the frame jolts over the cobbles: a vertical offset (kit tiles) at clock `t` s, irregular (bumps at 6.8 and
 *  9.2 Hz, ~0.5-1 game unit), times `k` (0..1, how far toward march it rolls). The arm and boulder rock with it. */
export function jolt(t: number, k: number): number {
  if (k <= 0) return 0;
  const v = 0.6 * Math.abs(Math.sin(Math.PI * 6.8 * t)) + 0.4 * Math.abs(Math.sin(Math.PI * 9.2 * t + 1.3));
  return (k * 0.75 * v) / WAGON_SCALE;
}
/** The banner at speed: the cloth streams back from its pole (radians of extra yaw, 0..BANNER_STREAM) and flutters
 *  faster and smaller as the wind rises. `k` 0..1 toward march; `clock` s. */
export const BANNER_STREAM = 0.55;
export function bannerSwing(clock: number, dist: number, k: number): number {
  const rate = 3 + 9 * k, amp = 0.15 * (1 - 0.5 * k);
  return BANNER_STREAM * k + amp * Math.sin(clock * rate + dist * 0.05);
}
/** How far toward march a wagon rolls (0 at 150 u/s and below, 1 at 800). */
export const marchK = (speed: number) => Math.min(1, Math.max(0, (speed - BLUR.from) / (800 - BLUR.from)));

/** The frame's bob on its axles while rolling (kit tiles up), from the distance rolled; still when standing. */
export function bob(dist: number, speed: number): number {
  if (speed < 1) return 0;
  return 0.012 * Math.abs(Math.sin(dist / 9));
}

/** The throw (seconds): the arm snaps up, holds against the cross-beam, then is winched back down. */
export const THROW = { up: 0.22, hold: 0.25, down: 1.6, reach: -1.9, release: -1.35 };
/** Seconds between throws when the game reports no shot (a fighting wagon still throws): the wagon's cooldown. */
export const COOLDOWN = 3.5;

/** The arm's angle (radians about z; 0 = resting flat, THROW.reach = against the beam) `t` s after a throw began (or
 *  null: resting). Eases out on the way up, eases in-out on the way down. */
export function armAngle(t: number | null): number {
  if (t == null || t < 0) return 0;
  const { up, hold, down, reach } = THROW;
  if (t < up) { const k = t / up; return reach * (1 - (1 - k) * (1 - k)); }
  if (t < up + hold) return reach;
  if (t < up + hold + down) { const k = (t - up - hold) / down; return reach * (1 - k * k * (3 - 2 * k)); }
  return 0;
}

/** Has the boulder left the cup (the arm passed the release angle on its way up)? It is back once the arm rests. */
export function released(t: number | null): boolean {
  if (t == null) return false;
  const { up, hold, down, reach, release } = THROW;
  return t >= up * (1 - Math.sqrt(1 - release / reach)) && t < up + hold + down;
}

/** The boulder's flight from (x, y) to (x2, y2) in game units, `k` in 0..1 of the way: a high lob (peak `arc` units up). */
export function lob(x: number, y: number, x2: number, y2: number, k: number, arc = 70): [number, number, number] {
  const c = Math.min(1, Math.max(0, k));
  return [x + (x2 - x) * c, WAGON_HEIGHT + arc * 4 * c * (1 - c) - WAGON_HEIGHT * c, y + (y2 - y) * c];
}
/** Seconds the boulder flies (grows with distance). */
export const flightTime = (dist: number) => 0.35 + dist / 600;

/** The hit shake (kit tiles of offset, radians of roll) `t` s after a hit: a quick decaying judder, 0 after HIT_TIME. */
export const HIT_TIME = 0.35;
export function shake(t: number | null): { dx: number; dz: number; roll: number } {
  if (t == null || t < 0 || t >= HIT_TIME) return { dx: 0, dz: 0, roll: 0 };
  const a = 1 - t / HIT_TIME;
  return { dx: 0.035 * a * Math.sin(t * 70), dz: 0.025 * a * Math.sin(t * 53 + 1), roll: 0.06 * a * Math.sin(t * 61) };
}

/** Seconds a wreck lies there, then fades (as a fallen monster: td/render/horde CORPSE). */
export const WRECK = { fall: 0.9, lie: 4, fade: 1 };
/** Where each part goes when the wagon is destroyed (kit tiles from its own resting place, radians of tumble), `t` s
 *  after death: the wheels fall off outwards and roll over, the arm drops off its pivot, the frame sags to one side and
 *  sinks, the banner falls; all land on the ground and stay. Deterministic per part (no randomness: every wreck reads
 *  the same, tests can check it). */
export function wreck(part: WagonPart, t: number): { dx: number; dy: number; dz: number; rx: number; rz: number } {
  const k = Math.min(1, Math.max(0, t / WRECK.fall));
  const fall = k * k; // accelerates down
  const pop = Math.sin(Math.PI * Math.min(1, k * 1.6)) * (1 - k); // a small hop outward first
  switch (part) {
    case "wheel0": case "wheel1": case "wheel2": case "wheel3": {
      const side = part === "wheel0" || part === "wheel1" ? -1 : 1; // -z / +z side of the wagon
      const front = part === "wheel1" || part === "wheel3" ? 1 : -1;
      return { dx: 0.18 * front * k, dy: 0.08 * pop - (KIT.wheelR - 0.067) * fall, dz: side * 0.32 * k, rx: side * (Math.PI / 2) * fall, rz: 0 };
    }
    case "arm": return { dx: -0.1 * k, dy: -0.12 * fall, dz: 0.1 * k, rx: 0.5 * fall, rz: 0.35 * fall };
    case "boulder": return { dx: -0.4 * k, dy: -0.15 * fall, dz: -0.35 * k, rx: 0, rz: 2 * k };
    case "banner": return { dx: -0.1 * k, dy: -0.1 * fall, dz: 0.15 * k, rx: 1.35 * fall, rz: 0 };
    default: return { dx: 0, dy: -0.2 * fall, dz: 0, rx: 0.32 * fall, rz: -0.12 * fall }; // the frame sags and sinks
  }
}
/** The wreck's opacity `t` s after death (1 while it falls and lies, then fades to 0). */
export function wreckOpacity(t: number): number {
  const s = t - WRECK.fall - WRECK.lie;
  return s <= 0 ? 1 : Math.max(0, 1 - s / WRECK.fade);
}

/** Which clip shows now (for the review page and tests): die over everything, then hit, attack, move. */
export function clipOf(s: { dying: boolean; hitT: number | null; throwT: number | null }): WagonClip {
  if (s.dying) return "die";
  if (s.hitT != null && s.hitT < HIT_TIME) return "hit";
  if (s.throwT != null && armAngle(s.throwT) !== 0) return "attack";
  return "move";
}

/** A shot from game point (x, y) belongs to the nearest wagon within `near` units of it (the game's shot event names
 *  no unit), or to none. */
export function shooterOf(wagons: Iterable<{ id: number; x: number; y: number }>, x: number, y: number, near = 40): number | null {
  let best: number | null = null, bd = near;
  for (const w of wagons) {
    const d = Math.hypot(w.x - x, w.y - y);
    if (d <= bd) { bd = d; best = w.id; }
  }
  return best;
}

/** Boulders in flight a wagon may have at once (one throw per COOLDOWN, the longest lob ~4 s). */
export const SHOTS_PER_WAGON = 2;

/** A fixed set of reused objects (P7: boulders pooled, no new object per shot): `take()` hands out a free one (null when
 *  all are in use), `free()` gives it back. Made once, up front. */
export class FixedPool<T> {
  private spare: T[];
  readonly made: number;
  constructor(size: number, make: () => T) { this.spare = Array.from({ length: size }, make); this.made = size; }
  take(): T | null { return this.spare.pop() ?? null; }
  free(o: T) { this.spare.push(o); }
  get inUse() { return this.made - this.spare.length; }
}

/** The wagon's fittings per level tier (docs/art/castle-levels.md "Units": dark iron fittings, then brass caps, then
 *  brass + a gilt arm finial; the wood stays unpainted grey): per kit vertex 0.5 = a fitting (wheel rims, axle caps,
 *  corner plates, arm bands), 1 = the arm's tip (the finial at tier 3). `pos`: the part's geometry positions (x, y, z). */
export function fitMask(part: WagonPart | null, pos: ArrayLike<number>): Float32Array {
  const n = Math.floor(pos.length / 3), out = new Float32Array(n);
  if (!part || part === "boulder" || part === "banner") return out;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], pos[i * 3 + k]); hi[k] = Math.max(hi[k], pos[i * 3 + k]); }
  const c = [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2), h = [0, 1, 2].map((k) => (hi[k] - lo[k]) / 2 || 1);
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    if (part.startsWith("wheel")) { // turns about z: the iron tyre round its rim (FIT_RIM: riveted), the axle cap at its hub
      const r = Math.hypot((x - c[0]) / h[0], (y - c[1]) / h[1]);
      out[i] = r > 0.78 ? FIT_RIM : r < 0.3 && Math.abs(z - c[2]) > 0.5 * h[2] ? FIT_CAP : 0;
    } else if (part === "arm") { // the cup end is -x: its finial (tip colours), and two bands along the beam
      const f = (x - lo[0]) / (2 * h[0]);
      out[i] = f < 0.2 ? 1 : (f > 0.42 && f < 0.5) || (f > 0.72 && f < 0.8) ? 0.5 : 0;
    } else { // the frame: plates on its four corners (tip colours: gilt at L10)
      const fx = Math.abs(x - c[0]) / h[0], fz = Math.abs(z - c[2]) / h[2];
      out[i] = fx > 0.84 && fz > 0.7 ? 1 : 0;
    }
  }
  return out;
}

/** The fittings a low-poly box can't carry per vertex (a beam has corners only at its ends, so a vertex mask smears
 *  along it): drawn by the shader from the fragment's own position in the part. Per part: [kind, a, b, c, d] with kind
 *  1 = the frame (a, b = its x, z centre; c, d = half sizes: plates where |x| > 0.86 and |z| > 0.7 of them), 2 = the
 *  arm (a = its -x end, b = its length: the finial in the first 20%, bands at 42-50% and 72-80%), 0 = none. */
export function fitBox(part: WagonPart | null, pos: ArrayLike<number>): [number, number, number, number, number] {
  if (part !== "arm" && part !== "body") return [0, 0, 0, 0, 0];
  const n = Math.floor(pos.length / 3), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], pos[i * 3 + k]); hi[k] = Math.max(hi[k], pos[i * 3 + k]); }
  if (part === "arm") return [2, lo[0], hi[0] - lo[0] || 1, 0, 0];
  return [1, (lo[0] + hi[0]) / 2, (lo[2] + hi[2]) / 2, (hi[0] - lo[0]) / 2 || 1, (hi[2] - lo[2]) / 2 || 1];
}

/** fitMask values: a wheel's riveted tyre and its axle cap (both fittings; the shader puts a rivet row on the tyre). */
export const FIT_RIM = 0.4, FIT_CAP = 0.5;
/** The fittings' sRGB colours per tier (index 0: none): fittings (tyres, caps, arm bands) / the arm's finial and the
 *  frame's corner plates / the rivets. Dark iron at L4, aged brass at L7, gilt finial and corners at L10. */
export const WAGON_FIT = {
  fitting: ["#000000", "#2c2e31", "#b8893b", "#b8893b"], tip: ["#000000", "#3a3d40", "#b8893b", "#d4a73a"],
  rivet: ["#000000", "#8d949c", "#6b5426", "#8d949c"],
};
