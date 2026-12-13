import { describe, expect, it } from "vitest";
import { Polyline, distToPolyline, rng } from "./geometry";
import { blendRows, lerpAngle, SnapshotBuffer } from "./interp";
import type { GameConfig, GameMap, MonsterRow, Snapshot, TowerRow } from "./protocol";
import { buildBlocker, castleStage, formatClock, formatNumber, monsterScale, moveDirection, placementError } from "./rules";

const MAP: GameMap = {
  seed: 1,
  bounds: { minX: -160, maxX: 160, minZ: -160, maxZ: 160 },
  path: { halfWidth: 7, points: [[-150, 0], [150, 0]] },
  river: { halfWidth: 8, points: [[60, -160], [60, 160]] },
  lakes: [[-100, 100, 10]],
  bridges: [],
  trees: [[0, 40, 3, 0, 1]],
  rocks: [[30, 40, 2]],
  castle: { x: 0, z: 140, r: 17 },
  spawn: { x: -150, z: 0 },
};
const CFG = {
  rules: { startingLives: 20, startingGold: 100, endlessLevel: 60, tickRate: 20, snapshotEvery: 2 },
  character: { speed: 53, radius: 2.5, color: "#fff" },
  monsters: { grunt: { label: "Grunt", health: 12, speed: 35.5, radius: 2.4, gold: 10, color: "#000" } },
  towers: { machine_gun: { label: "MG", description: "", cost: 100, radius: 5, range: 55, attack: "hitscan", color: "#888" } },
} as GameConfig;

const err = (x: number, z: number, gold = 100, towers: TowerRow[] = [], player: [number, number] = [x, z]) =>
  placementError(MAP, CFG, towers, player, gold, "machine_gun", x, z);

describe("placementError (mirrors the server)", () => {
  it("allows open ground next to the player", () => expect(err(-20, -40)).toBeNull());
  it("needs the player touching", () => {
    expect(err(-20, -40, 100, [], [-20 + 7.6, -40])).toBe("Walk closer to build there.");
    expect(err(-20, -40, 100, [], [-20 + 7.4, -40])).toBeNull();
  });
  it("refuses path, water, lake, castle, trees, rocks, overlap, gold", () => {
    expect(err(0, 3)).toBe("Towers can't go on the path.");
    expect(err(60, -50)).toBe("Towers can't go in the water.");
    expect(err(-100, 100)).toBe("Towers can't go in the water.");
    expect(err(0, 130)).toBe("Towers can't go on the castle.");
    expect(err(0, 40)).toBe("A tree is in the way.");
    expect(err(30, 40)).toBe("A rock is in the way.");
    expect(err(-20, -40, 100, [[1, "machine_gun", -26, -40, 1, 0, 0, 150, 50]])).toBe("Towers can't overlap.");
    expect(err(-20, -40, 99)).toBe("Not enough gold.");
    expect(err(158, -40)).toBe("That's off the map.");
  });
});

describe("buildBlocker (walk there, then build)", () => {
  const block = (x: number, z: number, gold = 100, player: [number, number] = [x + 40, z]) =>
    buildBlocker(MAP, CFG, [], player, gold, "machine_gun", x, z);
  it("lets a far good spot through, but not a far bad one or one you can't pay for", () => {
    expect(block(-20, -40)).toBeNull();
    expect(block(0, 3)).toBe("Towers can't go on the path.");
    expect(block(-20, -40, 99)).toBe("Not enough gold.");
  });
});

describe("controls", () => {
  it("WASD moves on the ground, diagonals normalized; arrows don't move the player", () => {
    expect(moveDirection(new Set(["KeyW"]))).toEqual([0, -1]);
    const [dx, dz] = moveDirection(new Set(["KeyS", "KeyD"]));
    expect(dx).toBeCloseTo(Math.SQRT1_2);
    expect(dz).toBeCloseTo(Math.SQRT1_2);
    expect(moveDirection(new Set(["ArrowUp"]))).toEqual([0, 0]);
  });
});

describe("formatting", () => {
  it("clock and numbers", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(125.9)).toBe("2:05");
    expect(formatClock(3725)).toBe("1:02:05");
    expect(formatNumber(1234567)).toBe("1,234,567");
  });
});

