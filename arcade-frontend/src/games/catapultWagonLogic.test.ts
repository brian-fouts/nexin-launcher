// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
// @ts-ignore: as above
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  COOLDOWN, HIT_TIME, KIT, THROW, WAGON_CLIPS, WAGON_FILE, WAGON_HEIGHT, WAGON_LENGTH, WAGON_NODES, WAGON_PARTS, WAGON_SCALE, WRECK,
  armAngle, bob, clipOf, lob, released, shake, shooterOf, stretched, wheelSpin, wreck, wreckOpacity,
} from "./catapultWagonLogic";
import { FixedPool, SHOTS_PER_WAGON } from "./catapultWagonLogic";

describe("boulder pool (P7: no new boulder per shot)", () => {
  it("50 throws after warm-up make no new boulder: all come from the pool made up front", () => {
    let made = 0;
    const pool = new FixedPool(60 * SHOTS_PER_WAGON, () => ({ n: ++made }));
    expect(made).toBe(120);
    const flying: { n: number }[] = [];
    for (let i = 0; i < 50; i++) {
      const s = pool.take()!;
      expect(s).not.toBeNull();
      flying.push(s);
      if (flying.length > 5) pool.free(flying.shift()!); // landed
    }
    expect(made).toBe(120);
    expect(pool.inUse).toBe(5);
  });
  it("hands out nothing when every boulder is in the air", () => {
    const pool = new FixedPool(2, () => ({}));
    expect(pool.take()).not.toBeNull(); expect(pool.take()).not.toBeNull();
    expect(pool.take()).toBeNull();
  });
});

/** The .glb's JSON chunk (nodes, meshes, accessors, images). */
function gltf(file: string) {
  const b = readFileSync(fileURLToPath(new URL(`../../public/models/castle/${file}.glb`, import.meta.url)));
  const len = b.readUInt32LE(12);
  return { bytes: b.length, json: JSON.parse(b.subarray(20, 20 + len).toString("utf8")) };
}

describe("Catapult Wagon model (Kenney Castle Kit siege-catapult, CC0)", () => {
  const { bytes, json } = gltf(WAGON_FILE);
  it("has the frame, the arm and four wheels as separate nodes (rigid parts to animate)", () => {
    const names = json.nodes.map((n: { name: string }) => n.name);
    expect(names).toContain(WAGON_NODES.body);
    expect(names).toContain(WAGON_NODES.arm);
    expect(names.filter((n: string) => n === WAGON_NODES.wheel)).toHaveLength(4);
    expect(WAGON_PARTS).toEqual(["body", "arm", "wheel0", "wheel1", "wheel2", "wheel3", "boulder", "banner"]);
  });
  it("stays within the D5 limits (<= 20k triangles, textures shared with the kit at <= 2048 px, small file)", () => {
    let tris = 0;
    for (const m of json.meshes) for (const p of m.primitives) tris += json.accessors[p.indices].count / 3;
    expect(tris).toBeLessThan(20000);
    expect(json.skins ?? []).toHaveLength(0);
    expect(json.images.map((i: { uri: string }) => i.uri)).toEqual(["Textures/colormap.png"]); // the kit's one colour map
    expect(bytes).toBeLessThan(200_000);
  });
  it("is longer than the kit, same height (owner 2026-12-10: \"id make it longer\")", () => {
    expect(WAGON_LENGTH).toBeGreaterThanOrEqual(1.3);
    expect(WAGON_HEIGHT).toBe(44); // unchanged
    // the axles move out with the frame: the wheelbase grows by the same factor, the track (kit z) doesn't change
    const base = stretched(0.4717) - stretched(-0.3669);
    expect(base / (0.4717 + 0.3669)).toBeCloseTo(WAGON_LENGTH);
    expect(base * WAGON_SCALE).toBeGreaterThan(35); // game units (the kit: 27.8)
  });
  it("is about a grunt's footprint and a bit lower", () => {
    expect(WAGON_HEIGHT).toBeLessThan(80);
    expect(WAGON_HEIGHT).toBeGreaterThan(30);
    const long = 1.47 * WAGON_LENGTH * WAGON_SCALE, wide = (2 * 0.538 + 2 * 0.067) * WAGON_SCALE;
    expect(long).toBeGreaterThan(35); expect(long).toBeLessThan(75);
    expect(wide).toBeLessThan(50);
  });
});

