// Nexin Siege's scene as the game uses it: who is drawn, from which batch, what shots and falls leave behind, and that
// nothing grows while it runs (docs/tech/nexin-siege.md F2, F3, F5). The soldier is a stick figure: the real one is private.
import { FAN_LEAN, clothAt, fanAngle } from "./siegeKitFlag";
import * as THREE from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { SHIMMERS, FORGET_S, EASE_S, SiegeShimmers } from "./siegeKitShimmer";
import { SCOPE_M, SCOPE_V, ScopeView } from "./siegeArtScope";
import { LANDS_S, UNVEIL_S, VEIL_S, BODIES, FADE_S, LIE_S, MEN, SMALLS, NEAR_MEN, SiegeCrowd, type SoldierView } from "./siegeCrowd";
import type { MapPicture } from "./siegeMapArt";
import { BURNS, MARKS, SCORCHES, STAIN_S, SiegeMarks } from "./siegeMarks";
import { CLASSES, ENERGY_GUNS, GUNS, isEnergy } from "./siegeArtGuns";
import { CAMERA_DOWN, SUN } from "./siegeKit";
import { PIECE, SHOT_Y, SiegeScene } from "./siegeScene";
import { PART_NAMES, ROCK, SiegeBuilts, assembleBuilt } from "./siegeKitBuilt";
import { stickArt } from "./siegeStickMan.fixture";

const DT = 1 / 60, art = stickArt(), bones = art.names.length;
const man = (x: number, y: number, o: Partial<SoldierView> = {}): SoldierView => ({ x, y, vx: 0, vy: 0, a: 0, enemy: false, ...o });
const parts = () => { const g = new THREE.Group(); for (const n of PART_NAMES) { const b = new THREE.BoxGeometry(); b.setAttribute("uv1", b.getAttribute("uv")); const k = new THREE.Mesh(b, new THREE.MeshStandardMaterial()); k.name = n; g.add(k); } return g; };
const crowd = (): SiegeCrowd => { const c = new SiegeCrowd(art); c.view(50, 50, 20, 13); return c; };
const batches = (c: SiegeCrowd) => c.root.children.filter((o) => !(o as THREE.BatchedMesh).isBatchedMesh).map((o) => (o as THREE.Mesh).geometry as THREE.InstancedBufferGeometry);
const drawn = (c: SiegeCrowd) => batches(c).map((g) => g.instanceCount);
const rows = (c: SiegeCrowd, i: 0 | 1) => { const a = (batches(c)[i].getAttribute("aMan") as THREE.BufferAttribute).array; return Array.from({ length: batches(c)[i].instanceCount }, (_, k) => [...a.slice(k * 4, k * 4 + 4)]); };

vi.setConfig({ testTimeout: 30000 }); // whole scenes: several seconds on a busy machine

