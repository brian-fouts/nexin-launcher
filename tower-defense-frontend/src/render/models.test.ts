// Tower models (owner): doubling at levels 5 and 10 adds nozzles/barrels to one body ("a fire hydrant with 2 holes,
// not a pair of fire hydrants"); the oil tower is a pump spraying oil up, and a refinery once upgraded.
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { buildTower } from "./models";
import { oilArc, OIL_GRAVITY } from "./effects";

const TYPES = ["machine_gun", "laser", "flamethrower", "cannon", "rocket", "slime", "plague", "tesla", "ice", "marker", "oil", "beacon", "arrow"]; // arrow: built, not in the game yet

function meshes(o: THREE.Object3D) {
  let n = 0;
  o.traverse((c) => { if ((c as THREE.Mesh).isMesh) n++; });
  return n;
}

describe("doubled towers", () => {
  it("keep one body and get one more weapon each time they double", () => {
    for (const type of TYPES) {
      const t = buildTower(type, "#cc4444");
      for (const [level, n] of [[1, 1], [5, 2], [10, 4]]) {
        t.setLevel(level);
        const want = type === "laser" ? 1 : n;
        expect(t.look().bodies, type).toBe(1);
        expect(t.look().weapons, `${type} ${level}`).toBe(want);
        expect(t.muzzles, `${type} ${level}`).toHaveLength(want);
      }
    }
  });

  it("add weapons, not whole towers: a level-10 tower has fewer parts than four level-1 towers (copies made exactly 4x)", () => {
    for (const type of TYPES.filter((t) => t !== "laser" && t !== "oil")) {
      const t = buildTower(type, "#cc4444");
      t.setLevel(1);
      const one = meshes(t.head);
      t.setLevel(10);
      expect(meshes(t.head), type).toBeLessThan(one * 4);
    }
  });

  it("the flamethrower has one tank with four nozzles coming out of it at level 10", () => {
    const t = buildTower("flamethrower", "#ff5522");
    t.setLevel(10);
    const tanks: THREE.Object3D[] = [];
    t.head.traverse((o) => { if (o.name === "tank") tanks.push(o); });
    expect(tanks).toHaveLength(1);
    const spots = t.muzzles.map((m) => m.getWorldPosition(new THREE.Vector3()));
    for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) {
      expect(spots[i].distanceTo(spots[j])).toBeGreaterThan(0.5); // separate nozzles
    }
  });

  it("swivelling weapons turn to their own targets; fixed ones stay put", () => {
    const fire = buildTower("flamethrower", "#ff5522");
    fire.setLevel(5);
    fire.root.updateMatrixWorld(true);
    const before = fire.muzzles[1].getWorldPosition(new THREE.Vector3());
    fire.aimWeapons([0, Math.PI / 2], 0);
    fire.root.updateMatrixWorld(true);
    expect(fire.muzzles[1].getWorldPosition(new THREE.Vector3()).distanceTo(before)).toBeGreaterThan(1);
  });
});

describe("oil tower", () => {
  it("is a pump at first and a refinery once upgraded, and never turns to aim", () => {
    const t = buildTower("oil", "#222222");
    t.setLevel(1);
    expect(t.look().body).toBe("pumpjack");
    expect(t.turns).toBe(false);
    t.setLevel(5); // owner: a gradual change: the pumpjack still works beside the first columns
    expect(t.look().body).toBe("rig to refinery");
    let pumps = 0;
    t.root.traverse((o) => { if (o.name === "pumpjack") pumps++; });
    expect(pumps).toBe(1);
    t.setLevel(10);
    expect(t.look().body).toBe("refinery");
    expect(t.look().weapons).toBe(4);
    expect(buildTower("cannon", "#333333").turns).toBe(true);
  });

  it("shoots oil up into the air and it comes down on the target", () => {
    const from = new THREE.Vector3(0, 8, 0);
    const a = oilArc(from, 30, 0, -20);
    expect(a.vy).toBeGreaterThan(20); // up first
    const peak = from.y + (a.vy * a.vy) / (2 * OIL_GRAVITY);
    expect(peak).toBeGreaterThan(from.y + 6);
    const yAt = from.y + a.vy * a.time - (OIL_GRAVITY * a.time * a.time) / 2;
    expect(yAt).toBeCloseTo(0, 5);
    expect(from.x + a.vx * a.time).toBeCloseTo(30, 5);
    expect(from.z + a.vz * a.time).toBeCloseTo(-20, 5);
  });
});