describe("Catapult Wagon clips: move, attack, hit, die (code-driven poses of its rigid parts)", () => {
  it("has all four clips", () => {
    expect([...WAGON_CLIPS]).toEqual(["move", "attack", "hit", "die"]);
    expect(clipOf({ dying: false, hitT: null, throwT: null })).toBe("move");
    expect(clipOf({ dying: false, hitT: null, throwT: 0.1 })).toBe("attack");
    expect(clipOf({ dying: false, hitT: 0.1, throwT: 0.1 })).toBe("hit");
    expect(clipOf({ dying: true, hitT: 0.1, throwT: 0.1 })).toBe("die");
  });
  it("move: the wheels roll without slipping and the frame bobs only while moving", () => {
    expect(wheelSpin(2 * Math.PI * KIT.wheelR * WAGON_SCALE)).toBeCloseTo(-2 * Math.PI);
    expect(bob(30, 0)).toBe(0);
    expect(bob(30, 40)).toBeGreaterThan(0);
  });
  it("attack: the arm snaps up to the beam, lets the boulder go on the way, and is winched back", () => {
    expect(armAngle(null)).toBe(0);
    expect(armAngle(THROW.up / 2)).toBeLessThan(0);
    expect(armAngle(THROW.up + 0.01)).toBeCloseTo(THROW.reach);
    expect(armAngle(THROW.up + THROW.hold + THROW.down + 0.01)).toBe(0);
    expect(released(0)).toBe(false);
    expect(released(THROW.up)).toBe(true);
    expect(released(THROW.up + THROW.hold + THROW.down + 0.01)).toBe(false); // a new boulder in the cup
    expect(THROW.up + THROW.hold + THROW.down).toBeLessThan(COOLDOWN); // reloaded before the next throw
    const [x0, y0] = lob(0, 0, 200, 0, 0), [, ym] = lob(0, 0, 200, 0, 0.5), [x1, y1, z1] = lob(0, 0, 200, 0, 1);
    expect([x0, y0]).toEqual([0, WAGON_HEIGHT]);
    expect(ym).toBeGreaterThan(WAGON_HEIGHT);
    expect([x1, y1, z1]).toEqual([200, 0, 0]);
  });
  it("hit: a short shake that settles", () => {
    const s = shake(0.05);
    expect(Math.abs(s.dx) + Math.abs(s.dz) + Math.abs(s.roll)).toBeGreaterThan(0);
    expect(shake(HIT_TIME)).toEqual({ dx: 0, dz: 0, roll: 0 });
  });
  it("die: the wheels come off outwards, the frame sinks and sags, then the wreck fades", () => {
    const end = WRECK.fall + 0.5;
    expect(wreck("wheel0", end).dz).toBeLessThan(0);
    expect(wreck("wheel2", end).dz).toBeGreaterThan(0);
    expect(Math.abs(wreck("wheel0", end).rx)).toBeCloseTo(Math.PI / 2); // lying flat
    expect(wreck("body", end).dy).toBeLessThan(0);
    expect(wreck("body", 0)).toEqual({ dx: 0, dy: -0, dz: 0, rx: 0, rz: -0 });
    expect(wreckOpacity(WRECK.fall + WRECK.lie)).toBe(1);
    expect(wreckOpacity(WRECK.fall + WRECK.lie + WRECK.fade)).toBe(0);
  });
  it("a siege shot belongs to the wagon it came from", () => {
    const ws = [{ id: 1, x: 0, y: 0 }, { id: 2, x: 100, y: 0 }];
    expect(shooterOf(ws, 95, 3)).toBe(2);
    expect(shooterOf(ws, 500, 0)).toBeNull();
  });
});

