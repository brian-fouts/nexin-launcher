// Of Fire and Fang, first 10 minutes brief (docs/arcade/of-fire-and-fang.md): tile reasons (Done means 2), the day-1
// goal chain (3), the night-1 lines (5, 6) and the dusk warning (9).
import { describe, expect, it } from "vitest";
import { KIND, STATE, vampireTiles } from "./fangLogic";
import { DAY_S, NIGHT_S } from "./fangSun";
import { DUSK_WARN_S, SeenWatch, VampireGoals, compass, duskLine, litRadius, shotLine, tileReasons, toNightfall, torchLine, type GoalWorld, type VampireTile } from "./fangTeach";

const v = { uid: 9, kind: KIND.vampire, x: 100, y: 100, a: 0, state: 0, hp: 100 };
const spots = [{ x: 130, y: 100 }];
const dens = [{ x: 100, y: 145 }];
const off: Record<VampireTile, boolean> = { strike: false, feed: false, hide: false, nest: false, ritual: false, beasts: false };

describe("item 1: no grey tile without a reason", () => {
  it("every vampire tile that can't act says why, by day and by night", () => {
    for (const night of [false, true]) {
      const why = tileReasons({ u: 9, shade: night ? null : true, light: 0.3, hp: 60, max: 105 }, off, [v], night, spots, dens);
      for (const k of Object.keys(off) as VampireTile[]) expect(typeof why[k] === "string" && why[k]!.length > 4, `${k} night=${night}`).toBe(true);
      expect(why.strike).toBe("Nothing in reach");
      expect(why.nest).toBe("Stand at a nest spot (30 m E)");
      expect(why.ritual).toBe("At night, within 4 m of a wild beast (a den is 10 s north)"); // 45 m / 4.5 m/s
      expect(why.beasts).toBe(night ? "At night your creatures follow you" : "Needs a creature you enchanted (Enchant at night)");
      expect(why.hide).toBe(night ? "Needs a body at your feet" : "At night: needs a body at your feet");
      expect(why.feed).toBe(night ? "Needs a fresh body at your feet" : "At night, or an animal in shade by day");
    }
  });
  it("the day feed's reason names what is wrong: sun, light, full", () => {
    const r = (me: object) => tileReasons({ u: 9, ...me }, off, [v], false, spots, dens).feed;
    expect(r({ shade: false, light: 1, hp: 50, max: 105 })).toBe("By day you feed only in shade: get out of the sun");
    expect(r({ shade: true, light: 0.6, hp: 50, max: 105 })).toBe("In the light: by day you feed only in shade");
    expect(r({ shade: true, light: 0.3, hp: 100, max: 105 })).toBe("Not hungry");
  });
  it("a tile that can act has no reason", () => {
    const on = { ...off, strike: true, feed: true };
    const why = tileReasons({ u: 9 }, on, [v], true, spots, dens);
    expect(why.strike).toBeNull();
    expect(why.feed).toBeNull();
    expect(why.hide).not.toBeNull();
  });
  it("day feed lights the Feed tile for an animal carcass in shade, not a human one, not in the sun, not when full", () => {
    const deer = { uid: 3, kind: KIND.hind, x: 101.5, y: 100, a: 0, state: STATE.dead, hp: 0 };
    const man = { ...deer, kind: KIND.villager };
    const me = { u: 9, shade: true, light: 0.3, hp: 60, max: 105 };
    expect(vampireTiles(me, [v, deer], false, []).feed).toBe(true);
    expect(vampireTiles(me, [v, man], false, []).feed).toBe(false);
    expect(vampireTiles({ ...me, shade: false, light: 1 }, [v, deer], false, []).feed).toBe(false);
    expect(vampireTiles({ ...me, hp: 96 }, [v, deer], false, []).feed).toBe(false); // above max - 10
    expect(vampireTiles({ ...me, hp: 95 }, [v, deer], false, []).feed).toBe(true);
  });
  it("compass words, map north = +y", () => {
    expect(compass(0, 0, 0, 10)).toBe("north");
    expect(compass(0, 0, 10, 0)).toBe("east");
    expect(compass(0, 0, -7, -7)).toBe("south-west");
  });
});

