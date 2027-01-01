import { describe, expect, it } from "vitest";
import mapFile from "./tanksMap.json";
import { FIRE, FWD, LEFT, ROCKET, TankMap } from "./tanksDrive";
import { miniature } from "./tanksHud";
import { atEdge, columns, firstTouch, Gun, heading, Held, killLine, rowsOf, TEAM_HEX, trackFrame, shortColumns } from "./tanksLogic";
import { TANKS_CLIPS, TANKS_SOUNDS } from "./tanksSounds";
import { FILES } from "../audio";
import { infoFor } from "../info";

const rows = rowsOf([[1, "Ann", 0, 2, 1, 1, 2], [2, "Bo", 1, 0, 2, 1, 0], [3, "Cy", 0, 4, 0, 0, 4]]);

describe("Nexin Tanks: keys", () => {
  it("counts a tap that is over before the next step, once", () => {
    const h = new Held(); h.press("Space"); h.release("Space");
    expect(h.take()).toBe(FIRE | ROCKET); expect(h.take()).toBe(0);
  });
  it("adds the keys up, arrows too, and forgets them all when the window loses the keyboard", () => {
    const h = new Held(); h.press("KeyW"); h.press("ArrowLeft"); h.click();
    expect(h.take()).toBe(FWD | LEFT | FIRE | ROCKET); expect(h.take()).toBe(FWD | LEFT | FIRE | ROCKET);
    h.clear(); expect(h.take()).toBe(0); expect(h.press("KeyZ")).toBe(false);
  });
});

describe("Nexin Tanks: your gun", () => {
  it("has one fire key: rockets while you carry any, then the laser", () => {
    const h = new Held(), g = new Gun(0.5, 0.6), shots: number[] = []; g.lasers = 1; g.rockets = 2; h.press("Space");
    for (let i = 0; i < 52; i++) { const s = g.step(h.take()); if (s) shots.push(s); }
    expect(shots).toEqual([4, 4, 2, 2]); expect(new Held().press("KeyQ")).toBe(false);
  });
  it("fires at once and then twice a second while you hold it", () => {
    const g = new Gun(0.5), at: number[] = []; g.lasers = 9;
    for (let i = 0; i < 46; i++) if (g.step(FIRE)) at.push(i);
    expect(at).toEqual([0, 15, 30, 45]);
  });
  it("takes the server's word and adds the steps it hasn't used", () => {
    const g = new Gun(0.5); g.view(0.2, [0, 0, 0]); expect(g.left).toBeCloseTo(0.1);
    g.view(0, [FIRE], 1); expect(g.left).toBeCloseTo(0.5);
  });
});

describe("Nexin Tanks: lasers and the short score list", () => {
  it("has no gun until you carry lasers", () => {
    const g = new Gun(); expect(g.step(16 | 64)).toBe(0); expect(g.left).toBe(0);
    g.lasers = 1; expect(g.step(16)).toBe(2); g.left = 0; expect(g.step(16)).toBe(2); // one laser keeps firing
  });
  it("fires a rocket before anything else, and waits longer after it", () => {
    const g = new Gun(); g.view(0, [], 1, 1); expect(g.step(16 | 64)).toBe(4); expect(g.left).toBeCloseTo(0.6); g.left = 0; expect(g.step(16 | 64)).toBe(2);
  });
  it("points to a city from the screen's edge, on the straight line there", () => {
    expect(atEdge({ x: 100, y: 100 }, 40, 20, 460, 100, 1)).toEqual({ x: 119, y: 100, a: 0 });
    const p = atEdge({ x: 100, y: 100 }, 40, 20, 200, 300, 1); expect(p.y).toBeCloseTo(109); expect(p.x).toBeCloseTo(104.5);
  });
  it("counts the rockets of steps the server hasn't used yet", () => { const g = new Gun(); g.view(0, [64], 1, 3); expect([g.lasers, g.rockets]).toEqual([1, 2]); });
  it("shows your own city and one line per rival when there is little room", () => {
    const rows = rowsOf([[1, "Ann", 0, 2, 0, 1], [2, "Bo", 1, 0, 2, 1]]), c = shortColumns(rows, 4, 1, 0);
    expect(c.map((q) => q.name)).toEqual(["Red", "Rivals"]); expect(c[1].rows.map((r) => r.name)).toEqual(["Blue (1)", "Green (0)", "Yellow (0)"]);
    expect(shortColumns(rows, 4, 1, -1)).toHaveLength(4);
  });
  it("names the city whose turrets destroyed you", () => {
    const [ann] = rowsOf([[1, "Ann", 0, 0, 0, 1]]); expect(killLine(ann, undefined, 1, 1)?.text).toBe("Blue's defences destroyed you");
  });
});