describe("a crowd of soldiers", () => {
  it("climbs into a car, sits on it as it sways without a gun in his hands, climbs out, and is thrown out when he dies", () => {
    const c = crowd(), at = new THREE.Vector3(50, 0.4, 50); let there = true, high = 0, was = -1, jump = 0;
    c.seat = (id, _s, o) => { if (id !== "car" || !there) return false; o.at.copy(at); o.yaw = 1; o.lean.identity(); o.beside = [50, 0, 52]; return true; };
    const ys = () => ((c as unknown as { men: { s: { root: THREE.Group } }[] }).men[0].s.root.position), step = (o: Partial<SoldierView>, n: number) => { for (let i = 0; i < n; i++) { c.set("a", man(48, 50, o)); c.update(DT); const y = ys(); if (was >= 0) jump = Math.max(jump, Math.abs(y.y - was)); was = y.y; high = Math.max(high, y.y); } };
    step({}, 10); expect(ys().y).toBe(0); const ride = { car: "car", seat: "gun" as const };
    step({ ride }, 60); expect(ys().y).toBeCloseTo(0.4); expect(ys().x).toBeCloseTo(50); expect(high).toBeGreaterThan(0.6);
    const arms = c.root.children.find((o) => (o as THREE.BatchedMesh).isBatchedMesh) as THREE.BatchedMesh; expect(arms.getVisibleAt(0)).toBe(false);
    step({ ride: null }, 60); expect(ys().y).toBe(0); expect(ys().x).toBeCloseTo(48); expect(arms.getVisibleAt(0)).toBe(true); expect(jump).toBeLessThan(0.12);
    step({ ride }, 60); const to = c.die("a", 1, 0)!; expect(to.toY).toBeCloseTo(52); expect(to.lands).toBe(LANDS_S); for (let i = 0; i < 60; i++) c.update(DT); expect(ys().y).toBe(0); expect(ys().z).toBeCloseTo(52);
    there = false; step({ ride }, 30); // a car the page doesn't know of: he stands where the game says
  });
  it("takes the kit off a driver's back, where the roof is close over him, and gives it back when he gets out or is killed; a gunner keeps his", () => {
    const c = crowd(); c.seat = (_id, _s, o) => { o.at.set(50, 0.4, 50); o.yaw = 1; o.lean.identity(); o.beside = [50, 0, 52]; return true; };
    const step = (ride: SoldierView["ride"]) => { for (let i = 0; i < 60; i++) { c.set("a", man(48, 50, { ride })); c.update(DT); } };
    const kit = () => { const d = (c as unknown as { data: Float32Array }).data, k = art.id.pack * 12; return Math.hypot(d[k], d[k + 4], d[k + 8]); }; // how big it is drawn
    step(null); expect(kit()).toBeCloseTo(1); step({ car: "car", seat: "gun" }); expect(kit()).toBeCloseTo(1); step(null);
    step({ car: "car", seat: "drive" }); expect(kit()).toBeLessThan(0.001); step(null); expect(kit()).toBeCloseTo(1);
    step({ car: "car", seat: "drive" }); c.die("a", 1, 0); for (let i = 0; i < 30; i++) c.update(DT); expect(kit()).toBeCloseTo(1);
  });
  it("draws forty riflemen in three calls: the ten nearest in full, the rest far, and all their guns", () => {
    const c = crowd();
    for (let i = 0; i < 40; i++) c.set(`m${i}`, man(35 + (i % 10) * 3, 42 + Math.floor(i / 10) * 4, { enemy: i % 2 > 0 }));
    c.update(DT);
    expect(c.root.children.length).toBe(3); // and once more each for the shadow
    expect(drawn(c)).toEqual([NEAR_MEN, 40 - NEAR_MEN]);
    expect(rows(c, 0).concat(rows(c, 1)).filter((r) => r[1] === 1).length).toBe(20);
    expect(new Set(rows(c, 0).concat(rows(c, 1)).map((r) => r[0])).size).toBe(40); // everyone his own bones
  });
  it("draws men of five classes with every gun in one call more a class and body, and holds no more than ten near", () => {
    const c = crowd();
    for (let i = 0; i < 40; i++) c.set(`m${i}`, man(35 + (i % 10) * 3, 42 + Math.floor(i / 10) * 4, { enemy: i % 2 > 0, cls: CLASSES[i % 4], gun: GUNS[i % GUNS.length], armour: (i % 3) as 0 | 1 | 2 }));
    c.update(DT);
    expect(c.root.children.length).toBeLessThanOrEqual(11); expect(drawn(c).reduce((a, b) => a + b, 0)).toBe(40);
    expect(c.gun("m3")).toBe(GUNS[3]);
  });
  it("hangs an energy core on whoever carries an energy gun, and on nobody else, with no draw call more; it falls with him", () => {
    const c = crowd(), cores = () => { let n = 0; const g = c as unknown as { copies: { on: boolean }[] }; g.copies.slice(-((MEN + BODIES) * 2 + SMALLS), -(MEN + BODIES + SMALLS)).forEach((q) => { if (q.on) n++; }); return n; }, calls = c.root.children.length;
    for (const g of GUNS) { c.set("a", man(50, 50, { gun: g })); c.update(DT); expect(cores(), g).toBe(isEnergy(g) ? 1 : 0); }
    expect(ENERGY_GUNS).toEqual(["plasma", "plasma-rifle", "plasma-carbine", "plasma-cannon"]);
    c.set("a", man(50, 50, { gun: "pistol", core: true })); c.update(DT); expect(cores()).toBe(1);
    for (const o of [{ heal: "medkit" }, { build: true }, { blade: true }] as const) { c.set("a", man(50, 50, { gun: "plasma-carbine", ...o })); for (let i = 0; i < 30; i++) c.update(DT); expect(cores()).toBe(1); }
    c.die("a", 1, 0); for (let i = 0; i < 90; i++) c.update(DT); expect(cores()).toBe(1); // it lies there with him
    for (let i = 0; i < (LIE_S + FADE_S) / DT; i++) c.update(DT); expect(cores()).toBe(0);
    c.set("b", man(50, 50, { gun: "plasma" })); c.update(DT); c.gone("b"); c.update(DT); expect(cores()).toBe(0);
    expect(c.root.children.length).toBe(calls);
  });
  it("hangs the gun of his other slot on him, changes them over when he takes it, and leaves it on him when he dies", () => {
    const c = crowd(), on = () => (c as unknown as { copies: { on: boolean }[] }).copies.slice(-(MEN + BODIES)).filter((q) => q.on).length, calls = c.root.children.length, m = () => (c as unknown as { men: { s: { held: string; hung: string | null; ready: boolean } }[] }).men[0].s;
    c.set("a", man(50, 50, { cls: "heavy" })); c.update(DT); expect(on()).toBe(0);
    for (const cls of CLASSES) { const q = crowd(); q.set("a", man(50, 50, { cls, other: "shotgun" })); q.update(DT); expect((q as unknown as { men: { s: { hung: string } }[] }).men[0].s.hung).toBe("shotgun"); }
    c.set("a", man(50, 50, { cls: "heavy", gun: "hmg", other: "launcher" })); c.update(DT); expect(on()).toBe(1); expect([m().held, m().hung]).toEqual(["hmg", "launcher"]);
    c.set("a", man(50, 50, { cls: "heavy", gun: "launcher", other: "hmg" })); c.update(DT); expect([m().held, m().hung]).toEqual(["hmg", "launcher"]); expect(m().ready).toBe(false); // it is still on its way down
    for (let i = 0; i < 30; i++) c.update(DT); expect([m().held, m().hung, m().ready]).toEqual(["launcher", "hmg", true]);
    c.die("a", 1, 0); for (let i = 0; i < 90; i++) c.update(DT); expect(on()).toBe(1); expect(c.root.children.length).toBe(calls);
    c.set("b", man(52, 50, { cls: "medic", other: "injector", heal: "injector" })); for (let i = 0; i < 40; i++) c.update(DT); expect(on()).toBe(2); // his gun hangs while he heals
  });
  it("works out nobody outside the view, and a man who comes in again stands where he is now", () => {
    const c = crowd();
    c.set("a", man(50, 50)); c.set("b", man(90, 50)); c.update(DT);
    expect(c.posed).toBe(1); expect(drawn(c)).toEqual([1, 0]); expect(c.shot("b")).toBeNull();
    c.set("b", man(52, 50)); c.update(DT);
    const m = c.shot("b")!; expect(Math.hypot(m.x - 52, m.z - 50)).toBeLessThan(1.6);
  });
  it("points the gun where the game's angle points", () => {
    for (const a of [0, 1, 2.5, -2, Math.PI]) { const c = crowd(); c.set("a", man(50, 50, { a })); for (let i = 0; i < 30; i++) c.update(DT); const b = c.barrel("a")!; expect(Math.cos(a) * b.x + Math.sin(a) * b.z, `${a}`).toBeGreaterThan(0.985); }
  });
  it("leaves a dull body for ten seconds while the same man stands up elsewhere, then it goes", () => {
    const c = crowd();
    c.set("a", man(50, 50)); c.update(DT);
    expect(c.die("a", 1, 0)).toEqual({ x: 50, y: 50, toX: 50, toY: 50, lands: 0 });
    c.set("a", man(56, 50));
    const run = (s: number) => { for (let i = 0; i < s / DT; i++) c.update(DT); };
    run(2);
    expect(drawn(c)).toEqual([2, 0]); expect(rows(c, 0).map((r) => r[2]).sort()).toEqual([0, 1]); expect(c.posed).toBe(1); // the body is still: no work
    run(LIE_S - 2 + FADE_S / 2); expect(rows(c, 0).some((r) => r[3] > 0.3)).toBe(true);
    run(FADE_S); expect(drawn(c)).toEqual([1, 0]);
  });
  it("flies a carried flag up the screen or to a side, turned over the top, in every heading, standing and running", () => {
    for (const v of [0, 6]) for (let h = 0; h < 8; h++) for (let to = 0; to < 8; to++) {
      const c = crowd(), o = { x: 0, y: 0, dx: 0, dy: 0 }; let was = 0;
      for (let i = 0; i < 90; i++) {
        const a = ((i < 45 ? h : to) * Math.PI) / 4;
        c.set("a", man(50, 50, { a, vx: Math.cos(a) * v, vy: Math.sin(a) * v })); c.update(DT); expect(c.back("a", o)).toBe(true);
        expect(o.dy, `${h} to ${to}`).toBeLessThan(-0.15); expect(Math.hypot(o.dx, o.dy)).toBeCloseTo(1, 5);
        const now = Math.atan2(o.dx, -o.dy); if (i) expect(Math.abs(now - was)).toBeLessThan(0.45); was = now;
      }
    }
  });
  it("lets no body lie in a wall: he comes down beside it", () => {
    for (let h = 0; h < 8; h++) {
      const c = crowd(), a = (h * Math.PI) / 4; c.solid = (x) => x >= 51 && x < 52; c.set("a", man(50.64, 50, { a })); c.update(DT); c.die("a", 1, 0);
      for (let i = 0; i < 200; i++) c.update(DT);
      const d = (c as unknown as { data: Float32Array }).data; for (let b = 0; b < bones; b++) expect(d[b * 12 + 3], `heading ${h}`).toBeLessThan(51.02);
    }
  });
  it("never holds more men or bodies than it has room for", () => {
    const c = crowd();
    for (let k = 0; k < 5; k++) { for (let i = 0; i < MEN; i++) c.set(`m${k}-${i}`, man(50, 50)); c.update(DT); for (let i = 0; i < MEN; i++) c.die(`m${k}-${i}`, 0, 1); }
    for (let i = 0; i < MEN; i++) c.set(`n${i}`, man(50, 50));
    c.update(DT);
    expect(drawn(c)[0] + drawn(c)[1]).toBe(MEN + BODIES);
    c.set("one too many", man(50, 50)); c.update(DT); expect(drawn(c)[0] + drawn(c)[1]).toBe(MEN + BODIES);
  });
  it("tells of each footstep of a runner and of none of a man who stands", () => {
    const c = crowd(), at: string[] = []; c.onStep = (_x, _y, id) => { at.push(id); };
    for (let i = 0; i < 120; i++) { c.set("run", man(44 + i * 0.1, 50, { vx: 6 })); c.set("stand", man(50, 52)); c.update(DT); }
    expect(at.every((i) => i === "run")).toBe(true); expect(at.length).toBeGreaterThan(5); expect(at.length).toBeLessThan(16);
  });
});

