// The Diggings as the game puts them together (siegeDig.ts), on the real map with the Scuttler's real clips and a triangle for its body.
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Beast } from "../games/siegeHunt";
import { Places } from "../games/siegeHunt";
import clips from "./siegeScuttlerClips.json";
import { makeRig, type CreatureClips } from "./siegeCreatureMotion";
import type { CreatureArt } from "./siegeCreaturePack";
import { SCUTTLER_KIND, ScuttlerMotion } from "./siegeScuttler";
import { SiegeDig, digIn, type DigEars } from "./siegeDig";
import { SINK_IN } from "./siegeEarth";
import { CREATURE_VOICES, HUNT_CLIPS, HUNT_LOOPS, SiegeHuntSounds } from "./siegeHuntSounds";
import type { MapPicture } from "./siegeMapArt";
import { SiegeScene } from "./siegeScene";
import { stickArt } from "./siegeStickMan.fixture";

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 }); // the whole map is built: seconds on a busy machine
const map = JSON.parse(readFileSync(new URL("../../public/siege/the-diggings.json", import.meta.url), "utf8")) as MapPicture, DT = 1 / 60;
const tri = () => { const g = new THREE.BufferGeometry(); for (const [n, k] of [["position", 3], ["normal", 3], ["uv", 2], ["uv1", 2], ["color", 3], ["skinIndex", 4], ["skinWeight", 4]] as const) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(3 * k), k)); return g; };
const scuttler = (): CreatureArt => ({ rig: makeRig(clips as unknown as CreatureClips, SCUTTLER_KIND), make: (r, s) => new ScuttlerMotion(r, s), near: tri(), far: tri(), shadow: tri(), map: new THREE.Texture(), normal: new THREE.Texture() });
const mat = () => new THREE.MeshStandardMaterial(), kit = { steel: mat(), floor: mat(), ground: mat(), glow: mat(), cloth: mat() } as any;
const beast = (o: Partial<Beast> = {}): Beast => ({ n: 1234, kind: 1, x: 50, y: 60, vx: 0, vy: 0, a: 0, state: 0, ghost: false, strikes: false, leaps: false, hole: null, climbed: 0, ...o });

