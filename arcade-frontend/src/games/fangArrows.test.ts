// Of Fire and Fang feedback 2026-12-19 step 14: edge arrows to the village and allies (planner call 8; cto FE1).
import { describe, expect, it } from "vitest";
import { ALLY_COLOURS, ALLY_MAX, ARROW_PX, CHEVRON, EdgeArrows, HOME_BONE, HOUSE, RIM_IRON, RIM_PX, RIM_W, allyColour, drawArrow, rimArrow, type Arrow } from "./fangArrows";
import { HUMANS, KIND } from "./fangLogic";

const W = 1280, H = 440;
const fresh = (): Arrow => ({ on: true, x: 0, y: 0, a: 0, colour: "" });
/** A flat projection: map metres x 10 = px, the view's centre at map (64, 22); on screen inside the canvas. */
const proj = (x: number, y: number, w: number, h: number, out: Float64Array) => {
  out[0] = (x - 64) * 10 + w / 2; out[1] = (y - 22) * 10 + h / 2;
  return out[0] >= 0 && out[0] <= w && out[1] >= 0 && out[1] <= h;
};
const players = [[11, "Ann", HUMANS, KIND.hero], [12, "Vlad", 1, KIND.vampire], [13, "Bo", HUMANS, KIND.hero], [14, "Cy", HUMANS, KIND.hero]];

describe("step 14: arrow placement", () => {
  it("no arrow while the target is on screen", () => {
    const a = fresh();
    expect(rimArrow(640, 200, false, W, H, a)).toBe(false);
    expect(a.on).toBe(false);
  });
  it("off screen: on the rim along the ray from the centre, clamped inside the play view, pointing at it", () => {
    for (const [sx, sy] of [[5000, 220], [-900, 10], [640, -3000], [2000, 2000], [-1, -1]]) {
      const a = fresh();
      expect(rimArrow(sx, sy, false, W, H, a)).toBe(true);
      expect(a.x).toBeGreaterThanOrEqual(RIM_PX - 1e-6);
      expect(a.x).toBeLessThanOrEqual(W - RIM_PX + 1e-6);
      expect(a.y).toBeGreaterThanOrEqual(RIM_PX - 1e-6);
      expect(a.y).toBeLessThanOrEqual(H - RIM_PX + 1e-6);
      expect(Math.abs(Math.atan2(sy - H / 2, sx - W / 2) - a.a)).toBeLessThan(1e-9);
      const onRim = Math.abs(a.x - RIM_PX) < 1e-6 || Math.abs(a.x - (W - RIM_PX)) < 1e-6 || Math.abs(a.y - RIM_PX) < 1e-6 || Math.abs(a.y - (H - RIM_PX)) < 1e-6;
      expect(onRim).toBe(true);
    }
  });
  it("a point behind the camera points the mirrored way", () => {
    const a = fresh();
    rimArrow(W / 2 + 100, H / 2, true, W, H, a);
    expect(a.x).toBeCloseTo(RIM_PX);
  });
});

describe("step 14: the pool (FE1)", () => {
  it("home + one per ally (max 5) for human players, in the ally's seat colour; none for vampires", () => {
    const e = new EdgeArrows();
    const pool = [...e.arrows];
    expect(pool.length).toBe(1 + ALLY_MAX);
    const allies = [[13, 3000, 220], [14, 640, 220]]; // Bo far east, Cy on screen
    e.update(true, { x: 64, y: 300 }, allies, players, proj, W, H);
    expect(e.arrows[0].on).toBe(true); // the village, far south
    expect(e.arrows[0].y).toBeCloseTo(H - RIM_PX);
    expect(e.arrows[1].on).toBe(true);
    expect(e.arrows[1].colour).toBe(ALLY_COLOURS[1]); // Bo: the second human hero
    expect(e.arrows[2].on).toBe(false); // Cy is on screen
    expect(e.arrows.slice(3).every((a) => !a.on)).toBe(true);
    e.update(true, { x: 64, y: 22 }, allies, players, proj, W, H);
    expect(e.arrows[0].on).toBe(false); // the village in view
    expect(e.arrows.every((a, i) => a === pool[i])).toBe(true); // pooled: the same records every frame
    e.update(false, { x: 64, y: 300 }, allies, players, proj, W, H);
    expect(e.arrows.every((a) => !a.on)).toBe(true);
  });
  it("at most 5 allies are drawn", () => {
    const e = new EdgeArrows();
    const many = Array.from({ length: 8 }, (_, i) => [20 + i, 9000, 220]);
    e.update(true, { x: 64, y: 22 }, many, players, proj, W, H);
    expect(e.arrows.filter((a) => a.on).length).toBe(ALLY_MAX);
  });
  it("seat colours skip vampires and fall back by id", () => {
    expect(allyColour(11, players)).toBe(ALLY_COLOURS[0]);
    expect(allyColour(14, players)).toBe(ALLY_COLOURS[2]);
    expect(allyColour(99, undefined)).toBe(ALLY_COLOURS[99 % ALLY_COLOURS.length]);
  });
});

