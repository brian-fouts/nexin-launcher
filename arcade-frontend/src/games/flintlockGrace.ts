// Capture the Flag spawn grace (plan "Owner feedback: shop, keys, armory, spawn grace" step 5, F7/F8). The server
// sends `sh` per Gunner: the grace left in tenths of a second (int, 0 = off); an older server sent `true`/`false`,
// which reads as "on, no countdown arc". Drawn as a bright ring on the ground with a countdown arc around it, one
// pooled pair of meshes per protected Gunner (made once, reused every frame, the arc cut with drawRange: no
// per-frame allocation), plus "Protected n" on the banner and a spark with a floating "Protected" where a shot passes
// through a protected Gunner (the `blocked` event).
import * as THREE from "three";

export const GRACE_S = 5; // the server's SHIELD
export const ARC_SEGMENTS = 48;

export type Grace = { on: boolean; left: number; frac: number | null; n: number };

/** What `sh` means: on/off, seconds left, the arc's 0..1 fill (null = no arc: an old server's `true`), whole seconds. */
export function graceOf(sh: unknown): Grace {
  if (sh === true) return { on: true, left: GRACE_S, frac: null, n: 0 };
  const t = typeof sh === "number" && sh > 0 ? sh : 0;
  if (!t) return { on: false, left: 0, frac: null, n: 0 };
  return { on: true, left: t / 10, frac: Math.min(1, t / (GRACE_S * 10)), n: Math.ceil(t / 10) };
}

/** Seconds of grace left (0 = off; an old server's `true` counts as a full grace): no object made, per-frame safe. */
export function graceLeft(sh: unknown): number {
  return sh === true ? GRACE_S : typeof sh === "number" && sh > 0 ? sh / 10 : 0;
}

/** The arc's 0..1 fill, or null for no arc (off, or an old server's `true`): no object made, per-frame safe. */
export function graceFrac(sh: unknown): number | null {
  return typeof sh === "number" && sh > 0 ? Math.min(1, sh / (GRACE_S * 10)) : null;
}

/** The banner while protected: "Protected 4" (just "Protected" from an old server), "" when off. */
export function protectedText(sh: unknown): string {
  const g = graceOf(sh);
  return !g.on ? "" : g.frac === null ? "Protected" : `Protected ${g.n}`;
}

/** Indices to draw for an arc filled `frac` of the way round (RingGeometry: 6 indices per segment). */
export function arcCount(frac: number | null): number {
  return frac === null ? 0 : Math.round(Math.max(0, Math.min(1, frac)) * ARC_SEGMENTS) * 6;
}

type Slot = { ring: THREE.Mesh; arc: THREE.Mesh; geo: THREE.BufferGeometry };

/** The pooled rings. Per frame: begin(), put() for each protected Gunner, end() hides the rest. */
export class GraceRings {
  readonly group = new THREE.Group();
  private slots: Slot[] = [];
  private used = 0;
  private ringGeo = new THREE.RingGeometry(26, 30, ARC_SEGMENTS, 1);
  private ringMat = new THREE.MeshBasicMaterial({ color: "#fff3b0", transparent: true, opacity: 0.55, depthWrite: false,
    side: THREE.DoubleSide });
  private arcMat = new THREE.MeshBasicMaterial({ color: "#ffe066", transparent: true, opacity: 0.95, depthWrite: false,
    side: THREE.DoubleSide });

  constructor() { this.group.name = "ff-grace"; }

  get size() { return this.slots.length; }

  begin() { this.used = 0; }

  put(x: number, gy: number, y: number, frac: number | null) {
    const s = this.used < this.slots.length ? this.slots[this.used] : this.grow();
    this.used++;
    s.ring.position.set(x, gy + 1.5, y);
    s.ring.visible = true;
    s.arc.position.set(x, gy + 1.6, y);
    const n = arcCount(frac);
    s.arc.visible = n > 0;
    if (s.geo.drawRange.count !== n) s.geo.setDrawRange(0, n);
  }

  end() {
    for (let i = this.used; i < this.slots.length; i++) {
      const s = this.slots[i];
      if (s.ring.visible) { s.ring.visible = false; s.arc.visible = false; }
    }
  }

  /** A new slot: only when more Gunners are protected at once than ever before (at most one per Gunner). */
  private grow(): Slot {
    // starts at 12 o'clock as seen from the camera, runs round clockwise and empties as the grace runs out
    const geo = new THREE.RingGeometry(32, 38, ARC_SEGMENTS, 1, Math.PI / 2, Math.PI * 2);
    const ring = new THREE.Mesh(this.ringGeo, this.ringMat);
    const arc = new THREE.Mesh(geo, this.arcMat);
    for (const m of [ring, arc]) { m.rotation.x = -Math.PI / 2; m.renderOrder = 2; m.frustumCulled = false; }
    this.group.add(ring, arc);
    const s = { ring, arc, geo };
    this.slots.push(s);
    return s;
  }

  dispose() {
    for (const s of this.slots) s.geo.dispose();
    this.ringGeo.dispose();
    this.ringMat.dispose();
    this.arcMat.dispose();
    this.slots = [];
    this.group.clear();
  }
}

export const MARK_SLOTS = 6;
export const MARK_MS = 900;

/** The floating "Protected" markers: a fixed ring buffer, the oldest reused. */
export class ProtectedMarks {
  readonly x = new Float32Array(MARK_SLOTS);
  readonly y = new Float32Array(MARK_SLOTS);
  readonly t0 = new Float64Array(MARK_SLOTS).fill(-1e9);
  private at = 0;

  add(x: number, y: number, now: number) {
    const i = this.at++ % MARK_SLOTS;
    this.x[i] = x; this.y[i] = y; this.t0[i] = now;
  }

  /** 0..1 age of slot i, or -1 when it is not showing. */
  age(i: number, now: number): number {
    const k = (now - this.t0[i]) / MARK_MS;
    return k >= 0 && k < 1 ? k : -1;
  }
}