describe("The Diggings in a match", () => {
  let s: SiegeScene, d: SiegeDig; const heard: string[] = [];
  const ears: DigEars = { step: () => {}, at: (k) => heard.push(k), event: (w) => heard.push(w), engine: (k) => heard.push(`engine ${k}`), dig: () => heard.push("dig") };
  const tick = (b: Beast[], n = 1, each = () => {}) => { for (let i = 0; i < n; i++) { d.creatures(b, DT); s.update(DT); each(); } };
  beforeAll(() => { const t = new THREE.Texture(); s = new SiegeScene(map, { kit, soldier: stickArt() }, digIn({ earth: { soft: t, softN: t, firm: t, firmN: t }, scuttler: scuttler() })); d = s.part as SiegeDig; d.ears = ears; s.look(50, 60, 1280, 720, 28); });

  it("draws the land with the earth, and a map without it is the scene as it was", () => {
    expect(s.part).toBe(d); expect((s.land.children.find((o) => o.name === "ground") as THREE.Mesh).material).toBe(d.kit.ground); expect(d.kit.ground).not.toBe(kit.ground);
  });
  it("makes one of everything behind the loading screen and leaves only the pillars", () => {
    d.warm(50, 76); s.update(DT); d.clear(); expect(d.works.things).toBe(10); d.pack.update(DT); expect(d.pack.posed).toBe(0);
  });
  it("shows what the game knows of each place", () => {
    const p = new Places(map); d.places(p.all.values(), { holes: [], dug: 0, open: false }); expect(d.works.things).toBe(10 + 1 + 9 + 3 + 3); s.update(0.6);
    p.all.get("west mouth 1")!.health = 0; p.generator.health = 0.5; heard.length = 0; d.places(p.all.values(), { holes: ["west"], dug: 7, open: false }); expect(heard).toEqual(expect.arrayContaining(["slide", "bitten", "engine 1", "dig"]));
    const blast = vi.spyOn(s, "blast"), g = p.generator; g.health = 0; for (let i = 0; i < 3; i++) d.places(p.all.values(), { holes: [], dug: 0, open: false });
    expect(blast.mock.calls).toEqual([[g.x, g.y, 3]]); blast.mockRestore(); // it blows up in the game's own fire, once
  });
  it("lets a creature climb out at the rim and then run where it really is, without a jump", () => {
    const hole = { name: "west mouth 1", x: 50, y: 60 }, at: number[] = [], id = "1234"; d.pack.clear();
    const body = () => { const m = d.pack.motion(id)!; at.push(m.P[3]); };
    for (let i = 1; i <= 60; i++) tick([beast({ state: 1, hole, x: 50 + 1.5 * i / 60, climbed: i / 2 })], 1, body);
    expect(d.pack.state(id)).toBe("climb_out"); for (let i = 0; i < 40; i++) tick([beast({ x: 51.5 + 5.25 * i * DT, vx: 5.25 })], 1, body);
    expect(Math.max(...at.slice(1).map((x, i) => Math.abs(x - at[i])))).toBeLessThan(0.16); expect(at.at(-1)!).toBeGreaterThan(53.5); tick([]); expect(d.pack.motion(id)).toBeNull();
  });
  it("warns before it leaps, leaves the ground when the game says so, and is heard to bite once", () => {
    heard.length = 0; tick([beast({ vx: 2, x: 50 })], 20); const run: string[] = []; let x = 50.7;
    for (let i = 0; i < 24; i++) tick([beast({ state: 2, strikes: i === 0, x })], 1, () => run.push(d.pack.state("1234")!));
    expect(run).toContain("crouch"); expect(run).not.toContain("hop_bite");
    for (let i = 0; i < 16; i++) { x += i < 8 ? 1.5 / 8 : 0; tick([beast({ state: 3, leaps: i === 0, x })], 1, () => run.push(d.pack.state("1234")!)); }
    expect(run.slice(24, 27)).toContain("hop_bite"); for (let i = 0; i < 18; i++) tick([beast({ state: 4, x })], 1, () => run.push(d.pack.state("1234")!));
    expect(run.at(-5)).toBe("settle"); expect(heard.filter((k) => k === "bite").length).toBe(1);
  });
  it("chews with a sound about once a second, and falls where it was shot", () => {
    heard.length = 0; tick([beast({ state: 5 })], 180); expect(d.pack.state("1234")).toBe("gnaw"); const n = heard.filter((k) => k === "gnaw").length; expect(n).toBeGreaterThan(1); expect(n).toBeLessThan(4);
    d.struck(1234, 50, 60, 1, 0); d.died(1234, 50, 60, 1, 0); expect(heard).toContain("die"); expect(d.pack.motion("1234")).toBeNull(); tick([]);
  });
  it("leaves prints in soft earth only, where boots sink in", () => {
    let soft: [number, number] | null = null, hard: [number, number] | null = null; for (let y = 30; y < 90; y++) for (let x = 5; x < 95; x++) if (d.earth.depth(x + 0.5, y + 0.5) > 0.4) soft = [x + 0.5, y + 0.5]; else if (d.deep(x + 0.5, y + 0.5) === 0) hard = [x + 0.5, y + 0.5];
    expect(d.boot("1", ...soft!)).toBe(true); expect(d.deep(...soft!)).toBeCloseTo(SINK_IN); expect(d.boot("1", ...hard!)).toBe(false);
  });
});

describe("its sounds", () => {
  it("are there, a pack is one patter, and creatures never take more than their voices", () => {
    // @ts-ignore: as above
    for (const f of [...Object.values(HUNT_CLIPS).flat(), ...HUNT_LOOPS]) expect(readFileSync(new URL(`../../public/sfx/${f}.mp3`, import.meta.url)).length, f).toBeGreaterThan(1000);
    const out: string[] = [], on = new Map<string, number>(), q = new SiegeHuntSounds((n) => out.push(n), async () => {}, (n) => ({ vol: 0, set: (v: number) => { on.set(n, v); }, stop: () => { on.delete(n); } }));
    q.ear(50, 60, 20, 12); for (let i = 0; i < 40; i++) q.step(50 + (i % 9), 60, 5, false); q.update(DT); expect(out.length).toBe(1);
    for (let i = 0; i < 20; i++) q.at("bite", 52, 60); q.update(DT); expect(out.length).toBe(CREATURE_VOICES); q.at("slide", 52, 60); q.update(DT); expect(out.length).toBe(CREATURE_VOICES + 1);
    q.at("bite", 5, 5); q.update(1); expect(out.length).toBe(CREATURE_VOICES + 1); // far off the screen
    for (let i = 0; i < 60; i++) { q.engine(0, 52, 60); q.dig(0.8, 55, 60); q.update(DT); } expect(on.get("nb_diesel")).toBeGreaterThan(0.1); expect(on.get("nb_dig")).toBeGreaterThan(0.1);
    for (let i = 0; i < 180; i++) { q.engine(3, 52, 60); q.update(DT); } expect([...on.keys()]).toEqual([]); // broken and dug: silent
  });
});