describe("castle", () => {
  it("is on fire below 5 lives, with flames on it", async () => {
    const { castleOnFire } = await import("../game/rules");
    const { buildCastle } = await import("./castle");
    expect([6, 5, 4, 1, 0].map(castleOnFire)).toEqual([false, false, true, true, true]);
    const c = buildCastle(0, 0, 16, 0);
    const fx = { glow: { emit: () => {} }, smoke: { emit: () => {} } } as never;
    const flames = () => { let n = 0; c.group.traverse((o) => { if ((o as THREE.InstancedMesh).isInstancedMesh && o.visible) n += (o as THREE.InstancedMesh).count; }); return n; };
    c.update(1, 0.016, fx);
    expect(flames()).toBe(0);
    c.setBurning(true);
    c.update(1, 0.016, fx);
    expect(c.burning).toBe(true);
    expect(flames()).toBeGreaterThan(10);
  });
});

describe("oil rig grows a piece every level (owner: not only bigger until level 5)", () => {
  it("each level 1-9 looks different from the one before", () => {
    const counts: number[] = [];
    for (let lv = 1; lv <= 9; lv++) {
      const m = buildTower("oil", "#2b2622");
      m.setLevel(lv);
      let n = 0;
      m.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) n++; });
      counts.push(n);
    }
    for (let i = 1; i < counts.length; i++) expect(counts[i], `level ${i + 1}`).not.toBe(counts[i - 1]);
  });
});

describe("tesla (owner: only one ball on top, even maxed)", () => {
  it("has exactly one orb at levels 1, 5 and 10", () => {
    for (const lv of [1, 5, 10]) {
      const m = buildTower("tesla", "#3a6ea5");
      m.setLevel(lv);
      let orbs = 0;
      m.root.traverse((o) => { if (o.name === "orb") orbs++; });
      expect(orbs, `level ${lv}`).toBe(1);
    }
  });
});

describe("laser (owner: a particle accelerator, not a second Tesla coil)", () => {
  it("has a storage ring with magnets and a beam line that aims", () => {
    const m = buildTower("laser", "#3a6ea5");
    m.setLevel(10);
    let rings = 0, orbs = 0;
    m.root.traverse((o) => {
      if (o.name === "storage ring") rings++;
      if (o.name === "orb") orbs++;
    });
    expect(rings).toBe(1);
    expect(orbs).toBe(0);
    expect(m.look().weapons).toBe(1);
    expect(m.turns).toBe(true);
  });
});


describe("rocket launcher (owner: fires volleys ahead that veer off in the air)", () => {
  it("is one launcher box whose tube grid grows with doubling, and it turns to aim", () => {
    for (const [lv, tubes] of [[1, 4], [5, 6], [10, 9]] as const) {
      const m = buildTower("rocket", "#3a6ea5");
      m.setLevel(lv);
      let boxes = 0, t = 0;
      m.root.traverse((o) => { if (o.name === "launcher") boxes++; if (o.name === "tube") t++; });
      expect([boxes, t], `level ${lv}`).toEqual([1, tubes]);
      expect(m.turns).toBe(true);
    }
  });
  it("rockets veer visually but launch and finish on the true path", async () => {
    const { rocketVeer, ROCKET_VEER_SECONDS } = await import("./effects");
    for (const seed of [1, 2, 3, 7, 11]) {
      expect(rocketVeer(0, seed).side).toBeCloseTo(0);
      expect(rocketVeer(0, seed).up).toBeCloseTo(0);
      expect(rocketVeer(ROCKET_VEER_SECONDS, seed).side).toBeCloseTo(0);
      expect(rocketVeer(ROCKET_VEER_SECONDS + 3, seed).up).toBeCloseTo(0);
    }
    const sides = [1, 2, 3, 4, 5, 6, 7, 8].map((s) => Math.sign(rocketVeer(ROCKET_VEER_SECONDS / 2, s).side));
    expect(new Set(sides).size).toBe(2); // different rockets swing different ways
  });
});