describe("blood under somebody thrown out of a car", () => {
  it("isn't there before he is", () => {
    const m = new SiegeMarks(), seen = () => ((m.mesh.geometry.getAttribute("how") as THREE.BufferAttribute).array as Float32Array).filter((v, i) => i % 4 === 1 && v > 0).length;
    m.stain(1, 1, 1, 0, LANDS_S); expect(seen()).toBe(0); for (let t = 0; t < LANDS_S - 2 * DT; t += DT) { m.update(DT); expect(seen()).toBe(0); }
    for (let i = 0; i < 4; i++) m.update(DT); expect(seen()).toBe(2); m.stain(5, 5, 1, 0); expect(seen()).toBe(4);
  });
});

describe("several flags on one back", () => {
  it("fan out with room between them, above and beside the helmet, whichever way he looks", () => {
    for (let k = 2; k <= 5; k++) {
      const tips: [number, number][] = [];
      for (let i = 0; i < k; i++) {
        const a = fanAngle(i, k), p = { state: "carried" as const, x: Math.sign(a) * 0.16, y: 0.98, z: 0, dx: Math.sin(a), dz: -Math.cos(a), t: 0.3, side: Math.sign(a), lean: a * FAN_LEAN };
        for (let u = 0; u <= 1; u += 0.1) for (let v = 0; v <= 1; v += 0.1) { // on the screen: x, and up (y * cos 60 - z * sin 60)
          const q = clothAt(p, u, v), up = q[1] * 0.5 - q[2] * 0.866; expect(Math.hypot(q[0], up - 0.85), `${i} of ${k}`).toBeGreaterThan(0.42); // helmet and shoulders
          expect(q[1], `${i} of ${k}`).toBeGreaterThan(1.95); // about the walls' height (2.2 m), so they hide no number
        }
        const m = clothAt(p, 0.5, 0.5); tips.push([m[0], m[1] * 0.5 - m[2] * 0.866]);
      }
      for (let i = 0; i < k; i++) for (let j = 0; j < i; j++) expect(Math.hypot(tips[i][0] - tips[j][0], tips[i][1] - tips[j][1]), `${j} and ${i} of ${k}`).toBeGreaterThan(0.75);
    }
  });
});