describe("Nexin Tanks: what the page works out", () => {
  it("finds where a shot first touches a tank", () => {
    expect(firstTouch(0, 0, 1, 0, 5, 0, 1)).toBeCloseTo(4); expect(firstTouch(0, 0, 1, 0, -5, 0, 1)).toBeNull(); expect(firstTouch(0, 0, 1, 0, 5, 1.1, 1)).toBeNull();
  });
  it("picks the nearest heading and turns the rest", () => {
    for (let k = -40; k < 40; k++) { const a = k * 0.17, [i, r] = heading(a, 32); expect(i).toBeGreaterThanOrEqual(0); expect(i).toBeLessThan(32); expect(Math.abs(r)).toBeLessThanOrEqual(Math.PI / 32 + 1e-9); expect(Math.cos(i * Math.PI / 16 + r)).toBeCloseTo(Math.cos(a)); }
  });
  it("runs a track with the ground, backwards too, and blurs it at speed", () => {
    expect([0, 0.07, 0.13, 0.2, 0.26].map((d) => trackFrame(d, 1))).toEqual([0, 1, 2, 3, 0]); expect(trackFrame(-0.01, -1)).toBe(3); expect(trackFrame(0, 5)).toBe(4);
  });
  it("lists players by city, best first, the ones who dropped out dim", () => {
    const c = columns(rows, 4, 1);
    expect(c.map((t) => [t.name, t.score, t.rows.map((r) => r.name)])).toEqual([["Red", 6, ["Cy", "Ann"]], ["Blue", 0, ["Bo"]], ["Green", 0, []], ["Yellow", 0, []]]);
    expect(c[0].rows[0].dead).toBe(true); expect(c[0].rows[1].me).toBe(true);
  });
  it("tells who destroyed whom, and owns up to your own teammate", () => {
    expect(killLine(rows[1], rows[0], 1)).toEqual({ text: "You destroyed Bo", kind: "good" });
    expect(killLine(rows[2], rows[0], 1)).toEqual({ text: "You destroyed Cy, your own teammate", kind: "warn" });
    expect(killLine(rows[0], rows[1], 1)).toEqual({ text: "Bo destroyed you", kind: "warn" });
    expect(killLine(rows[1], undefined, 1)!.text).toBe("Bo's tank was destroyed"); expect(killLine(undefined, rows[0], 1)).toBeNull();
  });
  it("draws the whole map small, lava and rock in it", () => {
    const px = miniature(new TankMap(mapFile), 146); expect(px.length).toBe(146 * 146 * 4);
    const reds = new Set<number>(); for (let i = 0; i < px.length; i += 4) reds.add(px[i] >> 4); expect(reds.size).toBeGreaterThan(4);
  });
  it("has a colour per team, and only its own recorded sounds, loaded for this game alone", () => {
    expect(new Set(TEAM_HEX).size).toBe(8); for (const c of TANKS_CLIPS) expect(FILES).not.toContain(c);
    expect(Math.max(...Object.values(TANKS_SOUNDS).map((s) => s.vol))).toBe(TANKS_SOUNDS.explosion.vol);
  });
  it("says in How to play that the right button builds, and fires nothing", () => {
    const how = infoFor("nexin-tanks")!.controls.join("\n"); expect(how).toContain("right-clicks (or presses B) for the build list"); expect(how).not.toContain("right button");
  });
});