describe("step 14: drawing", () => {
  const ctx = () => {
    const calls: string[] = [];
    const g: any = { lineWidth: 0, globalAlpha: 1, fillStyle: "", strokeStyle: "" };
    for (const k of ["save", "restore", "translate", "rotate", "beginPath", "moveTo", "lineTo", "closePath", "fill", "stroke"]) g[k] = (...a: number[]) => calls.push(`${k}${a.length ? `(${a.map((n) => Math.round(n)).join(",")})` : ""}`);
    g.fillText = () => calls.push("TEXT");
    return { g, calls };
  };
  it("no text; home and ally shapes differ; an ally is filled in its colour; nothing drawn when off", () => {
    const a: Arrow = { on: true, x: RIM_PX, y: 100, a: Math.PI, colour: ALLY_COLOURS[3] };
    const h = ctx(), y = ctx();
    drawArrow(h.g, a, true);
    drawArrow(y.g, a, false);
    expect(h.calls).not.toContain("TEXT");
    expect(h.calls.filter((c) => c.startsWith("lineTo")).length).not.toBe(y.calls.filter((c) => c.startsWith("lineTo")).length);
    expect(y.g.fillStyle).toBe(ALLY_COLOURS[3]);
    // the shape stays within ARROW_PX of its rim point: never past the play view's edge
    expect(RIM_PX).toBeGreaterThanOrEqual(ARROW_PX / 2);
    const off = ctx();
    drawArrow(off.g, { ...a, on: false }, false);
    expect(off.calls).toEqual([]);
  });
});

describe("art 14: chevrons, rim and player colours", () => {
  it("Fang's six player colours: madder, woad, ochre, moss, heather, rust; never the home bone", () => {
    expect([...ALLY_COLOURS]).toEqual(["#b4573e", "#5a7f9c", "#c4a052", "#6b8f55", "#8d6492", "#8a5a3a"]);
    expect(ALLY_COLOURS).not.toContain(HOME_BONE as any);
    expect(HOME_BONE).toBe("#c9c0a8");
  });
  it("an ally arrow is a real chevron: a V with a notch (the notch point sits inside the outer V)", () => {
    expect(CHEVRON.length / 2).toBe(6);
    const tip = CHEVRON[0], notch = CHEVRON[6], back = CHEVRON[4];
    expect(notch).toBeGreaterThan(back); // the notch cuts in from the back
    expect(notch).toBeLessThan(tip);
    expect(ARROW_PX).toBeGreaterThanOrEqual(24);
    expect(ARROW_PX).toBeLessThanOrEqual(32);
  });
  it("both shapes get a 2 px dark iron rim: a 4 px iron stroke under the fill; the house too", () => {
    for (const home of [false, true]) {
      const ops: string[] = [];
      const g: any = { set lineWidth(v: number) { ops.push(`lw${v}`); }, set strokeStyle(v: string) { ops.push(`ss${v}`); },
        set fillStyle(v: string) { ops.push(`fs${v}`); }, lineJoin: "", globalAlpha: 1 };
      for (const k of ["save", "restore", "translate", "rotate", "beginPath", "moveTo", "lineTo", "closePath"]) g[k] = () => {};
      g.stroke = () => ops.push("stroke"); g.fill = () => ops.push("fill");
      drawArrow(g, { on: true, x: 50, y: 50, a: 0, colour: home ? HOME_BONE : ALLY_COLOURS[0] }, home);
      expect(ops).toContain(`lw${2 * RIM_W}`);
      expect(ops).toContain(`ss${RIM_IRON}`);
      expect(ops.indexOf("stroke")).toBeLessThan(ops.indexOf("fill"));
    }
    expect(RIM_W).toBe(2);
    expect(HOUSE.length / 2).toBe(5);
    // the shape and its rim stay inside the play view: farthest point + rim within RIM_PX of the arrow's centre
    const far = Math.max(...[...CHEVRON, ...HOUSE].map(Math.abs)) * Math.SQRT2 * ARROW_PX / 2 + RIM_W;
    expect(far).toBeLessThanOrEqual(RIM_PX + 6);
  });
});

