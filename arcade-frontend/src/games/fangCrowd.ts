// Of Fire and Fang's crowd (docs/tech CR): what of a townsperson's one skinned mesh is drawn. Every tool, load and weapon
// is in that mesh, each on its own bone, and a clip or setWeapon hides one by its bone's scale 0. Drawn that way it still
// costs all its triangles; here a hidden one isn't drawn at all: the same points, bones and texture under a shorter
// triangle list. Who isn't among the nearest wears a shorter list for the body too (fangShrink), made once a
// model by a worker (fangShrinkLater). No WebGL here (fangCrowd.test.ts drives it).
import * as THREE from "three";
import type { Points } from "./fangShrink";

/** A prop bone at this scale or less is hidden: the models' clips use 0 and 0.0001 (a tenth of a millimetre). */
export const PROP_GONE = 1e-3;
const PROP = /^prop_/, HEAD = /Head$/;
/** A head's shape counts this much more: by area alone the hat's brim and the beard went first, and they tell who it is. */
const HEAD_CARE = 16;

/** The triangles of a body that isn't among the nearest; what it holds comes on top, whole (252 at most: the bow with its quiver). */
export const FAR_BODY = 900;
/** A hero's: the sash in the player's colour and the hat stay whole. */
export const FAR_HERO = 1500;

const FAR_BIT = 1 << 29;
const numbers = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): Float32Array => { // as the shader sees them
  const k = a.itemSize, out = new Float32Array(a.count * k);
  for (let i = 0; i < a.count; i++) for (let j = 0; j < k; j++) out[i * k + j] = a.getComponent(i, j);
  return out;
};

/** One model's triangle lists: its body, full and far, and each prop by itself. Shared by every actor of that model. */
export class BodyLists {
  /** the skeleton's bone index of each prop, in the order of the mask's bits */
  readonly props: number[] = [];
  readonly body: Uint32Array;
  private readonly care: Float32Array;
  /** null until setFar: until then a far body is the full one */
  private far: Uint32Array | null = null;
  /** goes up when far bodies come in: everybody dresses anew */
  rev = 0;
  private readonly old: THREE.BufferGeometry[] = [];
  private readonly held: Uint32Array[] = [];
  private readonly made = new Map<number, THREE.BufferGeometry>();

  /** Null unless `mesh` has an index and a skeleton with at most 29 prop bones (none is fine: a hero). */
  static of(mesh: THREE.SkinnedMesh): BodyLists | null {
    const n = mesh.skeleton?.bones.filter((b) => PROP.test(b.name)).length ?? 0;
    return mesh.geometry.index && mesh.geometry.getAttribute("skinIndex") && n <= 29 ? new BodyLists(mesh) : null;
  }

  private constructor(mesh: THREE.SkinnedMesh) {
    this.source = mesh.geometry;
    const bones = mesh.skeleton.bones, bit = new Map<THREE.Object3D, number>();
    bones.forEach((b, i) => { if (PROP.test(b.name)) { bit.set(b, this.props.length); this.props.push(i); } });
    // a bone under a prop's (the bow's string and arrow) shrinks with it; a prop under a prop is its own
    const of = bones.map((b) => { for (let o: THREE.Object3D | null = b; o; o = o.parent) if (bit.has(o)) return bit.get(o)!; return -1; });
    const g = mesh.geometry, si = g.getAttribute("skinIndex"), sw = g.getAttribute("skinWeight"), idx = g.index!.array;
    const head = bones.map((b) => HEAD.test(b.name));
    this.care = new Float32Array(si.count);
    const vert = new Int8Array(si.count); // the prop a vertex hangs on with all its weight, else -1
    for (let v = 0; v < si.count; v++) {
      let p = -2, h = 0;
      for (let k = 0; k < 4; k++) if (sw.getComponent(v, k) > 0) { if (head[si.getComponent(v, k)]) h += sw.getComponent(v, k); const q = of[si.getComponent(v, k)]; p = p === -2 || p === q ? q : -1; }
      this.care[v] = 1 + (HEAD_CARE - 1) * h;
      vert[v] = Math.max(-1, p);
    }
    const body: number[] = [], held: number[][] = this.props.map(() => []);
    for (let i = 0; i < idx.length; i += 3) {
      const p = vert[idx[i]];
      (p >= 0 && vert[idx[i + 1]] === p && vert[idx[i + 2]] === p ? held[p] : body).push(idx[i], idx[i + 1], idx[i + 2]);
    }
    this.body = Uint32Array.from(body);
    this.held = held.map((h) => Uint32Array.from(h));
  }
  private readonly source: THREE.BufferGeometry;

