// Of Fire and Fang: the rehearsal behind the loading screen (owner 2026-12-31: "all shaders are compiled before the game
// starts"; feedback 6660c761). A shader program is only there once something has been drawn with it: three.js asks for the
// link's result at the first draw, and a browser without KHR_parallel_shader_compile (Firefox) then stands still until the
// graphics driver is done, up to seconds. So everything a match can show is drawn once, in the picture and in the shadow
// pass, before the page says it has loaded: one of each kind, on a stage of its own that nobody sees, a few a frame.
import * as THREE from "three";

/** Milliseconds of a frame spent on it: the loading screen goes on moving. */
export const REHEARSE_MS = 24;
/** The longest wait for programs that are being built side by side, ms: then they are drawn as they come. */
export const BUILD_WAIT_MS = 30_000;

type Drawn = THREE.Object3D & { material: THREE.Material | THREE.Material[]; geometry?: THREE.BufferGeometry; count?: number;
  isMesh?: boolean; isPoints?: boolean; isLine?: boolean; isSprite?: boolean; isSkinnedMesh?: boolean; isInstancedMesh?: boolean; isBatchedMesh?: boolean };

/** What decides an object's programs, as far as this scene goes: its materials, how its vertices are placed, its shadows. */
export function programKey(o: THREE.Object3D): string {
  const d = o as Drawn, g = d.geometry;
  return [[d.material].flat().map((m) => m.uuid).join(), d.isSkinnedMesh ? "skin" : d.isInstancedMesh ? "inst" : d.isBatchedMesh ? "batch" : "one",
    (o as THREE.InstancedMesh).instanceColor ? "tint" : "", o.receiveShadow ? "lit" : "", o.castShadow ? "cast" : "", o.layers.mask,
    g ? [g.attributes.color?.itemSize ?? 0, g.attributes.tangent ? 1 : 0, Object.keys(g.morphAttributes).length].join() : ""].join("|");
}

/** One object of each kind under `roots`, hidden or not, in their order; of `shown` only what is visible. */
export function cast(roots: readonly THREE.Object3D[], shown: readonly THREE.Object3D[] = []): THREE.Object3D[] {
  const by = new Map<string, THREE.Object3D>();
  const add = (o: THREE.Object3D) => {
    const d = o as Drawn;
    if (!d.material || !(d.isMesh || d.isPoints || d.isLine || d.isSprite)) return;
    const k = programKey(o);
    if (!by.has(k)) by.set(k, o);
  };
  for (const r of roots) r.traverse(add);
  for (const r of shown) r.traverseVisible(add);
  return [...by.values()];
}

/** Draws objects one after another on a stage: a scene that only borrows them (their parents, places and looks stay). */
export class Rehearsal {
  private readonly stage = new THREE.Scene();
  private at = 0;
  private building: { since: number; over: boolean } | null = null;
  /** `lights`: the match's own light group, `like`: its scene (fog, surroundings, the shadow layer's hook). A program
   *  depends on all of them. */
  constructor(private readonly list: readonly THREE.Object3D[], private readonly lights: THREE.Object3D, private readonly like: THREE.Scene) {}
  get done() { return this.at >= this.list.length; }
  get size() { return this.list.length; }

  /** One frame of it: draws until `ms` have gone by, at least one object; true once all are through. Where the browser can
   *  build programs side by side (KHR_parallel_shader_compile) all are asked for first and waited for; elsewhere that would
   *  be one standstill for all of them together, so each is built as it is drawn. */
  step(renderer: THREE.WebGLRenderer, camera: THREE.Camera, now: number, ms = REHEARSE_MS, clock: () => number = () => performance.now()): boolean {
    const s = this.stage;
    s.fog = this.like.fog; s.environment = this.like.environment; s.background = null;
    s.onBeforeRender = this.like.onBeforeRender;
    if (!this.building) {
      const b = (this.building = { since: now, over: !renderer.extensions.has("KHR_parallel_shader_compile") });
      if (!b.over) {
        s.children.push(this.lights, ...this.list); // borrowed: add() would take them from their parents
        const built = () => { b.over = true; };
        try { renderer.compileAsync(s, camera).then(built, built); } finally { s.children.length = 0; }
      }
    }
    if (!this.building.over && now - this.building.since < BUILD_WAIT_MS) return false;
    const end = clock() + ms;
    while (!this.done) {
      this.draw(this.list[this.at++] as Drawn, renderer, camera);
      if (clock() >= end) break;
    }
    return this.done;
  }

  private draw(o: Drawn, renderer: THREE.WebGLRenderer, camera: THREE.Camera) {
    const s = this.stage, { visible, frustumCulled, count } = o;
    o.visible = true; o.frustumCulled = false;
    if (o.isInstancedMesh && !count) o.count = 1;
    s.children.push(this.lights, o);
    renderer.shadowMap.needsUpdate = true;
    try { renderer.render(s, camera); } finally {
      s.children.length = 0;
      o.visible = visible; o.frustumCulled = frustumCulled;
      if (o.isInstancedMesh) o.count = count;
    }
  }
}