describe("upgrade themes (owner: every tower type looks different when upgraded)", () => {
  it("gives every type but cannon and beacon its own pieces, one more per level, shared with no other type", async () => {
    const { THEMED, themeParts, buildTheme } = await import("./themes");
    expect([...THEMED].sort()).toEqual(TYPES.filter((t) => t !== "cannon" && t !== "beacon").sort());
    const owner = new Map<string, string>();
    for (const type of THEMED) {
      for (let l = 2; l <= 10; l++) expect(themeParts(type, l).length, `${type} ${l}`).toBe(l - 1);
      for (const p of themeParts(type, 10)) {
        expect(owner.get(p), `${p} is used by ${owner.get(p)} and ${type}`).toBeUndefined();
        owner.set(p, type);
      }
      for (let l = 1; l <= 12; l++) buildTheme(type, l, "#3a6ea5", 2).animate(1, true); // builds and animates at every level
    }
  });
  it("themed towers no longer get the shared glowing crown, energy ring or halo", () => {
    for (const type of TYPES.filter((t) => t !== "beacon")) {
      const m = buildTower(type, "#3a6ea5");
      m.setLevel(10);
      const names = new Set<string>();
      m.root.traverse((o) => names.add(o.name));
      for (const shared of ["crown", "energy ring", "halo"]) expect(names.has(shared), `${type} ${shared}`).toBe(false);
    }
  });
});

describe("marker (owner: a radar tower that shows when it did something)", () => {
  it("is a lattice mast with spinning radar antennas, one per weapon, and no eyes", () => {
    for (const [lv, n] of [[1, 1], [5, 2], [10, 4]] as const) {
      const m = buildTower("marker", "#3a6ea5");
      m.setLevel(lv);
      expect(m.look().weapons).toBe(n);
      let spinners = 0;
      m.root.traverse((o) => { if (o.name === "spin") spinners++; });
      expect(spinners).toBeGreaterThanOrEqual(n);
    }
  });
  it("draws a ping for each mark event", async () => {
    const src = (await import("./world.ts?raw")).default as string;
    expect(src).toMatch(/case "mark":[\s\S]*this\.effects\.ping\(/);
  });
});

describe("slime and plague (owner: relatable looks, no retune)", () => {
  it("slime is a snail that turns to aim; doubling adds baby snails riding its shell", () => {
    for (const [lv, n] of [[1, 1], [5, 2], [10, 4]] as const) {
      const m = buildTower("slime", "#3a6ea5");
      m.setLevel(lv);
      expect(m.look()).toMatchObject({ body: "slime", bodies: 1, weapons: n });
      expect(m.turns).toBe(true);
    }
  });
  it("plague is a barn that stays put with a rat at every door", () => {
    for (const [lv, n] of [[1, 1], [5, 2], [10, 4]] as const) {
      const m = buildTower("plague", "#3a6ea5");
      m.setLevel(lv);
      let rats = 0;
      m.root.traverse((o) => { if (o.name === "rat") rats++; });
      expect(rats).toBe(n);
      expect(m.turns).toBe(false);
    }
  });
  it("plague shots are rats running on the ground", async () => {
    const { projectileLook } = await import("./effects");
    expect(projectileLook("plague").y).toBeLessThan(1);
    const src = (await import("./effects.ts?raw")).default as string;
    expect(src).toMatch(/kind === "plague" \? buildRat\(\)/);
  });
});

describe("open-source trees (owner: more polished trees and castle)", () => {
  it("tints every tree green, never black, wherever it stands", async () => {
    const { treeTint } = await import("./scenery");
    for (const [x, z] of [[-317.4, -88.2], [0, 0], [123.4, -456.7], [-0.001, -999], [77, 3]]) {
      const c = treeTint(x, z, "#2f6b3a", "#3c7a44");
      expect(c.g, `${x},${z}`).toBeGreaterThan(0.08);
      expect(c.g).toBeGreaterThan(c.r);
    }
  });
  it("picks a model per position deterministically and sizes it to the old tree", async () => {
    const { treePick, fitScale } = await import("./art");
    expect(treePick(12.5, -40, 6)).toBe(treePick(12.5, -40, 6));
    const picks = new Set(Array.from({ length: 200 }, (_, i) => treePick(i * 7.1, -i * 3.3, 6)));
    expect(picks.size).toBe(6);
    expect(fitScale(new THREE.Vector3(0.5, 1.5, 0.5), 12, 100)).toBeCloseTo(8);
    expect(fitScale(new THREE.Vector3(1, 1, 1), 12, 6)).toBeCloseTo(6); // never wider than allowed
  });
  it("the castle kit keeps the old footprint (corner towers at ±11.5) and the models are CC0", async () => {
    const { KIT_TILE } = await import("./castle");
    expect(2 * KIT_TILE).toBeCloseTo(11.5);
    const license = (await import("../../public/models/LICENSE.md?raw")).default as string;
    expect(license).toMatch(/CC0/);
  });
});