  /** The model's points, for fangShrink. */
  points(): Points {
    const of = (k: string) => { const a = this.source.getAttribute(k); return a && numbers(a); };
    return { position: of("position"), skinIndex: of("skinIndex"), skinWeight: of("skinWeight"), uv: of("uv"), normal: of("normal"), care: this.care };
  }

  setFar(list: Uint32Array) {
    this.far = list;
    this.rev++;
    this.old.push(...this.made.values()); // not disposed yet: that would take the vertex data they share with it
    this.made.clear();
  }

  /** Which props `bones` (an actor's own, the model's order) show now, as bits. */
  mask(bones: readonly THREE.Object3D[]): number {
    let m = 0;
    for (let i = 0; i < this.props.length; i++) {
      const s = bones[this.props[i]].scale;
      if (Math.max(Math.abs(s.x), Math.abs(s.y), Math.abs(s.z)) > PROP_GONE) m |= 1 << i;
    }
    return m;
  }

  /** The body, full or far, with those props: made at its first use (a new index, the model's own vertex data), then kept. */
  geometry(mask: number, full: boolean): THREE.BufferGeometry {
    const key = full ? mask : mask | FAR_BIT;
    let g = this.made.get(key);
    if (!g) {
      const held = this.held.filter((_, i) => mask & (1 << i)), of = (body: Uint32Array) => [body, ...held], size = (ls: Uint32Array[]) => ls.reduce((s, l) => s + l.length, 0);
      const seen = of(full || !this.far ? this.body : this.far), shade = full && this.far ? of(this.far) : [], lists = [...seen, ...shade], n = size(lists);
      const Arr = this.source.getAttribute("position").count > 65535 ? Uint32Array : Uint16Array, idx = new Arr(n);
      let at = 0;
      for (const l of lists) { idx.set(l, at); at += l.length; }
      g = new THREE.BufferGeometry();
      for (const [k, a] of Object.entries(this.source.attributes)) g.setAttribute(k, a);
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      g.setDrawRange(0, size(seen));
      if (shade.length) g.userData.shade = [size(seen), size(shade)]; // point 6: a full body's shadow is the far one's
      g.boundingBox = this.source.boundingBox;
      g.boundingSphere = this.source.boundingSphere;
      this.made.set(key, g);
    }
    return g;
  }

  /** At the scene's end only (setFar tells why). */
  dispose() { for (const g of [...this.old, ...this.made.values()]) g.dispose(); this.made.clear(); }
}

/** What an actor of a model with lists wears; `full`: its whole body (undefined: nobody has asked yet). */
export interface Dressed { lists: BodyLists; mesh: THREE.SkinnedMesh; mask: number; full?: boolean; rev?: number }

/** The one skinned mesh under `root`, or null when there are none or several. */
export function skinOf(root: THREE.Object3D): THREE.SkinnedMesh | null {
  const all: THREE.SkinnedMesh[] = [];
  root.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) all.push(o as THREE.SkinnedMesh); });
  return all.length === 1 ? all[0] : null;
}

