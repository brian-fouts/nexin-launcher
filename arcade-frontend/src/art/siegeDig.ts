// The Diggings alive (Nexin Siege's Bug Hunt; docs/art/nexin-siege.md "Bug Hunt"): its earth, nests, generator, surge holes
// and creatures, put together from their own files as the game uses them. siege.ts fetches this file, and with it the
// creatures' models, only for a match on that map; SiegeScene then draws the land with its earth and keeps it up to date.
// The game says each frame what it knows (games/siegeHunt.ts); no rule of the game is here.
import * as THREE from "three";
import { artUrl } from "../artVersion";
import type { Beast, Place } from "../games/siegeHunt";
import { CreaturePack, loadScuttler, type CreatureArt } from "./siegeCreaturePack";
import { landOf, pillarsOf } from "./siegeDiggings";
import { SINK_IN, SiegeEarth, SoftPrints, loadEarth, type EarthArt } from "./siegeEarth";
import { SiegeGrit } from "./siegeGrit";
import { stepOf } from "./siegeKitNest";
import type { Land } from "./siegeKitEarth";
import type { MapPicture } from "./siegeMapArt";
import { NestWorks, type NestEvent } from "./siegeNestWorks";
export { SiegeHuntSounds } from "./siegeHuntSounds"; // one download with this file
import type { ScenePart, SiegeScene } from "./siegeScene";

export interface DigArt { earth: EarthArt; scuttler: CreatureArt }
let art: Promise<DigArt> | null = null;
export const loadDigArt = (): Promise<DigArt> => (art ??= Promise.all([loadEarth(artUrl), loadScuttler(artUrl)]).then(([earth, scuttler]) => ({ earth, scuttler })).catch((e) => { art = null; throw e; }));

/** s: after climbing out it is drawn where it really is again */
const EASE_S = 0.3;
/** steps a climb takes (the server's CLIMB) */
const CLIMB = 30;
/** how deep in the earth a place is soft, m */
const SOFT = 0.05;

/** what there is to hear: siegeHuntSounds.ts */
export interface DigEars {
  step(x: number, y: number, speed: number, steel: boolean): void;
  at(k: "bite" | "gnaw" | "die" | "stones" | "soft", x: number, y: number, mine?: boolean): void;
  event(w: NestEvent, x: number, y: number): void;
  engine(step: number, x: number, y: number): void;
  dig(k: number, x: number, y: number): void;
}
type Out = { x: number; y: number; dx: number; dy: number; left: number; climbs: boolean };

export class SiegeDig implements ScenePart {
  readonly root = new THREE.Group();
  readonly grit = new SiegeGrit(); readonly prints = new SoftPrints(); readonly earth: SiegeEarth; readonly works: NestWorks; readonly pack: CreaturePack;
  ears: DigEars | null = null;
  private land: Land; private out = new Map<string, Out>(); private known = new Set<string>(); private bit = new Set<string>(); private chewed = new Map<string, number>(); private feet = new Map<string, { x: number; y: number; left: boolean }>(); private t = 0; private born = 0;
  constructor(readonly scene: SiegeScene, readonly art: DigArt) {
    const map = scene.map as MapPicture;
    this.land = landOf(map); this.earth = new SiegeEarth(this.land, scene.art.kit, art.earth);
    this.works = new NestWorks(scene.art.kit, this.earth, this.grit); this.pack = new CreaturePack(art.scuttler);
    // what was broken before you came neither sounds nor blows up
    this.works.onEvent = (w, x, z) => { if (this.t - this.born > 0.5) this.ears?.event(w, x, z); };
    this.works.onBlast = (x, z, r) => { if (this.t - this.born > 0.5) scene.blast(x, z, r); };
    this.pack.onStep = (x, y, v, n) => { const steel = this.land.metal(Math.floor(x), Math.floor(y)); this.ears?.step(x, y, v, steel); if (v > 3 && n > 1 && !steel) this.grit.puff(x, y + 0.05, 0.2, 0.2, 0.45); };
    this.pack.onDust = (what, x, y, a) => this.dust(what, x, y, a);
    for (const [i, [x, z]] of pillarsOf(map).entries()) this.works.pillar(`pillar${i}`, x, z);
    this.root.add(this.grit.root, this.prints.mesh, this.works.root, this.pack.root);
  }
  /** what the land is drawn with */
  get kit() { return this.earth.kit; }

