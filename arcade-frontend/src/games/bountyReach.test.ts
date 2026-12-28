// Owner f4e2a806: "maybe extend the range and make a better indicator. its unclear how directly i need to face someone to
// hit them" (docs/arcade/bounty-hunters.md, last section; docs/art/bounty-hunters.md; RM1-RM4, SR2). The reach mark is the
// server's hit rule, on the ground under everyone, yours only; a stab says which moment was on your screen.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CASES from "./bountyStab.fixture.json";
import RULES from "./bountyRules.fixture.json";
import { slashSegments, STAB_ARC, STAB_REACH, stabReaches, stabWouldHit, StabWedge, WEDGE_BLEND_MS } from "./bountyStab";
import { miniDom, type MiniDom } from "./miniDom.fixture";

vi.mock("../audio", () => ({ play: () => {}, loadClips: () => {} }));
vi.mock("./hud", () => ({
  Hud: class {
    bar = { update: () => {} };
    setTiles() {} resources() {} select() {} fit() {} board() {} goal() {} message() {} destroy() {}
  },
}));
vi.mock("./modelLayer", () => ({ ModelLayer: class { dispose() {} } }));
const order: string[] = [];
vi.mock("./bountyArt", () => ({ drawFloor: () => order.push("floor"), drawPotion: () => order.push("potion"),
  drawSurround: () => {}, drawWall: () => order.push("wall") }));
vi.mock("./chonkFog", () => ({ drawFog: () => order.push("fog") }));

/** A 2D context that records wedge fills (the only fill with a gradient round the feet and an arc of STAB_REACH). */
function recorder() {
  const calls: { op: string; args: any[] }[] = [];
  const gradients: any[] = [];
  const g2: any = new Proxy({} as any, {
    get: (t, k: string) => k in t ? t[k] : (...args: any[]) => {
      calls.push({ op: k, args });
      if (k === "arc" && args[2] === STAB_REACH) order.push("wedge");
      if (k === "ellipse") order.push("hunter");
      if (k === "createRadialGradient") {
        const g = { stops: [] as [number, string][], addColorStop(p: number, c: string) { this.stops.push([p, c]); } };
        gradients.push(g);
        return g;
      }
      if (k === "measureText") return { width: 10 };
    },
    set: (t, k: string, v) => { t[k] = v; return true; },
  });
  return { g2, calls, gradients, wedges: () => calls.filter((c) => c.op === "arc" && c.args[2] === STAB_REACH).length };
}
const alpha = (g: any) => Number(g.stops.at(-1)![1].match(/,([\d.]+)\)$/)![1]);

describe("one hit rule on both sides (RM1)", () => {
  it("gives the server's answer for every shared case", () => {
    const wrong = (CASES as number[][]).filter(([x, y, a, tx, ty, hit]) => stabReaches(x, y, a, tx, ty) !== !!hit);
    expect(CASES.length).toBeGreaterThan(300);
    expect(wrong).toEqual([]);
  });

  it("64 u, 60 degrees each side, from bounty.py; the slash uses the same and ends on the wedge", () => {
    expect([STAB_REACH, STAB_ARC]).toEqual([RULES.STAB_REACH, RULES.STAB_ARC]);
    expect(STAB_REACH).toBe(64);
    expect(STAB_ARC).toBeCloseTo(Math.PI / 3);
    const s = slashSegments(0, 0, 0);
    expect(Math.hypot(s[2][2], s[2][3])).toBeCloseTo(STAB_REACH);
    expect(Math.atan2(s[0][1], s[0][0])).toBeCloseTo(-STAB_ARC);
  });
});

describe("when it brightens (RM2)", () => {
  const me = { id: "me", x: 300, y: 520, c: 0 };
  const at = (x: number, y: number, more = {}) => [me, { id: "b", x, y, c: 1, ...more }];
  it("for an enemy, an enemy decoy and a shielded hunter whose body touches it", () => {
    expect(stabWouldHit(me, 0, at(379, 520))).toBe(true);
    expect(stabWouldHit(me, 0, at(379, 520, { id: "d3" }))).toBe(true);
    expect(stabWouldHit(me, 0, at(379, 520, { sh: true }))).toBe(true);
    expect(stabWouldHit(me, Math.PI, at(320, 520))).toBe(true); // on top of you, behind
  });
  it("not for the cloaked, your own decoy, someone out of reach or behind a wall, or nobody", () => {
    expect(stabWouldHit(me, 0, at(340, 520, { cl: true }))).toBe(false);
    expect(stabWouldHit(me, 0, at(340, 520, { id: "d3", c: 0 }))).toBe(false);
    expect(stabWouldHit(me, 0, at(381, 520))).toBe(false);
    expect(stabWouldHit(me, Math.PI, at(340, 520))).toBe(false);
    expect(stabWouldHit({ ...me, x: 340, y: 300 }, 0, at(415, 300))).toBe(false);
    expect(stabWouldHit(me, 0, [me])).toBe(false);
  });
});