describe("item 1: the vampire's day-1 goal chain (Done means 3)", () => {
  const village = { x: 91, y: 72.5 };
  const towers = [{ x: 73, y: 91 }, { x: 109, y: 91 }]; // the starter village's: known to every side from the start
  const dens = [{ x: 116, y: 126 }];
  const me = { u: 9, shade: true as boolean | null, hp: 90, max: 105 };
  const vamp = (x: number, y: number) => ({ uid: 9, kind: KIND.vampire, x, y, a: 0, state: 0, hp: 90 });
  const world = (o: Partial<GoalWorld>): GoalWorld => ({ day: 1, phase: "day", nightIn: 200, me, units: [vamp(40, 40)], towers, dens, village, litR: 19, ...o });
  it("V1-V5 fire in order on a scripted day 1 (tower seen, lone prey seen, den seen); each from own knowledge", () => {
    const g = new VampireGoals();
    expect(new VampireGoals().update(0, world({ nightIn: toNightfall(0, "fast")! }))).toContain("Night in 3:00."); // dawn, fast
    expect(g.update(0, world({}))).toBe("You are the vampire. Sunlight burns: keep to the shade (status: In shade). Night in 3:20.");
    expect(g.update(5, world({}))).toContain("You are the vampire"); // V1 holds 8 s
    expect(g.update(9, world({ me: { ...me, shade: false } }))).toContain("You are the vampire"); // in the sun: not met
    expect(g.update(9, world({}))).toBe("Scout the village from the shade: see its towers (0 seen)");
    // known from the start, but not seen: the vampire never came within day sight of one
    expect(g.update(10, world({ units: [vamp(40, 40)] }))).toContain("(0 seen)");
    expect(g.update(11, world({ units: [vamp(73, 75)] }))).toBe("Find prey: a villager working alone outside the village (the quarry, the far woods)"); // came within 20 m of one
    const worker = { uid: 50, kind: KIND.villager, x: 130, y: 76, a: 0, state: 21, hp: 100 }; // the quarry, working stone
    const crowd = { ...worker, uid: 51, x: 133, y: 76 };
    expect(g.update(12, world({ units: [vamp(125, 80), worker, crowd] }))).toContain("Find prey"); // not alone
    expect(g.update(13, world({ units: [vamp(125, 80), { ...worker, state: 0 }] }))).toContain("Find prey"); // not working
    const names = new Map([[50, { n: "Ada", at: "east of the village" }]]);
    expect(g.update(14, world({ units: [vamp(125, 80), worker], names }))).toBe("Remember Ada east of the village: at night strike when they are alone, drag them into the trees (H) and feed (F)");
    expect(g.update(15, world({ units: [vamp(125, 100)] }))).toBe("Find a den: at night, Enchant (E) a beast there"); // prey out of sight: V4 skipped
    expect(g.update(16, world({ units: [vamp(110, 115)] }))).toBe(null); // the den within 20 m: done
    expect(g.stage).toBe(5);
  });
  it("leak test: a tower counts only once its own vampire came within day sight of it, and only while its side remembers it", () => {
    const g = new VampireGoals();
    expect(g.towersSeen(world({}))).toBe(0); // known (starter village), never near
    expect(g.towersSeen(world({ units: [vamp(109, 75)] }))).toBe(1);
    expect(g.towersSeen(world({ units: [vamp(40, 40)] }))).toBe(1); // kept after walking away
    expect(g.towersSeen(world({ towers: [{ x: 73, y: 91 }], units: [vamp(40, 40)] }))).toBe(0); // gone from its memory
    expect(g.towersSeen(world({ towers: [], units: [vamp(73, 91)] }))).toBe(0); // a bare site is no tower
  });
  it("V4 is skipped over the N12 threat cap (a soldier by the prey)", () => {
    const g = new VampireGoals();
    g.stage = 2;
    const worker = { uid: 50, kind: KIND.villager, x: 130, y: 76, a: 0, state: 21, hp: 100 };
    expect(g.update(0, world({ units: [vamp(125, 80), worker] }))).toBe("Remember this villager: at night strike when they are alone, drag them into the trees (H) and feed (F)"); // name not told yet
    const soldier = { uid: 52, kind: KIND.soldier, x: 130, y: 84, a: 0, state: 0, hp: 100 }; // 8 m: in the threat ring
    expect(g.update(1, world({ me: { ...me, hp: 40 }, units: [vamp(125, 80), worker, soldier] }))).toContain("Find a den");
  });
  it("no tips past day 1 or at night", () => {
    expect(new VampireGoals().update(0, world({ day: 2 }))).toBe(null);
    expect(new VampireGoals().update(0, world({ phase: "night" }))).toBe(null);
  });
  it("the lit radius from the view's lights", () => {
    expect(litRadius([[99, 81, 10, 1], [83, 65, 10, 1], [91, 72.5, 4, 0]], { x: 91, y: 72.5 })).toBeCloseTo(Math.hypot(8, 8.5) + 10, 5);
    expect(litRadius([], { x: 0, y: 0 })).toBe(25.2);
  });
});