describe("an infiltrator nobody should see", () => {
  const I = { cls: "infiltrator", gun: "plasma" } as const, shadows = (c: SiegeCrowd) => c.root.children.filter((o) => o.visible && o.castShadow).reduce((n, o) => n + (((o as THREE.Mesh).geometry as THREE.InstancedBufferGeometry).instanceCount === Infinity ? 0 : ((o as THREE.Mesh).geometry as THREE.InstancedBufferGeometry).instanceCount || 0), 0);
  const all = (c: SiegeCrowd) => batches(c).reduce((n, g) => n + g.instanceCount, 0);
  it("is drawn see-through for his own side, casts no shadow and makes no step", () => {
    const c = crowd(), steps: string[] = []; c.onStep = (_x, _z, id) => steps.push(id);
    for (let i = 0; i < 40; i++) { c.set("a", man(50, 50, { ...I, hidden: true })); c.update(DT); }
    expect(all(c)).toBeGreaterThan(0); expect(shadows(c)).toBe(0);
    for (let i = 0; i < 90; i++) { c.set("a", man(44 + i * DT * 6, 50, { ...I, hidden: true, vx: 6 })); c.update(DT); }
    expect(steps.length).toBe(0);
    for (let i = 0; i < 90; i++) { c.set("a", man(44 + i * DT * 6, 50, { ...I, vx: 6 })); c.update(DT); }
    expect(steps.length).toBeGreaterThan(2); expect(shadows(c)).toBeGreaterThan(0);
  });
  it("is nothing at all to the other side after 0.4 s, and solid again within 0.15 s", () => {
    const c = crowd(), go = (t: number, hidden: boolean) => { for (let i = 0; i < Math.round(t / DT); i++) { c.set("e", man(50, 50, { ...I, enemy: true, hidden })); c.update(DT); } };
    go(0.5, false); expect(shadows(c)).toBe(1);
    go(VEIL_S + 0.03, true); expect(all(c)).toBe(0);
    go(UNVEIL_S + 0.03, false); expect(all(c)).toBe(1); expect(shadows(c)).toBe(1);
  });
  it("comes in gently when the page is first told of him, and nobody else does", () => {
    const c = crowd(); c.set("e", man(50, 50, { ...I, enemy: true })); c.set("r", man(46, 50, { enemy: true })); c.update(DT); expect(shadows(c)).toBe(1);
    for (let i = 0; i < 12; i++) { c.set("e", man(50, 50, { ...I, enemy: true })); c.set("r", man(46, 50, { enemy: true })); c.update(DT); } expect(shadows(c)).toBe(2);
  });
});