describe("live check 98b7ec50: arrows point the right way with the real game camera (all four directions)", () => {
  it("home and an ally 37 m N / S / E / W of the hero: the arrow sits on that side, pointing that way", async () => {
    const THREE = await import("three");
    // @ts-ignore: a Node builtin (vitest runs in Node)
    const { readFileSync } = await import("node:fs");
    const src: string = readFileSync(new URL("./fangScene.ts", import.meta.url), "utf8");
    const m = /export const CAM = \{ up: ([\d.]+), back: ([\d.]+), fov: ([\d.]+) \}/.exec(src)!;
    const CAM = { up: +m[1], back: +m[2], fov: +m[3] };
    expect(src).toMatch(/this\.camera\.position\.set\(this\.look\.x, this\.look\.y \+ CAM\.up, this\.look\.z \+ CAM\.back\)/);
    const W = 1280, H = 436;
    const hero = { x: 303.5, y: 241.6 };
    const cam = new THREE.PerspectiveCamera(CAM.fov, W / H, 0.5, 700);
    const look = new THREE.Vector3(hero.x, 0, -hero.y); // fangScene: at(x, y) = (x, ground, -y); flat ground here
    cam.position.set(look.x, look.y + CAM.up, look.z + CAM.back);
    cam.lookAt(look);
    cam.updateMatrixWorld();
    const v = new THREE.Vector3();
    const project = (x: number, y: number, w: number, h: number, out: Float64Array) => { // fangScene.onScreen
      v.set(x, 1.2, -y).project(cam);
      out[0] = ((v.x + 1) / 2) * w; out[1] = ((1 - v.y) / 2) * h;
      return v.z < 1 && v.x >= -1 && v.x <= 1 && v.y >= -1 && v.y <= 1;
    };
    const players = [[1, "Me", HUMANS, KIND.hero], [2, "Ally", HUMANS, KIND.hero]];
    const dirs: [string, number, number][] = [["north", 0, 37], ["south", 0, -37], ["east", 37, 0], ["west", -37, 0]];
    for (const [name, dx, dy] of dirs) {
      const e = new EdgeArrows();
      const t = { x: hero.x + dx, y: hero.y + dy };
      e.update(true, t, [[2, t.x * 10, t.y * 10]], players, project, W, H, hero);
      for (const r of e.arrows.slice(0, 2)) {
        expect(r.on, name).toBe(true);
        const ux = Math.cos(r.a), uy = Math.sin(r.a);
        if (name === "north") { expect(r.y, name).toBeLessThan(H / 2); expect(uy, name).toBeLessThan(-0.9); }
        if (name === "south") { expect(r.y, name).toBeGreaterThan(H / 2); expect(uy, name).toBeGreaterThan(0.9); expect(r.y).toBeCloseTo(H - RIM_PX, 0); }
        if (name === "east") { expect(r.x, name).toBeGreaterThan(W / 2); expect(ux, name).toBeGreaterThan(0.9); }
        if (name === "west") { expect(r.x, name).toBeLessThan(W / 2); expect(ux, name).toBeLessThan(-0.9); }
      }
    }
    // the live repro: without the focus the home 37 m south projected mirrored, to the top of the view
    const old = new EdgeArrows();
    old.update(true, { x: hero.x, y: hero.y - 37 }, [], players, project, W, H);
    expect(old.arrows[0].y).toBeLessThan(H / 2);
  });
});