  /** Everything that stands there, every frame. `dug`: s of digging at these holes, and whether they are open. */
  places(all: Iterable<Place>, dug: { holes: readonly string[]; dug: number; open: boolean }): void {
    for (const p of all) {
      if (p.kind === "mouth") this.works.mouth(p.name, p.x, p.y, p.health, this.land.metal(Math.floor(p.x), Math.floor(p.y)));
      else if (p.kind === "core") this.works.core(p.name, p.x, p.y, p.health, p.open);
      else if (p.kind === "generator") { this.works.generator(p.name, p.x, p.y, p.health); this.scene.generator(p.health); this.ears?.engine(stepOf(p.health), p.x, p.y); }
      else if (p.kind === "hole") { const on = dug.holes.includes(p.side); this.works.surge(p.name, p.x, p.y, on ? dug.dug : 0, on && dug.open); if (on && !dug.open) this.ears?.dig(dug.dug / 15, p.x, p.y); }
    }
  }

  /** Every creature the page may show, every frame, and no others. */
  creatures(all: readonly Beast[], dt: number): void {
    const P = this.pack, now = new Set<string>();
    for (const b of all) {
      const id = String(b.n), v = { x: b.x, y: b.y, vx: b.vx, vy: b.vy, a: b.a, gnaw: b.state === 5 }; now.add(id);
      let o = this.out.get(id);
      if (b.hole && !o) { // it comes up: at the rim as the clip stands, which is a little further in than where the game has it at the end
        const d = P.art.rig.clips.hole; o = { x: b.hole.x + Math.cos(b.a) * d, y: b.hole.y + Math.sin(b.a) * d, dx: 0, dy: 0, left: EASE_S, climbs: true }; this.out.set(id, o);
        P.climb(id, o.x, o.y, b.a); const m = P.motion(id); if (m && b.climbed > 3) m.t = (b.climbed / CLIMB) * P.art.rig.clips.clips.climb_out.dur; if (b.climbed < CLIMB / 2) this.works.stir(b.hole.name);
      }
      if (o) {
        if (b.hole) { o.dx = o.x - b.x; o.dy = o.y - b.y; v.x = o.x; v.y = o.y; }
        else { o.climbs = false; o.left -= dt; if (o.left <= 0) this.out.delete(id); else { const k = o.left / EASE_S; v.x += o.dx * k; v.y += o.dy * k; v.vx -= o.dx / EASE_S; v.vy -= o.dy / EASE_S; } }
      }
      P.set(id, v);
      if (b.strikes) { P.strike(id); this.bit.delete(id); }
      const m = P.motion(id); if (!m) continue;
      if (b.leaps && m.state === "crouch") m.t = P.art.rig.clips.clips.crouch.dur; // it leaves the ground when the game says so
      if (m.struck && !this.bit.has(id)) { this.bit.add(id); this.ears?.at("bite", b.x, b.y); }
      if (v.gnaw) { const due = this.chewed.get(id) ?? this.t + 0.4; if (this.t >= due) this.ears?.at("gnaw", b.x, b.y); this.chewed.set(id, this.t >= due ? this.t + 1.2 : due); } else this.chewed.delete(id);
    }
    for (const id of this.known) if (!now.has(id)) { P.gone(id); this.forget(id); }
    this.known = now;
  }
  private forget(id: string): void { this.out.delete(id); this.bit.delete(id); this.chewed.delete(id); }
  /** a shot that flew along (dx, dy) hit it */
  struck(n: number, x: number, y: number, dx: number, dy: number): void { this.pack.hit(String(n), dx, dy); if (this.scene.sees(x, y)) this.grit.kick(x - dx * 0.2, y - dy * 0.2, dx, dy, 3, 1.2, 0.035); }
  died(n: number, x: number, y: number, dx: number, dy: number): void { const id = String(n); this.pack.hit(id, dx, dy); this.pack.die(id, dx, dy); this.known.delete(id); this.forget(id); if (this.scene.sees(x, y)) this.grit.kick(x, y, dx, dy, 4, 1.3, 0.04); this.ears?.at("die", x, y); }
  /** a shot hit a mouth or the core: crumbs of earth */
  chipped(x: number, y: number): void { if (this.scene.sees(x, y)) this.grit.kick(x, y, 0, 0.4, 2, 1.1, 0.03); }