describe("the shimmer", () => {
  it("needs only a place and a strength, shows four at most, and fades by itself", () => {
    const s = new SiegeShimmers(); for (let i = 0; i < 7; i++) s.set(`r${i}`, i, 0, 3); s.update(DT); expect(s.count).toBe(SHIMMERS);
    for (let i = 0; i < (FORGET_S + EASE_S) / DT + 3; i++) s.update(DT); expect(s.count).toBe(0);
  });
});

describe("the view through the scope", () => {
  it("glides out at most 25 m within half a second or so, never faster than the land is sent, and comes back to him", () => {
    const v = new ScopeView(); let was = 0, top = 0; const run = (t: number, on: boolean, x: number) => { for (let i = 0; i < Math.round(t / DT); i++) { v.update(DT, on, x, 0); top = Math.max(top, Math.abs(v.x - was) / DT); was = v.x; } };
    run(0.8, true, 60); expect(v.x).toBeGreaterThan(SCOPE_M * 0.9); run(1, true, 60); expect(v.x).toBeLessThanOrEqual(SCOPE_M + 1e-6); expect(v.x).toBeGreaterThan(SCOPE_M - 0.1);
    run(1.6, false, 60); expect(v.out).toBe(false); expect(top).toBeLessThanOrEqual(SCOPE_V + 1e-6);
  });
});