describe("item 2: night-1 lines", () => {
  it("torchlight, arrows, hidden again once per exposure", () => {
    expect(torchLine(2)).toBe("Torchlight ahead: 2 towers you saw cover it. In the light, archers see you.");
    expect(torchLine(1)).toBe("Torchlight ahead: 1 tower you saw covers it. In the light, archers see you.");
    expect(shotLine(8, "north")).toBe("Arrow from the north tower: -8. Back into the dark");
    expect(shotLine(8, "")).toBe("Arrow from an archer: -8. Back into the dark");
    const w = new SeenWatch();
    expect(w.step(null, true)).toBe(null);
    expect(w.step("light", false)).toBe(null);
    expect(w.step(null, false)).toBe(null); // lit, unseen: not hidden yet
    expect(w.step(null, true)).toBe("Hidden again");
    expect(w.step(null, true)).toBe(null); // once
  });
});

describe("item 4: the dusk warning (Done means 9)", () => {
  it("from nightfall - 60 s x f to nightfall, every night, both sides", () => {
    for (const speed of ["slow", "normal", "fast"]) {
      const f = { slow: 1.5, normal: 1, fast: 0.6 }[speed]!;
      for (const night of [0, 1, 2]) {
        const fall = (DAY_S + night * (DAY_S + NIGHT_S)) * f; // nightfall of day night + 1
        expect(toNightfall(fall - 30 * f, speed)).toBeCloseTo(30 * f, 5);
        expect(toNightfall(fall - DAY_S * f + 1, speed)).toBeCloseTo(DAY_S * f - 1, 5); // dawn counts down too
        expect(toNightfall(fall + 1, speed)).toBe(null);
        expect(duskLine(fall - 61 * f, speed, 0, null)).toBe(null);
        expect(duskLine(fall - 59.5 * f, speed, 0, null)).toMatch(/^Night in \d+ s: your workers head for the light/);
        expect(duskLine(fall - 1, speed, 1, { hp: 90, max: 105 })).toBe("Night in 1 s. Blood 90/105. Pick tonight's target");
        expect(duskLine(fall + 1, speed, 1, { hp: 90, max: 105 })).toBe(null);
      }
    }
    expect(DUSK_WARN_S).toBe(60);
    expect(duskLine(DAY_S - 45, "normal", 1, { hp: 90, max: 105, shade: false })).toBe("Night in 45 s. Blood 90/105. Pick tonight's target. Get to shade");
    expect(duskLine(DAY_S - 60, "normal", 0, null)).toBe("Night in 60 s: your workers head for the light at 45 s. Bring your hero and anyone you sent out.");
  });
});