describe("castle stage", () => {
  it("busts up as lives drop", () => {
    expect([20, 16, 15, 10, 5, 1, 0].map((l) => castleStage(l, 20))).toEqual([0, 0, 1, 2, 3, 3, 4]);
  });
});

describe("monster scale", () => {
  it("grows slowly and caps", () => {
    expect(monsterScale(12, 12)).toBe(1);
    expect(monsterScale(24, 12)).toBeCloseTo(1.07);
    expect(monsterScale(1e12, 12)).toBe(1.7);
  });
});

describe("geometry", () => {
  it("polyline walking and distance", () => {
    const p = new Polyline([[0, 0], [10, 0], [10, 10]]);
    expect(p.length).toBe(20);
    expect(p.point(15)).toEqual([10, 5]);
    expect(p.tangent(15)).toEqual([0, 1]);
    expect(distToPolyline(5, 3, p.pts)).toBe(3);
  });
  it("seeded random is repeatable", () => {
    const a = rng(7);
    const b = rng(7);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});

const snap = (t: number, monsters: Snapshot["monsters"]): Snapshot => ({
  type: "snap", t, phase: "wave", paused: false, pausedBy: null, level: 1, endless: false, countdown: null,
  nextWaveSize: null, remaining: 1, lives: 20, gold: 0, result: null, player: [0, 0], towers: [], monsters,
  projectiles: [], puddles: [], beams: [], events: [], spectators: [],
});

describe("interpolation", () => {
  it("blends positions between snapshots and shows new monsters where they are", () => {
    const m = blendRows([[1, 0, 0, 12, 12, 0, 10]], [[1, 10, 20, 12, 12, 0, 10], [2, 5, 5, 12, 12, 0, 10]], 0.5);
    expect(m.get(1)).toMatchObject({ x: 5, z: 10 });
    expect(m.get(2)).toMatchObject({ x: 5, z: 5 });
  });
  it("samples ~120 ms in the past", () => {
    const buf = new SnapshotBuffer();
    buf.push(snap(0, []), 1.0);
    buf.push(snap(0.1, []), 1.1);
    buf.push(snap(0.2, []), 1.2);
    const s = buf.sample(1.27)!;
    expect(s.a.t).toBe(0.1);
    expect(s.b.t).toBe(0.2);
    expect(s.alpha).toBeCloseTo(0.5);
    expect(buf.latest()!.t).toBe(0.2);
  });
  it("angles take the short way", () => {
    expect(lerpAngle(3, -3, 0.5)).toBeCloseTo(Math.PI, 1);
  });
});

describe("icon colours", () => {
  it("lifts dark tower colours, keeps bright ones", async () => {
    const { iconColor } = await import("../ui/icons");
    expect(iconColor("#ffd25a")).toBe("#ffd25a");
    expect(iconColor("#2b2622")).toMatch(/^rgb\(/);
  });
});

describe("monster models", () => {
  it("every kind has its own model; unknown kinds fall back to the grunt", async () => {
    const { MonsterRenderer } = await import("../render/models");
    const parts = (k: string) => new MonsterRenderer(k, 4).group.children.length;
    for (const k of ["grunt", "runner", "brute", "swarm"]) expect(parts(k)).toBeGreaterThan(3);
    expect(parts("nope")).toBe(parts("grunt"));
    expect(new Set(["grunt", "runner", "brute", "swarm"].map(parts)).size).toBeGreaterThan(1);
  });
});

describe("lakes", () => {
  it("the drawn shore wobbles but stays inside the rule circle, and overlapping lakes merge into one surface", async () => {
    const { shoreRadius, waterMesh, lakeDepth } = await import("./lakes");
    const lake: [number, number, number] = [0, 0, 20];
    const rs = Array.from({ length: 360 }, (_, k) => shoreRadius(lake, 0, (k / 360) * Math.PI * 2));
    expect(Math.max(...rs)).toBeLessThanOrEqual(20);
    expect(Math.min(...rs)).toBeGreaterThanOrEqual(11);
    expect(Math.max(...rs) - Math.min(...rs)).toBeGreaterThan(5); // has character, not a circle
    const two = { ...MAP, river: { ...MAP.river, points: [] }, lakes: [[0, 0, 20], [15, 0, 12]] } as GameMap;
    const { xz } = waterMesh(two, 0);
    let area = 0;
    let up = true;
    for (let i = 0; i < xz.length; i += 6) {
      const [ax, az, bx, bz, cx, cz] = xz.slice(i, i + 6);
      const cross = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
      area += Math.abs(cross) / 2;
      if (cross > 0) up = false; // x right, z down: counter-clockwise from above has a negative cross here
    }
    expect(up).toBe(true);
    let inside = 0;
    for (let x = -25; x < 30; x += 0.5) for (let z = -25; z < 25; z += 0.5) if (lakeDepth(two, x, z) > 0) inside += 0.25;
    expect(area).toBeGreaterThan(inside * 0.95);
    expect(area).toBeLessThan(inside * 1.05); // the overlap is counted once
  });
});

describe("corpses", () => {
  it("dead monsters squash flat, darken, sink and are gone after 5 seconds", async () => {
    const THREE = await import("three");
    const { corpseLook, Corpses } = await import("../render/corpses");
    const c = { kind: "grunt", x: 1, y: 0, z: 2, heading: 0, scale: 1, color: new THREE.Color("#ff0000"), born: 10 };
    expect(corpseLook(c, 0)!.flat).toBe(0);
    expect(corpseLook(c, 1)!.flat).toBe(1);
    expect(corpseLook(c, 1)!.y).toBe(0);
    expect(corpseLook(c, 4.5)!.y).toBeLessThan(-1);
    expect(corpseLook(c, 4.5)!.color.r).toBeLessThan(0.4);
    expect(corpseLook(c, 5)).toBeNull();
    const all = new Corpses();
    all.add(c);
    expect(all.draws(12).get("grunt")?.length).toBe(1);
    expect(all.draws(15.1).size).toBe(0);
    expect(all.size).toBe(0);
  });
});

describe("water", () => {
  it("a river flowing into a lake is one surface: depth changes smoothly across the mouth", async () => {
    const { waterDepth, waterMesh } = await import("./lakes");
    const map = { ...MAP, river: { halfWidth: 8, points: [[-100, 0], [0, 0]] }, lakes: [[25, 0, 30]] } as GameMap;
    // Walk along the river's centre into the lake: no jumps.
    let prev = waterDepth(map, -60, 0);
    for (let x = -60; x <= 20; x += 0.5) {
      const d = waterDepth(map, x, 0);
      expect(Math.abs(d - prev)).toBeLessThan(0.6);
      prev = d;
    }
    expect(waterDepth(map, -60, 0)).toBeCloseTo(8, 5); // mid-river: its half width
    expect(waterDepth(map, -60, 20)).toBeLessThan(0); // bank
    // One mesh, no doubled area where river and lake overlap.
    const { xz } = waterMesh(map, 0);
    let area = 0;
    for (let i = 0; i < xz.length; i += 6) {
      const [ax, az, bx, bz, cx, cz] = xz.slice(i, i + 6);
      area += Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) / 2;
    }
    let inside = 0;
    for (let x = -110; x < 60; x += 0.5) for (let z = -40; z < 40; z += 0.5) if (waterDepth(map, x, z) > 0) inside += 0.25;
    expect(area).toBeGreaterThan(inside * 0.95);
    expect(area).toBeLessThan(inside * 1.05);
  });
});

describe("reeds", () => {
  it("grow on the shallow rim of the water, never out in the deep part", async () => {
    const { reedSpot, waterDepth } = await import("./lakes");
    const map = { ...MAP, river: { halfWidth: 8, points: [[-100, 0], [0, 0]] }, lakes: [[25, 0, 30]] } as GameMap;
    expect(reedSpot(map, -60, 0)).toBe(false); // mid-river
    expect(reedSpot(map, 25, 0)).toBe(false); // middle of the lake
    expect(reedSpot(map, -60, 7.5)).toBe(true); // river edge
    expect(reedSpot(map, -60, 40)).toBe(false); // far up the bank
    for (let x = -100; x < 60; x += 1) for (let z = -40; z < 40; z += 1) if (reedSpot(map, x, z)) expect(waterDepth(map, x, z)).toBeLessThanOrEqual(1);
  });
});

describe("upgrades", () => {
  it("show the same damage and range as the server: a few upgraded towers beat many basic ones", async () => {
    const { levelPower, levelRange } = await import("./rules");
    const cfg = { ...CFG, upgrade: { costGrowth: 1.5, valuePerLevel: 0.15, rangePerLevel: 0.06 } } as unknown as GameConfig;
    expect(levelPower(cfg, 1)).toBe(1);
    expect(levelPower(cfg, 2)).toBeCloseTo(2.3);
    expect(levelPower(cfg, 3)).toBeCloseTo(4.55);
    expect(levelRange(cfg, 3)).toBeCloseTo(1.12);
  });
});

describe("game-over summary", () => {
  it("turns what happened into tips for next time", async () => {
    const { summaryTips, costlyWaves } = await import("./summary");
    const cfg = {
      ...CFG,
      towers: { machine_gun: { label: "Machine gun" }, cannon: { label: "Cannon" } },
      monsters: { grunt: { label: "Grunt" }, runner: { label: "Runner" }, brute: { label: "Brute" } },
    } as unknown as GameConfig;
    const t = (o: object) => ({ built: 1, bestLevel: 1, gold: 100, damage: 0, armorBlocked: 0, dodged: 0, beamLost: 0, per100Gold: 0, ...o });
    const s = {
      level: 10, time: 300, damage: 5000, goldEarned: 4000,
      monsters: { grunt: { killed: 90, through: 0, lives: 0 }, runner: { killed: 0, through: 3, lives: 3 }, brute: { killed: 0, through: 1, lives: 5 } },
      towers: { machine_gun: t({ built: 8, gold: 800, damage: 4000, armorBlocked: 900, dodged: 60, per100Gold: 500 }), cannon: t({ gold: 300, damage: 1000, per100Gold: 333 }) },
      waves: { "5": { runner: 3 }, "10": { brute: 5 } },
    };
    const tips = summaryTips(s, cfg, 0, 10);
    expect(tips[0]).toMatch(/Runners got through.*Ice or Slime/);
    expect(tips[1]).toMatch(/Brutes cost you 5 lives/);
    expect(tips.some((x) => /Upgrades are better value/.test(x))).toBe(true);
    expect(tips.some((x) => /dodged 60 Machine gun shots/.test(x))).toBe(true);
    expect(tips.some((x) => /Best value: Machine gun.*Least: Cannon/.test(x))).toBe(true);
    expect(summaryTips(s, cfg).length).toBe(4);
    expect(costlyWaves(s, cfg)).toEqual([[10, 5, "Brute 5"], [5, 3, "Runner 3"]]);
  });

  it("doesn't tell a player with a level 3 Ice to upgrade the Ice (owner): it points at damage on slowed Runners", async () => {
    const { summaryTips } = await import("./summary");
    const cfg = { ...CFG, towers: {}, monsters: {} } as unknown as GameConfig;
    const t = (o: object) => ({ built: 1, bestLevel: 1, gold: 100, damage: 0, armorBlocked: 0, dodged: 0, beamLost: 0, per100Gold: 0, ...o });
    const s = {
      level: 5, time: 200, damage: 3000, goldEarned: 2000,
      monsters: { runner: { killed: 1, through: 2, lives: 2 } },
      towers: { ice: t({ bestLevel: 3, gold: 1300 }), machine_gun: t({ gold: 300, damage: 3000 }) },
      waves: { "5": { runner: 2 } },
    };
    const tip = summaryTips(s, cfg, 0, 10)[0];
    expect(tip).toMatch(/Runners still got through/);
    expect(tip).toMatch(/damage while they're slow/);
    expect(tip).not.toMatch(/Upgrade your slow|higher-level Ice/);
  });
});

describe("oil splats", () => {
  it("are messy, not circles, and never bigger than the slick's real radius", async () => {
    const { splatShapes } = await import("../render/splat");
    for (let seed = 1; seed <= 8; seed++) {
      const shapes = splatShapes(seed);
      expect(shapes.length).toBeGreaterThan(5); // blob + drips + droplets
      const pts = shapes.flat();
      expect(Math.max(...pts.map(([x, z]) => Math.hypot(x, z)))).toBeLessThanOrEqual(1);
      const main = shapes[0].map(([x, z]) => Math.hypot(x, z));
      expect(Math.max(...main) - Math.min(...main)).toBeGreaterThan(0.15); // ragged edge
    }
  });
});

describe("info panels", () => {
  it("say what a monster is doing and what's on it, and how a tower is boosted", async () => {
    const { monsterEffects, boostText } = await import("./rules");
    const { STATUS } = await import("./protocol");
    const cfg = {
      ...CFG,
      monsters: { runner: { label: "Runner", evasion: 0.8 }, brute: { label: "Brute", armorShare: 0.01 } },
      towers: { oil: { igniteMultiplier: 8 }, marker: { bonus: 0.25 } },
    } as unknown as GameConfig;
    const runner = [1, 0, 0, 50, 100, STATUS.CHILLED | STATUS.OILED | STATUS.BURNING, 20, "runner", 0.5, 0.42, 30] as MonsterRow;
    const lines = Object.fromEntries(monsterEffects(runner, cfg));
    expect(lines.Doing).toBe("Walking at 50% of its normal speed, 42% of the way to the castle.");
    expect(lines.Chilled).toBeTruthy();
    expect(lines.Oily).toMatch(/8× hotter/);
    expect(lines.Burning).toBeTruthy();
    expect(lines["Damage over time"]).toBe("30 per second");
    expect(lines.Dodging).toMatch(/40% of bullets/);
    const brute = [2, 0, 0, 5000, 10000, STATUS.FROZEN, 100, "brute", 0, 0.1, 0] as MonsterRow;
    const b = Object.fromEntries(monsterEffects(brute, cfg));
    expect(b.Doing).toMatch(/^Stuck in ice/);
    expect(b.Armor).toMatch(/loses 100 damage/);
    expect(boostText([1, "laser", 0, 0, 1, 0, 0, 100, 50, [0.25, 0.1]] as TowerRow)).toBe("+25% damage · +10% range");
    expect(boostText([1, "laser", 0, 0, 1, 0, 0, 100, 50, null] as TowerRow)).toBeNull();
  });
});

describe("tower levels", () => {
  it("every level up to 9 adds something you can see, and towers grow", async () => {
    const { tierParts, tierScale } = await import("../render/tiers");
    for (let l = 2; l <= 9; l++) expect(tierParts(l).length).toBeGreaterThan(tierParts(l - 1).length);
    expect(tierParts(5)).toContain("crown");
    expect(tierScale(1)).toBe(1);
    expect(tierScale(5)).toBeGreaterThan(tierScale(4));
    expect(tierScale(30)).toBeLessThanOrEqual(1.6);
  });
});

describe("doubling", () => {
  it("towers double at level 5 and again at 10", async () => {
    const { twinCount } = await import("../render/tiers");
    const { levelTwins } = await import("./rules");
    expect([1, 4, 5, 9, 10, 15].map((l) => twinCount(l))).toEqual([1, 1, 2, 2, 4, 4]);
    expect([1, 4, 5, 9, 10, 15].map((l) => levelTwins(CFG, l))).toEqual([1, 1, 2, 2, 4, 4]);
  });
});

describe("plague", () => {
  it("fires a green goo ball (owner), not a glowing purple orb, and leaves a goo trail", async () => {
    const { projectileLook } = await import("../render/effects");
    const THREE = await import("three");
    const look = projectileLook("plague");
    const c = new THREE.Color(look.color);
    expect(c.g).toBeGreaterThan(c.r * 1.5);
    expect(c.g).toBeGreaterThan(c.b * 1.5);
    expect(look.glow).toBe(false);
    expect(look.trail).toBeTruthy();
  });
  it("bursts into a green cloud on impact", async () => {
    const src = (await import("../render/world.ts?raw")).default as string;
    const hit = src.slice(src.indexOf('case "hit"'), src.indexOf('case "freeze"'));
    expect(hit).toMatch(/ev\[1\] === "plague"/);
    expect(hit).toMatch(/fx\.smoke\.emit\([^)]*#5cbf2e/);
  });
});

describe("ice balls", () => {
  it("are bigger than other shots and grow with the tower's level", async () => {
    const { projectileSize } = await import("../render/effects");
    expect(projectileSize("ice", 1)).toBeLessThan(2); // in proportion to a small tower (owner)
    for (let l = 2; l <= 12; l++) {
      expect(projectileSize("ice", l)).toBeGreaterThan(projectileSize("ice", l - 1));
      expect(projectileSize("shell", l)).toBeGreaterThanOrEqual(projectileSize("shell", l - 1));
    }
    expect(projectileSize("ice", 10)).toBeGreaterThan(projectileSize("ice", 1) * 2);
    expect(projectileSize("shell", 30)).toBeLessThanOrEqual(projectileSize("shell", 1) * 1.8);
  });
});

describe("rockets", () => {
  it("are much bigger than shells", async () => {
    const THREE = await import("three");
    const { buildRocket, projectileSize } = await import("../render/effects");
    const len = new THREE.Box3().setFromObject(buildRocket()).getSize(new THREE.Vector3()).x * projectileSize("rocket", 1);
    expect(len).toBeGreaterThan(9);
  });
});

describe("fortified towers", () => {
  it("fire, poison and bullet towers get fortified, never glowing; lasers and ice glow", async () => {
    const { buildTier, fortParts, tierStyle } = await import("../render/tiers");
    expect(tierStyle("machine_gun")).toBe("fortified");
    expect(tierStyle("flamethrower")).toBe("fortified");
    expect(tierStyle("plague")).toBe("fortified");
    expect(tierStyle("laser")).toBe("arcane");
    expect(tierStyle("ice")).toBe("arcane");
    for (let l = 2; l <= 9; l++) expect(fortParts(l).length).toBeGreaterThan(fortParts(l - 1).length);
    for (const lvl of [5, 9, 12]) {
      buildTier(lvl, "#ff8800", 2, "fortified").group.traverse((o) => {
        type Mat = { emissive?: { getHex(): number }; emissiveIntensity?: number; toneMapped?: boolean };
        const mat = (o as unknown as { material?: Mat }).material;
        if (mat?.emissive) expect(mat.emissive.getHex() === 0 || (mat.emissiveIntensity ?? 0) < 0.5).toBe(true);
        if (mat) expect(mat.toneMapped).not.toBe(false);
      });
    }
  });
});

describe("summary screen", () => {
  it("scrolling over a card or panel doesn't zoom the map", async () => {
    const { overUi } = await import("./rules");
    const inCard = { closest: (sel: string) => (sel.includes(".card") ? {} : null) };
    const onMap = { closest: () => null };
    expect(overUi(inCard as unknown as EventTarget)).toBe(true);
    expect(overUi(onMap as unknown as EventTarget)).toBe(false);
    expect(overUi(null)).toBe(false);
  });
});

describe("monster legs", () => {
  it("swing back and forth in turn and lift the foot going forward", async () => {
    const { legPose, legGeometry } = await import("../render/models");
    const a = legPose(Math.PI / 2, 0, 0.6);
    const b = legPose(Math.PI / 2, Math.PI, 0.6);
    expect(a.angle).toBeCloseTo(0.6);
    expect(b.angle).toBeCloseTo(-0.6); // the other leg is back
    expect(legPose(0, 0, 0.6).lift).toBeGreaterThan(0); // swinging forward: foot up
    expect(legPose(Math.PI, 0, 0.6).lift).toBe(0); // pushing back: foot on the ground
    const g = legGeometry(1, 0.3);
    g.computeBoundingBox();
    expect(g.boundingBox!.max.y).toBeCloseTo(0, 1); // hangs from the hip...
    expect(g.boundingBox!.min.y).toBeLessThan(-0.9); // ...down to the ground
  });
});

describe("laser beam", () => {
  it("gets wider every level", async () => {
    const { beamWidth } = await import("../render/effects");
    for (let l = 2; l <= 12; l++) expect(beamWidth(l)).toBeGreaterThan(beamWidth(l - 1));
    expect(beamWidth(30)).toBeLessThanOrEqual(beamWidth(1) * 4);
  });
});

describe("game-over advice", () => {
  const cfg = { towers: {}, monsters: {} } as unknown as import("./protocol").GameConfig;
  const base = { level: 5, time: 200, damage: 1, goldEarned: 1, monsters: {}, towers: {}, waves: {} };
  it("shows the server's coach when it has advice", async () => {
    const { nextTime } = await import("./summary");
    const out = nextTime({ ...base, coach: ["a", "b", "c", "d"] }, cfg);
    expect(out).toEqual({ tips: ["a", "b", "c"], coached: true });
  });
  it("falls back to the built-in tips without it", async () => {
    const { nextTime } = await import("./summary");
    expect(nextTime({ ...base, coach: [] }, cfg).coached).toBe(false);
  });
});

describe("debug start and fast forward (owner)", () => {
  it("the HUD offers 1x, 2x and 4x; the debug start is a launcher option, not an in-game menu", async () => {
    const src = (await import("../App.tsx?raw")).default as string;
    const bars = (await import("../ui/bars.tsx?raw")).default as string; // the top bar (owner 2026-12-13)
    expect(bars).toMatch(/export const SPEEDS = \[1, 2, 4\]/);
    expect(src).toMatch(/send\(\{ type: "speed", speed \}\)/);
    expect(src).not.toMatch(/DebugMenu|debug_start/);
  });
});

describe("camera (owner: everything fits on the screen)", () => {
  it("has no zoom and no panning", async () => {
    const app = (await import("../App.tsx?raw")).default as string;
    const world = (await import("../render/world.ts?raw")).default as string;
    expect(app).not.toMatch(/onWheel|zoomBy|panDirection/);
    expect(world).not.toMatch(/zoomBy|this\.pan\b|this\.zoom\b/);
  });
});

describe("tower panel (owner: text overflowed its cell twice)", () => {
  it("shows the weapon count as a number and keeps long values inside their cell", async () => {
    const app = (await import("../App.tsx?raw")).default as string;
    expect(app).toMatch(/out\.unshift\(\["Weapons", String\(twins\)\]\)/);
    expect(app).not.toMatch(/nearest the castle/);
    // @ts-expect-error: no @types/node here; vitest runs in node (CSS ?raw imports come back empty under vitest)
    const { readFileSync } = await import("node:fs");
    const css = readFileSync(new URL("../index.css", import.meta.url), "utf8");
    expect(css).toMatch(/\.panel-stats b \{[^}]*overflow-wrap: anywhere/);
    expect(css).toMatch(/\.panel-stats span \{[^}]*flex-shrink: 0/);
  });
});


describe("burning monsters (owner: subtle flames, not sparks)", () => {
  it("draws small, slightly see-through flame tongues on each burning monster", async () => {
    const src = (await import("../render/world.ts?raw")).default as string;
    expect(src).toMatch(/new PuddleFires\(1400, 0\.75\)/);
    expect(src).toMatch(/burningBodies\.push\(\{[^}]*tongues: 3/);
    expect(src).not.toMatch(/STATUS\.BURNING && Math\.random\(\) < dt \* 14/);
  });
});

describe("target priority (owner: set per tower by selecting it)", () => {
  it("offers default plus first/last/closest/furthest/strongest/weakest and sends a priority command", async () => {
    const src = (await import("../App.tsx?raw")).default as string;
    for (const v of ["default", "first", "last", "closest", "furthest", "strongest", "weakest"]) expect(src).toContain(`["${v}", "`);
    expect(src).toMatch(/hasPriority = \(type: string\) => type !== "beacon" && type !== "marker"/);
    expect(src).toMatch(/send\(\{ type: "priority", id, priority \}\)/);
    expect(src).toMatch(/value=\{row\[11\] \?\? "default"\}/);
  });
});

describe("caching (owner: after a deploy the game looked exactly the same)", () => {
  it("never lets browsers reuse a stale index.html; hashed bundles are cached forever", async () => {
    // @ts-expect-error: no @types/node here; vitest runs in node
    const { readFileSync } = await import("node:fs");
    const conf = readFileSync(new URL("../../nginx.conf", import.meta.url), "utf8");
    expect(conf).toMatch(/location = \/index\.html \{\s*add_header Cache-Control "no-cache" always;/);
    expect(conf).toMatch(/location \/ \{\s*add_header Cache-Control "no-cache" always;/);
    // Year-long cache on 200s only (no `always`), so a chunk missing during a rollout isn't cached as 404 for a year.
    const assets = /location \/assets\/ \{([^}]*)\}/.exec(conf)?.[1] ?? "";
    expect(assets).toMatch(/add_header Cache-Control "public, max-age=31536000, immutable";/);
    expect(assets).toMatch(/error_page 404 = @missing_asset;/);
    const missing = /location @missing_asset \{([^}]*)\}/.exec(conf)?.[1] ?? "";
    expect(missing).toMatch(/add_header Cache-Control "no-store" always;/);
    expect(missing).toMatch(/return 404;/);
    // No long-lived cache header may apply to error responses anywhere.
    expect(conf).not.toMatch(/Cache-Control "[^"]*max-age=[1-9][^"]*" always;/);
  });
});
