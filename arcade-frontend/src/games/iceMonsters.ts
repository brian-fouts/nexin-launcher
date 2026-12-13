// The ice games' monsters on the 3D board: Arctic wolves and polar bears from procedural-animals (MIT; the
// Menagerie's ice monsters, polar coat added at build time by src/build/polarCoat.ts) and packed snowballs for the
// spinners. Each follows its server position; the board draws them under the 2D layer.
import * as THREE from "three";
import { rideScale } from "../art/iceRipples";
import { createAnimal, type Animal } from "procedural-animals";
import { POLAR_BEAR } from "../build/polarCoat";
import { inView } from "./iceBoardLogic";
import { BEAST_SCALE, ICE_ROSTER, SPIN_FROM, beastFor, characterFor, headingFrom, heroStill, spinToward, type Placed } from "./iceMonstersLogic";
import { Horde, modelUrl, type HordeDraw } from "../td/render/horde";

type One = { kind: string; obj: THREE.Object3D | null; animal: Animal | null; last: THREE.Vector3; heading: number; seen: boolean; base?: number;
  /** drawn by a Horde (goblin, troll, centaur): its numeric id there */
  hordeId?: number };

export class IceMonsters {
  /** Monsters still being built, and built so far (the loading screen waits for every one). */
  loading = 0;
  made = 0;
  readonly group = new THREE.Group();
  private ones = new Map<string, One>();
  private ball: THREE.BufferGeometry;
  private snow: THREE.MeshStandardMaterial;
  private dead = false;
  private hordes = new Map<string, Horde>();
  private failed = new Set<string>(); // kinds whose model couldn't load: they fall back to a Menagerie beast
  private nextId = 1;