describe("the scene of a match", () => {
  let S: SiegeScene;
  beforeAll(async () => {
    // @ts-ignore: a Node builtin (vitest runs in Node)
    const fs = await import("node:fs");
    const map = JSON.parse(fs.readFileSync(new URL("../../public/siege/cinder-basin.json", import.meta.url), "utf8")) as MapPicture, m = () => new THREE.MeshStandardMaterial();
    S = new SiegeScene(map, { kit: { steel: m(), floor: m(), ground: m(), glow: m(), cloth: m() }, soldier: art, built: assembleBuilt(boxes()) });
  });
  const boxes = () => { const g = new THREE.Group(); for (const n of PART_NAMES) { const b = new THREE.BoxGeometry(); b.setAttribute("uv1", b.getAttribute("uv")); const k = new THREE.Mesh(b, new THREE.MeshStandardMaterial()); k.name = n; g.add(k); } return g; };
  it("draws every mesh and every shadow behind the loading screen, twice over, and leaves no trace of it", () => {
    // the first draw of anything compiles its shader: in a match that is a frame of up to 0.1 s. three.js makes the shadows'
    // shaders again after the first frame, so only what a later frame draws is ready.
    const all: THREE.Mesh[] = [], drawn: Set<THREE.Object3D>[] = [];
    const state = () => { const l: unknown[] = []; S.scene.traverse((o) => { const m = o as THREE.Mesh, g = m.geometry as THREE.InstancedBufferGeometry | undefined; if (m.isMesh) l.push([o.visible, o.castShadow, o.frustumCulled, g!.instanceCount, g!.drawRange.count, (o as THREE.InstancedMesh).count]); }); return l; };
    const seen = (o: THREE.Object3D | null): boolean => !o || (o.visible && seen(o.parent));
    const render = (scene: THREE.Object3D) => { const now = new Set<THREE.Object3D>(); all.length = 0; scene.traverse((o) => { const m = o as THREE.Mesh, g = m.geometry as THREE.InstancedBufferGeometry; if (!m.isMesh) return; all.push(m); if (seen(m) && !m.frustumCulled && g.instanceCount !== 0 && g.drawRange.count !== 0 && (o as THREE.InstancedMesh).count !== 0 && (!m.customDepthMaterial || m.castShadow)) now.add(m); }); drawn.push(now); };
    S.land.updateMatrixWorld(); S.warm({ render } as unknown as THREE.WebGLRenderer); const first = state();
    expect(drawn.length).toBe(2); expect(all.length).toBeGreaterThan(S.land.children.length + 10);
    expect(all.filter((m) => !drawn[1].has(m)).map((m) => m.name || m.parent?.type)).toEqual([]);
    expect(S.land.children.every((o) => o.visible && o.frustumCulled)).toBe(true);
    S.warm({ render } as unknown as THREE.WebGLRenderer); expect(state()).toEqual(first);
  });
  it("gives the camera every side of the map that faces it, the sun's shadow every side that faces away from the sun, and no more", () => {
    const cam = new THREE.Vector3(0, Math.sin(CAMERA_DOWN), Math.cos(CAMERA_DOWN)), sun = new THREE.Vector3(...SUN), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(); let all = 0, eye = 0, dark = 0;
    for (const o of S.land.children as THREE.Mesh[]) {
      const g = o.geometry, p = g.getAttribute("position") as THREE.BufferAttribute, go = (f: () => void) => (f as unknown as () => void).call(o); all += p.count / 3;
      const faces = (d: THREE.Vector3, want: number) => { const r = { ...g.drawRange }, last = Math.min(p.count, r.start + r.count); for (let i = 0; i < p.count; i += 3) { A.fromBufferAttribute(p, i); B.fromBufferAttribute(p, i + 1).sub(A); C.fromBufferAttribute(p, i + 2).sub(A); B.cross(C).normalize(); if (B.dot(d) * want > 0.01 && (i < r.start || i >= last)) return -1e9; } return (last - r.start) / 3; };
      eye += faces(cam, 1); if (!o.castShadow) continue;
      go(o.onBeforeShadow as never); dark += faces(sun, -1); go(o.onAfterShadow as never); expect(g.drawRange.start).toBe(0);
    }
    expect(eye).toBeGreaterThan(all * 0.5); expect(dark).toBeGreaterThan(0); expect(dark).toBeLessThan(all * 0.6); expect(eye).toBeLessThan(all * 0.95);
  });
  it("cuts the map so a view takes a small part of it, and at most 60 pieces with their shadows", () => {
    const f = new THREE.Frustum(), at = (x: number, y: number) => { S.look(x, y, 1920, 1080, 49); S.camera.updateMatrixWorld(); f.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(S.camera.projectionMatrix, S.camera.matrixWorldInverse)); return S.land.children.filter((o) => f.intersectsObject(o)).length; };
    expect(PIECE).toBeGreaterThanOrEqual(20);
    for (let y = 2; y < 100; y += 12) for (let x = 2; x < 100; x += 12) { const n = at(x, y); expect(n, `${x},${y}`).toBeGreaterThan(0); expect(n, `${x},${y}`).toBeLessThan(45); }
  });
  it("finds the place under the cursor at the height shots fly", () => {
    S.look(40, 60, 1280, 720, 28); S.camera.updateMatrixWorld();
    const p = { x: 0, y: 0 };
    for (const [u, v] of [[0.5, 0.5], [0.1, 0.9], [0.8, 0.2]]) { S.under(u, v, p); const q = new THREE.Vector3(p.x, SHOT_Y, p.y).project(S.camera); expect(q.x).toBeCloseTo(u * 2 - 1, 5); expect(q.y).toBeCloseTo(1 - v * 2, 5); }
  });
  it("makes nothing new while a fight runs: the same objects, pools that go round", () => {
    S.look(50, 50, 1280, 720, 28);
    const count = () => { let n = 0; S.scene.traverse(() => { n++; }); return n; };
    S.flag(1, { state: "planted", x: 50, y: 50 }); S.update(DT);
    const was = count();
    for (let i = 0; i < 600; i++) {
      for (let k = 0; k < 12; k++) { S.soldier(`m${k}`, man(44 + k, 46, { vx: 3, enemy: k % 2 > 0 })); if (i % 12 === k) { S.fired(`m${k}`); S.struck(`m${k}`, 1, 0); S.bounced(50, 51, 1, 1); } }
      for (let k = 0; k < 300; k++) S.bullet(45 + (k % 10), 48, 1, 0, 3, k % 3);
      if (i % 30 === 0) S.died(`m${(i / 30) % 12}`, 0, 1);
      S.flag(1, i % 200 < 100 ? { state: "carried", x: 0, y: 0, by: "m3" } : { state: "dropped", x: 48, y: 47 });
      S.update(DT);
    }
    expect(count()).toBe(was); expect(was).toBeLessThan(S.land.children.length + 46);
  });
  it("flies grenades and rockets, and cuts a blast off where a wall stands, with nothing new made", () => {
    S.look(50, 50, 1280, 720, 28); S.update(DT);
    const count = () => { let n = 0; S.scene.traverse(() => { n++; }); return n; }, was = count();
    const fan = (S.blasts.root.children[0] as THREE.Mesh).geometry.getAttribute("position") as THREE.BufferAttribute;
    let wall: [number, number] | null = null; // a place a metre or so south of a wall
    for (let y = 34; y < 66 && !wall; y++) for (let x = 34; x < 66 && !wall; x++) if (S["solid"]((y - 1) * 100 + x) && !S["solid"](y * 100 + x) && !S["solid"]((y + 1) * 100 + x)) wall = [x + 0.5, y + 1];
    for (let i = 0; i < 300; i++) { S.grenade("g", 48 + i * 0.01, 50, Math.max(0, 1 - i * 0.02)); S.rocket("r", 46 + i * 0.01, 50, 1, 0); if (i % 25 === 0) S.blast(48, 52, 3); S.update(DT); }
    expect(count()).toBe(was);
    S.blasts.clear(); fan.array.fill(0); S.blast(wall![0], wall![1], 3);
    let up = 0, far = 0;
    for (let i = 0; i < fan.count; i++) if (fan.getY(i)) { const dx = fan.getX(i) - wall![0], dz = fan.getZ(i) - wall![1]; far = Math.max(far, Math.hypot(dx, dz)); if (Math.abs(dx) < 0.05) up = Math.min(up, dz); }
    expect(far).toBeLessThan(3.05); expect(far).toBeGreaterThan(2); expect(up).toBeGreaterThan(-1.2); S.blasts.clear();
  });
  it("builds, fires, damages and wrecks what engineers build with nothing new made, and draws fewer men in full beside it", () => {
    S.look(50, 50, 1280, 720, 28); S.men.clear(); S.update(DT); expect(S.men.full).toBe(NEAR_MEN);
    const count = () => { let n = 0; S.scene.traverse(() => { n++; }); return n; }, was = count(), sparks = vi.spyOn(S.shots, "spray"), flash = vi.spyOn(S.shots, "blaze");
    for (let i = 0; i < 300; i++) {
      for (let k = 0; k < 12; k++) S.built(`t${k}`, { kind: (["gun", "rocket", "barricade"] as const)[k % 3], x: 44 + k, y: 48, a: i * 0.02, enemy: k % 2 > 0, done: Math.min(1, i / 100), health: 1 - i / 400 });
      if (i > 100 && i % 12 === 0) S.builtFired("t0");
      S.update(DT);
    }
    expect(count()).toBe(was); expect(S.men.full).toBe(NEAR_MEN - 4); expect(flash).toHaveBeenCalled(); expect(sparks).not.toHaveBeenCalled(); // sparks only where somebody works
    S.soldier("e", man(50, 47, { cls: "engineer", build: true })); for (let i = 0; i < 60; i++) S.update(DT);
    expect(sparks.mock.calls.length).toBeGreaterThan(4); expect(sparks.mock.calls.every((c) => c[5] === "spark")).toBe(true);
    S.wrecked("t0"); S.wrecked("t1", false); S.unbuilt("t2"); S.update(DT); expect(S.builts!.has("t0")).toBe(false); expect(S.builts!.count).toBe(11); // both wrecks still lie there
    for (let i = 3; i < 12; i++) S.unbuilt(`t${i}`); S.men.clear(); sparks.mockRestore(); flash.mockRestore(); S.builts!.clear(); S.update(DT); expect(S.men.full).toBe(NEAR_MEN);
  });
  it("has 32 men with plasma guns firing and charging with one draw call more, burns on the walls that leave the stains alone", () => {
    const kinds = () => S.scene.children.length, n = kinds(), gun = (i: number): "plasma-rifle" | "plasma-carbine" => (i % 2 ? "plasma-rifle" : "plasma-carbine");
    for (let i = 0; i < 32; i++) S.soldier(`e${i}`, { x: 42 + (i % 8) * 2, y: 46 + Math.floor(i / 8) * 2, vx: 0, vy: 0, a: 0, enemy: i % 2 > 0, cls: "medic", gun: gun(i) });
    S.look(50, 50, 1280, 720, 28); S.update(DT); for (let i = 0; i < 32; i++) S.fired(`e${i}`);
    for (let i = 0; i < 130; i++) S.plasma(40 + (i % 20), 46 + Math.floor(i / 20), 1, 0, 2, gun(i));
    S.update(DT); const shots = (S as unknown as { shots: { root: THREE.Group } }).shots.root.children.map((o) => (o as THREE.InstancedMesh).count);
    expect(shots).toContain(130); expect(shots).toContain(32); // every drop, every muzzle
    S.reload("e1"); for (let i = 0; i < 60; i++) S.update(DT);
    for (let i = 0; i < 200; i++) S.burst(50, 50, 0, -1, "plasma-rifle");
    S.update(DT); expect(kinds()).toBe(n); expect(BURNS + MARKS).toBeLessThan(100);
    for (let i = 0; i < 32; i++) S.gone(`e${i}`); S.update(DT);
  });
  it("shows plasma, an enemy's shimmer and a stab with nothing new made", () => {
    const count = () => { let n = 0; S.scene.traverse(() => n++); return n; };
    const play = (t: number) => { for (let i = 0; i < t / DT; i++) {
      S.soldier("p", { x: 50, y: 50, vx: 0, vy: 0, a: 0, enemy: false, cls: "infiltrator", gun: "plasma", scope: true }); S.shimmer("77", 53, 52, 2);
      if (i === 30) S.fired("p"); if (i > 30 && i < 60) S.plasma(51.5 + (i - 30) * DT * 13, 50, 1, 0, (i - 30) * DT * 13); if (i === 60) S.burst(58, 50, 1, 0); if (i === 70) S.stabbed("p"); S.update(DT); } };
    play(2); const was = count(); play(2); S.unshimmer("77"); expect(count()).toBe(was); expect(() => { S.stabbed("nobody"); S.fired("nobody"); S.unshimmer("x"); }).not.toThrow(); S.gone("p");
  });
  it("lets stains fade away", () => {
    const op = () => { const h = (S.marks.mesh.geometry as THREE.InstancedBufferGeometry).getAttribute("how") as THREE.BufferAttribute; let n = 0; for (let i = 0; i < MARKS; i++) if (h.getY(i) > 0.01) n++; return n; };
    S.marks.clear(); S.marks.stain(50, 50, 1, 0); expect(op()).toBe(2);
    for (let i = 0; i < (STAIN_S + 1) * 10; i++) S.marks.update(0.1);
    expect(op()).toBe(0);
  });
  it("knows steel underfoot from dirt", () => { expect(S.steel(50, 46)).toBe(true); expect(S.steel(50, 30)).toBe(false); });
});
it("has a bone row as wide as the rig", () => expect(bones).toBe(art.restP.length));