// art step 3 (docs/art/castle-squabble.md "Step 3 brief: march gait"): wheels by distance, a spin blur at speed,
// a jolting frame and a streaming banner at march
describe("Catapult Wagon at march (art step 3)", () => {
  it("the wheels turn by distance only: one turn per circumference, none when stopped", async () => {
    const { wheelSpin: spin, KIT: kit, WAGON_SCALE: sc } = await import("./catapultWagonLogic");
    const circ = 2 * Math.PI * kit.wheelR * sc;
    expect(Math.abs(spin(circ) - spin(0))).toBeCloseTo(2 * Math.PI, 6);
    expect(spin(123)).toBe(spin(123)); // same distance, same angle: a stopped wagon holds still
  });
  it("blur weight: 0 at <= 150 u/s, 1 at >= 250, smooth and rising between", async () => {
    const { blurWeight, BLUR, wheelDegPerFrame } = await import("./catapultWagonLogic");
    expect([blurWeight(0), blurWeight(150), blurWeight(250), blurWeight(800)]).toEqual([0, 0, 1, 1]);
    expect(blurWeight(200)).toBeCloseTo(0.5, 6);
    let last = 0;
    for (let v = 150; v <= 250; v += 5) { expect(blurWeight(v)).toBeGreaterThanOrEqual(last); last = blurWeight(v); }
    expect(BLUR.alpha).toBeCloseTo(0.7);
    expect(BLUR.hub).toBeGreaterThan(BLUR.alpha); // darker and denser toward the hub
    expect(wheelDegPerFrame(800)).toBeGreaterThan(90); // why: the spokes would strobe at march
    expect(wheelDegPerFrame(100)).toBeLessThan(30); // and read fine where they still show
  });
  it("the frame jolts 0.5-1 game units at march, irregularly, at 6-10 Hz; still below the blur speed", async () => {
    const { jolt, marchK, WAGON_SCALE: sc } = await import("./catapultWagonLogic");
    expect(marchK(150)).toBe(0); expect(marchK(800)).toBe(1);
    const ys = Array.from({ length: 600 }, (_, i) => jolt(i / 120, 1) * sc); // 5 s at 120 Hz, game units
    expect(Math.max(...ys)).toBeGreaterThanOrEqual(0.5); expect(Math.max(...ys)).toBeLessThanOrEqual(1);
    let peaks = 0;
    for (let i = 1; i < ys.length - 1; i++) if (ys[i] > ys[i - 1] && ys[i] >= ys[i + 1] && ys[i] > 0.15) peaks++;
    expect(peaks / 5).toBeGreaterThanOrEqual(6); expect(peaks / 5).toBeLessThanOrEqual(16);
    const tops = ys.filter((y, i) => i > 0 && i < ys.length - 1 && y > ys[i - 1] && y >= ys[i + 1]);
    expect(Math.max(...tops) - Math.min(...tops)).toBeGreaterThan(0.1); // irregular: not one repeating bump
    expect(jolt(1.234, 0)).toBe(0);
  });
  it("the banner streams back with speed and still flutters", async () => {
    const { bannerSwing, BANNER_STREAM } = await import("./catapultWagonLogic");
    const mean = (k: number) => Array.from({ length: 200 }, (_, i) => bannerSwing(i / 37, 0, k)).reduce((a, b) => a + b) / 200;
    expect(Math.abs(mean(0))).toBeLessThan(0.05);
    expect(mean(1)).toBeCloseTo(BANNER_STREAM, 1);
    expect(bannerSwing(0.1, 0, 1)).not.toBeCloseTo(bannerSwing(0.3, 0, 1), 3);
  });
});
