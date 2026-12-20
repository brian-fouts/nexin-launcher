// Of Fire and Fang 12.7 (owner e0169739): the bite stain on a body in the match. The strip (fangBiteStain.json, the
// artist's, per victim model, on its neck bone) grows from nothing while a vampire feeds on the body (over the feed's
// own length: fang_vampire FEED), is full once the body is drained, then dries to #3e0a0c over BITE.dryS s. It stays
// on the body as it lies, is dragged and sinks under a hide. The old neck blob is drawn only for a body with no strip.
// The ground stain (artist 12.7 fix 1, humans): one flat quad under the neck, laid the first frame the bite shows and
// left there, grown and dried with the strip; a child of the body, so it goes with it (under a hide too).
import * as THREE from "three";
import BITES from "../art/fangBiteStain.json";
import { biteDry, biteGround, biteStain, placeGround, setBite, type BiteEntry } from "../art/fangBodies";
import { KIND, STATE } from "./fangLogic";

/** fang_vampire FEED seconds (human, animal): the stain grows over one feed. */
export const FEED_S = { human: 4, animal: 3 } as const;
/** A feeding vampire this near a body (game metres; fang_vampire FEED_R 2.0 + a little for the drawn offset) feeds on it. */
export const FEED_NEAR = 2.2;

/** One body's bite: how far grown and how long since the feeding stopped. */
export interface BodyBite {
  mesh: THREE.Mesh; growth: number; since: number;
  /** the ground stain (null: none for this model) and whether it is laid yet */
  ground: THREE.Mesh | null; laid: boolean; entry: BiteEntry; root: THREE.Object3D;
}

/** The bite strip for a body of `model` on its neck bone, or null (no entry for it or no such bone: the old blob). */
export function makeBite(model: string, root: THREE.Object3D, map: THREE.Texture | null, groundMap: THREE.Texture | null = null): BodyBite | null {
  const e = (BITES as Record<string, BiteEntry | undefined>)[model];
  if (!e) return null;
  const name = THREE.PropertyBinding.sanitizeNodeName(e.neck);
  let neck: THREE.Object3D | undefined;
  root.traverse((o) => { if (!neck && o.name === name) neck = o; });
  if (!neck) return null;
  const mesh = biteStain(e, map);
  neck.add(mesh);
  const ground = e.ground && e.groundDir ? biteGround(groundMap) : null;
  if (ground) root.add(ground);
  return { mesh, growth: 0, since: 0, ground, laid: false, entry: e, root };
}

const feedS = (kind: number) => (kind === KIND.stag || kind === KIND.hind ? FEED_S.animal : FEED_S.human);

/** One frame of a body's bite: `fed` = a vampire is feeding on it now. No allocation. */
export function stepBite(b: BodyBite, kind: number, state: number, fed: boolean, dt: number) {
  const drained = state === STATE.drained || state === STATE.sinkingDrained;
  if (fed) { b.growth = Math.min(1, b.growth + dt / feedS(kind)); b.since = 0; }
  else {
    if (drained && b.growth < 1) { if (b.growth === 0) b.since = Infinity; b.growth = 1; } // first seen drained: an old bite
    if (b.growth > 0) b.since += dt;
  }
  setBite(b.mesh, b.growth, biteDry(b.since));
  if (!b.ground) return;
  if (!b.laid && b.growth > 0) { // on the ground under the neck as it lies now (the body's root is on the ground)
    b.root.updateMatrixWorld(true);
    b.laid = placeGround(b.ground, b.entry, b.mesh.parent!, b.root.matrixWorld.elements[13], b.root);
  }
  if (b.laid) setBite(b.ground, b.growth, biteDry(b.since)); else b.ground.visible = false;
}

/** The geometries one body owns (its bite strip, its ground stain, its old neck blob): freed when its actor is forgotten
 *  (cto: in the scene's owned list they lived until the match ended, one set per dead body). The textures are shared. */
export function bodyGeometries(body: { stain: THREE.Mesh; bite: BodyBite | null } | undefined): THREE.BufferGeometry[] {
  if (!body) return [];
  const out = [body.stain.geometry];
  if (body.bite) { out.push(body.bite.mesh.geometry); if (body.bite.ground) out.push(body.bite.ground.geometry); }
  return out;
}

/** Is a feeding vampire (flat x, y pairs in `feeders`, `n` of them) within FEED_NEAR of (x, y)? */
export function fedAt(feeders: Float32Array, n: number, x: number, y: number): boolean {
  for (let i = 0; i < n; i++) if (Math.hypot(feeders[2 * i] - x, feeders[2 * i + 1] - y) <= FEED_NEAR) return true;
  return false;
}