describe("the wedge's look (docs/art/bounty-hunters.md)", () => {
  it("one filled path, no stroke; three strengths; blends over 80 ms", () => {
    const r = recorder(), w = new StabWedge();
    w.draw(r.g2, 100, 100, 0, "ready", 16);
    expect(alpha(r.gradients[0])).toBeCloseTo(0.24);
    expect(r.gradients[0].stops[0][1]).toBe("rgba(228,218,196,0.050)");
    expect(r.calls.filter((c) => c.op === "fill")).toHaveLength(1);
    expect(r.calls.some((c) => /stroke|setLineDash|Text/.test(c.op))).toBe(false);
    w.draw(r.g2, 100, 100, 0, "hit", 16);
    expect(alpha(r.gradients.at(-1))).toBeLessThan(0.46);
    for (let t = 16; t < WEDGE_BLEND_MS; t += 16) w.draw(r.g2, 100, 100, 0, "hit", 16);
    expect(alpha(r.gradients.at(-1))).toBeCloseTo(0.46);
    expect(r.gradients.at(-1).stops[2][1]).toContain("255,226,160");
    w.hide();
    w.draw(r.g2, 100, 100, 0, "rest", 16); // back from the dead: no blend from before
    expect(alpha(r.gradients.at(-1))).toBeCloseTo(0.10);
  });

  it("makes no new gradients once its shades exist (RM3)", () => {
    const r = recorder(), w = new StabWedge();
    const states = ["ready", "hit", "rest", "hit", "ready", "rest"] as const;
    const round = () => { for (const s of states) for (let i = 0; i < 12; i++) w.draw(r.g2, 0, 0, i, s, 10); };
    round();
    round();
    const n = r.gradients.length;
    for (let i = 0; i < 20; i++) round();
    expect(r.gradients.length).toBe(n);
    expect(n).toBeLessThanOrEqual(45);
  });
});