/** A full body throws the far body's shadow: three asks for the draw range at each draw, and the shadow map can't show more. */
export function shadeFar(mesh: THREE.SkinnedMesh) {
  let main = 0;
  mesh.onBeforeShadow = () => { const g = mesh.geometry, s = g.userData.shade; if (s) { main = g.drawRange.count; g.setDrawRange(s[0], s[1]); } };
  mesh.onAfterShadow = () => { const g = mesh.geometry; if (g.userData.shade) g.setDrawRange(0, main); };
}

/** After the mixer and setWeapon: the list that fits what the bones show in this very frame, the body `full` or far. */
export function dress(d: Dressed, full = d.full !== false) {
  const m = d.lists.mask(d.mesh.skeleton.bones);
  if (m === d.mask && full === d.full && d.lists.rev === d.rev) return;
  d.rev = d.lists.rev;
  d.mask = m;
  d.full = full;
  d.mesh.geometry = d.lists.geometry(m, full);
}

/** The nearest that keep their full body, your own hero with them; how much nearer whoever has it counts (m), so nobody
 *  flips to and fro at the edge; and how often it is asked. */
export const FULL_MAX = 12, FULL_KEEP_M = 0.6, FULL_HZ = 5;

/** Which of a crowd are drawn full: the FULL_MAX nearest to the point the camera follows (your own hero; a watcher's or a
 *  fallen player's: the middle of the view). By distance alone: what somebody does, carries or stands in (light, shadow)
 *  never counts, so the shape tells nothing. Reuses its scratch arrays. */
export class FullPick {
  private near: number[] = [];
  private order: number[] = [];
  private next = 0;

  /** True every 1 / FULL_HZ s (`now` ms), and at once when somebody `isNew` has no answer yet. */
  due(now: number, isNew: boolean): boolean {
    if (!isNew && now < this.next) return false;
    this.next = now + 1000 / FULL_HZ;
    return true;
  }

  /** `full[i]` for the n at `pos` (x, z pairs) round (x, z); what it holds coming in = who is full now. */
  pick(n: number, pos: ArrayLike<number>, x: number, z: number, full: boolean[], max = FULL_MAX) {
    const { near, order } = this;
    order.length = 0;
    for (let i = 0; i < n; i++) { near[i] = Math.hypot(pos[i * 2] - x, pos[i * 2 + 1] - z) - (full[i] ? FULL_KEEP_M : 0); full[i] = false; order.push(i); }
    if (n > max) order.sort((a, b) => near[a] - near[b]);
    for (let j = 0; j < Math.min(max, n); j++) full[order[j]] = true;
  }
}

/** What the choice sees of an actor: where it is, whose it is and whether it lies; nothing else about it. */
export interface Person { dressed?: Dressed; own?: boolean; lying?: boolean; x: number; z: number; root: { visible: boolean } }

/** The townspeople in view, each frame: the FULL_MAX nearest wear their whole body, the others the far one. Your own hero
 *  and every body lying (also in a vampire's hands or under one feeding) are whole always, on top of them. */
export class Crowd {
  private readonly choice = new FullPick();
  private list: Person[] = [];
  private pos: number[] = [];
  private full: boolean[] = [];

  dress(people: Iterable<Person>, now: number, x: number, z: number) {
    const { list, pos, full } = this;
    let isNew = false;
    list.length = 0;
    for (const p of people) {
      if (!p.dressed || !p.root.visible || !Number.isFinite(p.x)) continue;
      if (p.own || p.lying) { dress(p.dressed, true); continue; }
      isNew ||= p.dressed.full === undefined;
      list.push(p);
    }
    if (!this.choice.due(now, isNew)) { for (const p of list) dress(p.dressed!); return; }
    for (let i = 0; i < list.length; i++) { pos[i * 2] = list[i].x; pos[i * 2 + 1] = list[i].z; full[i] = list[i].dressed!.full === true; }
    this.choice.pick(list.length, pos, x, z, full);
    for (let i = 0; i < list.length; i++) dress(list[i].dressed!, full[i]);
  }
}