describe("grenades, smoke and the pulse", () => {
  it("puts a cuff on the near men, two on a heavy, and the grenade in a hand until it leaves", () => {
    const own = stickArt(); for (const n of ["cuff", "grenade-frag", "grenade-smoke"] as const) own.arms[n] = own.arms.rifle;
    const c = new SiegeCrowd(own), on = (from: number) => { const g = c as unknown as { copies: { on: boolean }[] }; let n = 0; g.copies.slice(from - MEN - BODIES, -(MEN + BODIES)).forEach((q) => { if (q.on) n++; }); return n; };
    c.view(0, 0, 50, 50); const step = () => { c.set("a", man(0, 0)); c.set("h", man(3, 0, { cls: "heavy" })); c.update(DT); };
    step(); expect(on(-SMALLS)).toBe(3); c.threw("a", "grenade-smoke"); step(); step(); expect(on(-SMALLS)).toBe(4); for (let i = 0; i < 20; i++) step(); expect(on(-SMALLS)).toBe(3);
    c.pulses("a"); for (let i = 0; i < 30; i++) step(); c.dispose();
  });
  it("lets a blast answer: what stands near rocks and settles, a wall spares it, plates come off where it gets worse", () => {
    const b = new SiegeBuilts(assembleBuilt(parts()), { puff: () => {} }), m = new THREE.Matrix4(), up = new THREE.Vector3(), plates = vi.fn(); b.onPlate = plates; b.view(0, 0, 20, 20);
    const lean = () => { b.update(DT); b.root.getMatrixAt(0, m); up.setFromMatrixColumn(m, 1).normalize(); return up.angleTo(new THREE.Vector3(0, 1, 0)); };
    b.set("a", { kind: "gun", x: 2, y: 0, a: 0, enemy: false, health: 0.9 }); expect(lean()).toBeLessThan(1e-6);
    b.shake(0, 0, 3, () => 0.5); expect(lean()).toBeLessThan(1e-6); // behind a wall
    b.shake(0, 0, 3); let top = 0, away = 0; for (let i = 0; i < 24; i++) { const l = lean(); if (l > top) { top = l; away = up.x; } } expect(top).toBeGreaterThan(0.02); expect(top).toBeLessThanOrEqual(ROCK); expect(away).toBeGreaterThan(0); for (let i = 0; i < 4; i++) lean(); expect(lean()).toBeLessThan(1e-6);
    b.set("a", { kind: "gun", x: 2, y: 0, a: 0, enemy: false, health: 0.6 }); b.set("a", { kind: "gun", x: 2, y: 0, a: 0, enemy: false, health: 0.55 }); expect(plates).toHaveBeenCalledTimes(1); b.dispose();
  });
  it("keeps the newest two dozen scorches for a minute, and no stain is lost to them", () => {
    const k = new SiegeMarks(), n = () => { const h = (k.mesh.geometry.getAttribute("how") as THREE.BufferAttribute).array; let c = 0; for (let i = 0; i < h.length; i += 4) if (h[i + 1] > 0) c++; return c; };
    k.stain(0, 0, 1, 0); for (let i = 0; i < 40; i++) k.scorch(i, 0, 1.9, () => 1); k.update(DT); expect(n()).toBe(2 + SCORCHES); for (let i = 0; i < 50; i++) k.update(1); expect(n()).toBe(SCORCHES); for (let i = 0; i < 12; i++) k.update(1); expect(n()).toBe(0); k.dispose();
  });
});