describe("in the game", () => {
  let dom: MiniDom, sent: any[], r: ReturnType<typeof recorder>, client: any, clock: number;
  const start = async (role = "player") => {
    client = (await import("./bounty")).default({ canvas: dom.canvas, g2: r.g2, hud: dom.hud, send: (m: any) => sent.push(m),
      meId: "me", role, toast: () => {} } as any);
  };
  beforeEach(() => {
    dom = miniDom();
    vi.stubGlobal("document", dom.document);
    vi.stubGlobal("window", dom.window);
    vi.useFakeTimers();
    sent = []; clock = 1000; order.length = 0;
    r = recorder();
  });
  afterEach(() => { client.destroy(); vi.useRealTimers(); vi.unstubAllGlobals(); });

  const view = (ts: number | undefined, me: any = {}, mine = true) => ({ w: 1600, h: 1000, walls: [[360, 180, 60, 240]],
    orbs: [[680, 500]], board: [], t: 0, limit: 15, tl: 600, sight: 520,
    hunters: [...(mine ? [{ id: "me", n: "Me", x: 300, y: 520, a: 0, hp: 100, c: 0 }] : []),
      { id: "b", n: "B", x: 350, y: 520, a: 0, hp: 100, c: 1 }, { id: "x", n: "X", x: 900, y: 520, a: 0, hp: 100, c: 2 }],
    me: { id: "me", alive: true, respawn: 0, x: 300, y: 520, hp: 100, cd: {}, ...(ts === undefined ? {} : { ts }), ...me } });
  const show = (a: any, b: any, at = 150) => { client.state(a, [], undefined, clock); client.state(b, [], undefined, clock + 100); client.frame(clock + at); };
  /** The mouse at a world place (1280 x 720 canvas: the arena is drawn 0.72 px a unit, 64 px in from the left). */
  const point = (x: number, y: number) => dom.dispatch(dom.canvas, "pointermove", { clientX: 64 + x * 0.72, clientY: y * 0.72 });
  const last = () => r.gradients.filter((g) => g.stops.length === 3).at(-1);

  it("is drawn once, for you, after the floor and before walls, potions, fog and hunters", async () => {
    await start();
    show(view(1), view(1.1));
    expect(r.wedges()).toBe(1);
    expect(order.slice(0, 5)).toEqual(["floor", "wedge", "wall", "potion", "fog"]);
    expect(order.indexOf("hunter")).toBeGreaterThan(order.indexOf("fog"));
  });

  it("brightens when the mouse points at someone in reach as drawn, and dims while the stab recharges", async () => {
    await start();
    point(900, 520);
    show(view(1), view(1.1));
    expect(alpha(last())).toBeCloseTo(0.46);
    client.destroy(); await start();
    point(300, 100);
    show(view(1), view(1.1));
    expect(alpha(last())).toBeCloseTo(0.24);
    client.destroy(); await start();
    point(900, 520);
    show(view(1), view(1.1, { cd: { fire: 0.3 } }));
    expect(alpha(last())).toBeCloseTo(0.10);
  });

  it("never when dead or watching", async () => {
    await start();
    show(view(1, { alive: false }, false), view(1.1, { alive: false }, false));
    expect(r.wedges()).toBe(0);
    client.destroy();
    await start("watcher");
    show({ ...view(1), me: undefined }, { ...view(1.1), me: undefined });
    expect(r.wedges()).toBe(0);
  });

  it("a stab carries the drawn moment, blended like the hunters (SR2); nothing else does", async () => {
    await start();
    const click = () => { dom.dispatch(dom.canvas, "pointerdown", { button: 0, clientX: 5, clientY: 5 }); return sent.at(-1); };
    expect(click()).not.toHaveProperty("vt"); // nothing drawn yet
    show(view(1), view(1.1)); // drawn 100 ms in the past: half-way between the two
    expect(click()).toMatchObject({ act: "fire", vt: 1.05 });
    expect(Object.keys(sent.at(-1)).sort()).toEqual(["act", "ax", "ay", "mx", "my", "seq", "vt"]);
    dom.dispatch(dom.canvas, "keydown", { key: "q" });
    expect(sent.at(-1).act).toBe("cloak");
    dom.dispatch(dom.canvas, "keydown", { key: "d" });
    dom.dispatch(dom.canvas, "pointerdown", { button: 2, clientX: 5, clientY: 5 });
    expect(sent.filter((m) => "vt" in m)).toHaveLength(1);
  });

  it("an old server without me.ts: no vt", async () => {
    await start();
    show(view(undefined), view(undefined));
    dom.dispatch(dom.canvas, "pointerdown", { button: 0, clientX: 5, clientY: 5 });
    expect(sent.at(-1).act).toBe("fire");
    expect(sent.at(-1)).not.toHaveProperty("vt");
  });
});

describe("arenaInput's `extra` (RM4: Chonk Sticks shares it)", () => {
  it("without the option the packets are the same, byte for byte", async () => {
    const { arenaInput } = await import("./input");
    const dom = miniDom();
    vi.stubGlobal("window", dom.window);
    const run = (opts?: any) => {
      const out: string[] = [];
      const i = arenaInput(dom.canvas as any, () => ({ s: 1, ox: 0, oy: 0 }), (m) => out.push(JSON.stringify(m)), { " ": "hook" }, "hook", opts);
      dom.dispatch(dom.canvas, "keydown", { key: " " });
      dom.dispatch(dom.canvas, "pointerdown", { button: 0, clientX: 7, clientY: 9 });
      dom.dispatch(dom.canvas, "pointerdown", { button: 2, clientX: 7, clientY: 9 });
      i.act("stop");
      i.destroy();
      return out;
    };
    expect(run()).toEqual([
      '{"mx":0,"my":0,"ax":0,"ay":0,"act":"hook"}', '{"mx":0,"my":0,"ax":7,"ay":9,"act":"hook"}',
      '{"mx":0,"my":0,"ax":7,"ay":9,"gx":7,"gy":9,"queue":false}', '{"mx":0,"my":0,"ax":7,"ay":9,"act":"stop"}']);
    expect(run({ extra: () => undefined })).toEqual(run());
    vi.unstubAllGlobals();
  });
});