  constructor() {
    // the whole group is scaled up (beasts must read from above); positions are given in its unscaled space
    this.group.scale.setScalar(BEAST_SCALE);
    // a hand-packed snowball: lumpy, matte, slightly blue in the shade
    const g = new THREE.IcosahedronGeometry(0.42, 3);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const k = 1 + 0.06 * Math.sin(p.getX(i) * 17 + p.getY(i) * 11) * Math.cos(p.getZ(i) * 13);
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
    }
    g.computeVertexNormals();
    this.ball = g;
    this.snow = new THREE.MeshStandardMaterial({ color: "#f4f8fb", roughness: 0.85, emissive: "#9fb6c9", emissiveIntensity: 0.08 });
  }

  /**
   * Moves every monster to its place (creating new ones, removing gone ones) and animates them. Beasts outside `view`
   * (metres [x0, z0, x1, z1], with a margin for their shadows) aren't drawn: a furry rat is ~150k triangles.
   */
  update(list: Placed[], dt: number, view: [number, number, number, number] | null = null) {
    for (const o of this.ones.values()) o.seen = false;
    const draws = new Map<string, HordeDraw[]>();
    for (const k of this.hordes.keys()) draws.set(k, []);
    for (const w of list) {
      const m = { ...w, x: w.x / BEAST_SCALE, z: w.z / BEAST_SCALE };
      let o = this.ones.get(m.id);
      if (!o || o.kind !== m.kind + m.polar) { if (o) this.drop(m.id); o = this.make(m); }
      o.seen = true;
      const at = new THREE.Vector3(m.x, 0, m.z);
      const v = at.clone().sub(o.last).divideScalar(Math.max(dt, 1e-3));
      const want = w.face ?? headingFrom(at.x - o.last.x, at.z - o.last.z, o.heading);
      // turning round (a patrol at the end of its path, paused there by the server): spin on the spot in a few frames
      // instead of letting the animal steer round at its own pace while it already runs back (owner: "awful")
      const spinning = Math.abs(Math.atan2(Math.sin(want - o.heading), Math.cos(want - o.heading))) > SPIN_FROM;
      o.heading = spinning ? spinToward(o.heading, want, dt) : want;
      o.last.copy(at);
      if (spinning && o.animal) (o.animal as unknown as { motion: { reset(p: THREE.Vector3, h: number): void } }).motion.reset(at, o.heading);
      const lift = w.lift ?? 0; // riding a ripple: up with the wave (and a touch bigger from straight above)
      if (o.hordeId !== undefined) {
        // the Horde's heading is measured from +x; ours from +z. Out of view it isn't drawn (the Horde hands its
        // character back to the pool and takes one again when it comes into view)
        if (inView(w.x, w.z, view)) draws.get(m.kind)?.push({ id: o.hordeId, x: at.x, y: lift / BEAST_SCALE, z: at.z, heading: Math.PI / 2 - o.heading, scale: rideScale(lift),
          speed: v.length(), frozen: false, tint: null, still: w.hero && heroStill(v.length() * BEAST_SCALE, !!w.ice) });
      } else if (o.animal) {
        o.animal.object.visible = inView(w.x, w.z, view);
        o.animal.follow(at, v, { heading: o.heading });
        o.animal.object.position.y = lift / BEAST_SCALE;
        o.animal.object.scale.setScalar((o.base ?? 1) * rideScale(lift)); // relative to the species' own size
      }
      else if (o.obj) {
        o.obj.visible = inView(w.x, w.z, view);
        o.obj.position.set(at.x, 0.42 + lift / BEAST_SCALE, at.z);
        o.obj.scale.setScalar(rideScale(lift));
        o.obj.rotation.x += v.length() * dt / 0.42; // rolls
        o.obj.rotation.y = o.heading;
      }
    }
    for (const [id, o] of this.ones) if (!o.seen) this.drop(id);
    for (const o of this.ones.values()) o.animal?.update(dt);
    for (const [k, h] of this.hordes) h.update(draws.get(k)!, dt);
  }

  private make(m: Placed): One {
    const o: One = { kind: m.kind + m.polar, obj: null, animal: null, last: new THREE.Vector3(m.x, 0, m.z), heading: 0, seen: true };
    this.ones.set(m.id, o);
    if (characterFor(m.kind) && !this.failed.has(m.kind)) {
      this.horde(m.kind);
      o.hordeId = this.nextId++;
      return o;
    }
    const b = beastFor(m.kind, m.polar);
    if (b === "snowball") {
      const mesh = new THREE.Mesh(this.ball, this.snow);
      mesh.castShadow = true;
      o.obj = mesh;
      this.group.add(mesh);
    } else if (b) {
      this.loading++;
      createAnimal(b.species, { seed: b.seed, variant: b.variant, overrides: b.polar ? POLAR_BEAR : undefined, quality: "low",
        position: o.last.clone(), heading: 0, castShadow: true }).finally(() => { this.loading--; this.made++; }).then((a) => {
        if (this.dead || this.ones.get(m.id) !== o) { a.dispose(); return; }
        o.animal = a;
        o.base = a.object.scale.x * (b.scale ?? 1);
        a.object.scale.setScalar(o.base);
        this.group.add(a.object);
      }).catch(() => { /* the monster stays invisible rather than breaking the board */ });
    }
    return o;
  }

  /** Is this character kind drawn as a loaded model (so the 2D stand-in can step aside)? */
  has(kind: string): boolean { return !!this.hordes.get(kind)?.ready && !this.failed.has(kind); }

  /** The Horde for a character kind, loading its model on first use (the loading screen waits for it). */
  private horde(kind: string): Horde {
    let h = this.hordes.get(kind);
    if (h) return h;
    h = new Horde(kind, 60, ICE_ROSTER);
    this.hordes.set(kind, h);
    this.group.add(h.group);
    this.loading++;
    h.load(modelUrl(ICE_ROSTER[kind].model)).catch(() => {
      // no model: this kind becomes its stand-in beast (rebuilt on the next update), never an invisible killer
      this.failed.add(kind);
      for (const [id, o] of this.ones) if (o.hordeId !== undefined && o.kind.startsWith(kind)) this.drop(id);
    }).finally(() => { this.loading--; this.made++; });
    return h;
  }

  private drop(id: string) {
    const o = this.ones.get(id);
    if (!o) return;
    o.obj?.removeFromParent();
    if (o.animal) { o.animal.object.removeFromParent(); o.animal.dispose(); }
    this.ones.delete(id);
  }

  dispose() {
    this.dead = true;
    for (const id of [...this.ones.keys()]) this.drop(id);
    this.ball.dispose();
    this.snow.dispose();
  }
}