  /** A boot comes down. In soft earth it leaves a print: true then. */
  boot(id: string, x: number, y: number): boolean {
    const f = this.feet.get(id) ?? { x, y, left: false }, dx = x - f.x, dy = y - f.y, d = Math.hypot(dx, dy), ux = d ? dx / d : 0, uy = d ? dy / d : 1;
    f.x = x; f.y = y; f.left = !f.left; if (this.feet.size > 64) this.feet.clear(); this.feet.set(id, f);
    if (this.earth.depth(x, y) <= SOFT) return false;
    const side = f.left ? 0.11 : -0.11, px = x - uy * side, py = y + ux * side; if (!this.scene.sees(x, y)) return true;
    this.prints.step(px, py, Math.atan2(ux, uy)); this.grit.kick(px, py, -ux, -uy, 2, 0.9, 0.028); return true;
  }
  /** m a boot sinks in here */
  deep(x: number, y: number): number { return Math.min(1, Math.max(0, this.earth.depth(x, y) / 0.15)) * SINK_IN; }

  private dust(what: string, x: number, z: number, a: number): void {
    const s = Math.sin(a), c = Math.cos(a), g = this.grit, d = this.pack.art.rig.clips.hole, metal = this.land.metal(Math.floor(x), Math.floor(z));
    if (what === "rim") { const hx = x - s * (d - 0.7), hz = z - c * (d - 0.7); this.ears?.at("stones", hx, hz); g.puff(hx, hz, 0.5, 0.45, 0.8, 0.2); for (let i = 0; i < 9; i++) { const k = (i - 4) * 0.09; g.stone(hx + c * k, 0.32, hz - s * k, -s * (0.3 + (i % 3) * 0.25), 0.7 + (i % 4) * 0.3, -c * (0.3 + (i % 3) * 0.25), 0.04 + (i % 3) * 0.018); } }
    if (what === "shake") { for (let i = 0; i < 4; i++) g.puff(x + Math.sin(i * 1.6) * 0.3, z + Math.cos(i * 1.6) * 0.3, 0.34, 0.36, 0.75, 0.3); for (let i = 0; i < 8; i++) g.stone(x, 0.45, z, Math.sin(i * 0.8) * 1.3, 0.8, Math.cos(i * 0.8) * 1.3, 0.025 + (i % 3) * 0.008, 0.9); }
    if (what === "drop") { g.puff(x, z, 0.55, 0.42, 0.9); g.kick(x, z, 0, 0, 4, 0.9, 0.04); }
    if (what === "sink") for (let i = 0; i < 5; i++) g.puff(x + Math.sin(i * 1.26) * 0.25, z + Math.cos(i * 1.26) * 0.25, 0.42, 0.34, 1.2);
    if (what === "brake" && !metal) g.kick(x + s * 0.35, z + c * 0.35, s, c, 3, 1.3, 0.035);
  }

  // ---- SiegeScene calls these
  /** All of it once behind the loading screen: creatures that stand, warn, chew, climb and fall, a nest that breaks, dust and prints. */
  warm(x: number, y: number): void {
    const P = this.pack; P.warm(58);
    for (let i = 0; i < 24; i++) P.set(`warm${i}`, { x: x + (i % 12) - 6, y: y + 3 + Math.floor(i / 12), vx: 0, vy: 0, a: 0, gnaw: i === 3 });
    P.climb("warmc", x, y + 1, 0); P.strike("warm1"); P.hit("warm4", 1, 0); P.die("warm2", 1, 0); this.grit.kick(x, y, 1, 0, 6); this.grit.puff(x, y, 1); this.prints.step(x, y, 0);
    this.works.generator("warmg", x + 4, y, 1); this.works.mouth("warmm", x - 4, y, 1); this.works.core("warmk", x - 8, y, 1, true); this.works.surge("warms", x - 4, y + 4, 7, false);
    this.works.generator("warmg", x + 4, y, 0.5); this.works.mouth("warmm", x - 4, y, 0); this.works.core("warmk", x - 8, y, 0.5, true);
  }
  /** what warm() made is gone again; the map's own things stay */
  clear(): void { for (const k of ["warmg", "warmm", "warmk", "warms"]) this.works.gone(k); this.pack.clear(); this.grit.clear(); this.prints.clear(); this.known.clear(); this.out.clear(); this.feet.clear(); this.born = this.t; }
  view(x: number, y: number, hw: number, hh: number): void { this.pack.view(x, y, hw, hh); }
  update(dt: number): void { this.t += dt; this.works.update(dt); this.pack.update(dt); this.grit.update(dt); this.prints.update(dt); }
  dispose(): void { this.works.dispose(); this.pack.dispose(); this.grit.dispose(); this.prints.dispose(); this.earth.dispose(); this.root.removeFromParent(); }
}
export const digIn = (art: DigArt) => (s: SiegeScene): SiegeDig => new SiegeDig(s, art);
