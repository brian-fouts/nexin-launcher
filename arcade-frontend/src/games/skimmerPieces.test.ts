// Skimmer Skirmish step 9: the map pieces on the client. The tile legend matches the server's (skimmer_maps.py), the
// neutral banner reads as neutral, and a frame with currents, portal stones, warded ramparts, the neutral stand and
// obelisks draws without throwing (placeholder shapes until the art of step 10).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom } from "./miniDom.fixture";
import trace from "./skimmerTrace.fixture.json";
import { CURRENT_CHARS, CURRENT_DIRS, DYES, NEUTRAL, NEUTRAL_DYE, PORTAL_CHARS, TileGrid, Wells, bannerDye, flagLine, moveSkiff, shipSpeed, PHYS } from "./skimmerLogic";

vi.mock("../audio", () => ({ play: () => {}, audioCtx: () => null, stopGroup: () => {} }));
vi.mock("./hud", () => ({
  Hud: class {
    cameraMode = "follow";
    bar = { status: { style: {}, parentElement: null }, el: { append() {}, classList: { add() {} } }, update() {}, tileEl: () => null, picture() {} };
    resources() {} scoreboard() {} select() {} fit() {} board() {} hold() {} goal() {} hint() {} message() {} clearMessage() {} cameraAvailable() {} setTiles() {} destroy() {}
  },
}));
const calls: string[] = [];
const ctx = (): any => new Proxy({}, {
  get: (t: any, k) => (k in t ? t[k] : k === "createLinearGradient" || k === "createRadialGradient" ? () => ({ addColorStop() {} }) : () => { calls.push(String(k)); }),
  set: (t: any, k, v) => { t[k] = v; return true; },
});

describe("step 9 tile legend (the server's skimmer_maps.py)", () => {
  const g = new TileGrid(trace.pieces.grid);
  it("currents push the way their arrow points; > and < mirror", () => {
    expect(CURRENT_CHARS.split("").map((c, i) => [c, ...CURRENT_DIRS[i]])).toEqual([[">", 1, 0], ["^", 0, -1], ["<", -1, 0], ["v", 0, 1]]);
    expect(CURRENT_DIRS[g.currentAt(12.5 * 32, 8.5 * 32)]).toEqual([1, 0]);
    expect(CURRENT_DIRS[g.currentAt(35.5 * 32, 8.5 * 32)]).toEqual([-1, 0]);
    expect(g.currentAt(1.5 * 32, 1.5 * 32)).toBe(-1);
  });
  it("warded ramparts are solid and warded; portal letters come in pairs", () => {
    expect(g.wall(10, 3) && g.wardAt(10, 3)).toBe(true);
    expect(g.wall(7, 6) && !g.wardAt(7, 6)).toBe(true);
    const counts: Record<string, number> = {};
    for (const row of trace.pieces.grid) for (const ch of row) if (PORTAL_CHARS.includes(ch)) counts[ch] = (counts[ch] ?? 0) + 1;
    expect(Object.values(counts).every((n) => n === 2)).toBe(true);
    expect(Object.keys(counts).length).toBe(2);
  });
  it("the neutral banner is ivory and named neutral", () => {
    expect(bannerDye(NEUTRAL)).toBe(NEUTRAL_DYE);
    expect(bannerDye(0)).toBe(DYES[0]);
    expect(flagLine({ e: "taken", tm: NEUTRAL, who: "Ann" })).toBe("Ann took the neutral flag");
    expect(flagLine({ e: "back", tm: NEUTRAL })).toBe("The neutral flag is back on its stand");
  });
});

describe("power-ups mode: the server's movement, tick for tick (tech PW7)", () => {
  const grids: Record<string, TileGrid> = { courtyard: new TileGrid(trace.grid), pieces: new TileGrid(trace.pieces.grid), orbital: new TileGrid(trace.power.orbital) };
  for (const cs of trace.power.cases) it(cs.name, () => {
    const b = { x: cs.start[0], y: cs.start[1], vx: 0, vy: 0 }, wells = new Wells();
    wells.set(cs.gw, cs.side);
    let k = 0;
    for (const [n, mx, my] of cs.script) for (let i = 0; i < n; i++, k++) {
      moveSkiff(b, mx, my, shipSpeed(cs.carrier) * (k < cs.boost ? PHYS.boost : 1), grids[cs.arena], k >= cs.shield ? wells : null, k);
      const w = cs.ticks[k];
      expect(Math.max(Math.abs(b.x - w[0]), Math.abs(b.y - w[1]), Math.abs(b.vx - w[2]), Math.abs(b.vy - w[3])), `tick ${k}`).toBeLessThan(1e-6);
    }
    expect(k).toBe(cs.ticks.length);
  });
  it("your own side's wells don't pull you, and at most 8 are kept", () => {
    const w = new Wells(), row = (id: number, side: number) => [id, 700, 304, side, 0, 90];
    w.set([row(1, 0), row(2, 1)], 0);
    expect(w.n).toBe(1);
    w.set(Array.from({ length: 12 }, (_, i) => row(i, 1)), 0);
    expect(w.n).toBe(8);
    expect([w.find(700, 304, 89), w.find(700, 304, 90), w.find(859, 304, 0), w.find(860, 304, 0)]).toEqual([true, false, true, false]);
    w.set(undefined, 0);
    expect(w.n).toBe(0);
  });
});

describe("step 9 pieces draw", () => {
  let dom: MiniDom;
  let client: any;
  beforeEach(async () => {
    dom = miniDom();
    dom.document.createElement = ((tag: string) => { const e: any = new (dom.canvas.constructor as any)(tag.toUpperCase()); e.getContext = () => ctx(); return e; }) as any;
    vi.stubGlobal("document", dom.document);
    vi.stubGlobal("window", dom.window);
    vi.useFakeTimers();
    calls.length = 0;
    const skimmer = (await import("./skimmer")).default;
    client = skimmer({ canvas: dom.canvas, g2: ctx(), hud: dom.hud, send: () => {}, meId: "me", role: "player", toast: () => {} } as any);
  });
  afterEach(() => { client.destroy(); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("a frame with currents, stones, wards, the neutral banner (carried and on its stand) and obelisks", () => {
    const grid = trace.pieces.grid;
    const stat = { arena: "Ley Crossing", tile: 32, grid, w: 1536, h: 960, stands: [[144, 464], [1392, 464]], base_zone: 192,
      capture_r: 48, teams: ["Red", "Green"], mana_max: 100, bolt_mana: 10, hp: 100, respawn: 5, fall: 0.6, causes: {},
      mode: "switches", neutral: [768, 464], obelisks: [[720, 368], [816, 368]], portal_cd: 2 };
    const me = { id: "me", tm: 0, alive: true, rs: 0, hp: 80, mana: 60, k: 0, d: 0, c: 0, fl: 2, seq: 1, vx: 0, vy: 0, x: 600, y: 300, sh: 0 };
    const view = (ev: any[] = []) => ({ t: 500, score: [0, 0],
      s: [{ id: "me", tm: 0, x: 600, y: 300, vx: 0, vy: 0, hd: 0, a: 0, hp: 80, fl: 2 }], b: [],
      fl: [{ tm: 0, st: "home", x: 144, y: 464, w: 0 }, { tm: 1, st: "home", x: 1392, y: 464, w: 0 }, { tm: 2, st: "carried", x: 600, y: 300, w: 0 }],
      ob: [[0, -1, 0], [-1, 1, 0.6]], board: [{ id: "me", n: "Me", tm: 0, k: 0, d: 0, c: 0 }], ev, bv: 1, me });
    client.state(view(), [], stat, 0);
    client.state(view([{ k: "portal", x: 144, y: 112, tx: 1392, ty: 112, pid: "me", tm: 0 }, { k: "obelisk", x: 720, y: 368, tm: 0 },
      { k: "flag", e: "back", tm: 2 }]), [], undefined, 66);
    for (let i = 0; i < 4; i++) client.frame(300 + i * 16);
    expect(calls).toContain("fillText"); // the stones' letters (in the cached chunks)
    expect(calls).toContain("arc");
  });

  it("a room with power-ups draws before their art and sounds are there (tech PW25)", () => {
    const n = {}, stat = { arena: "Ley Crossing", tile: 32, grid: trace.pieces.grid, w: 1536, h: 960, stands: [[144, 464], [1392, 464]], base_zone: 192,
      capture_r: 48, teams: ["Red", "Green"], mana_max: 100, bolt_mana: 10, hp: 100, respawn: 5, causes: { gas: { name: "gas", counter: "x" } }, mode: "ctf",
      specials: { ricochet: { name: "bouncing laser", cd: 0, max: 3, strength: "a", weak: "b" } }, special_ids: ["ricochet"], obelisks: [], portal_cd: 2,
      pw: { spots: [[700, 300, 24]], ids: ["speed", "armor", "health", "emp", "gas", "gravity"], n } };
    const me = { id: "me", tm: 0, alive: true, rs: 0, hp: 80, mana: 60, k: 0, d: 0, c: 0, fl: -1, seq: 1, vx: 0, vy: 0, x: 600, y: 300, sh: 0, sp: "gas", ch: [1], rf: [0],
      pw: { b: 100, a: [50, 800], w: [[4, 2, 0, 700]], ds: 40 } };
    const view = (ev: any[], alive = true) => ({ t: 500, score: [0, 0], s: [{ id: "me", tm: 0, x: 600, y: 300, vx: 0, vy: 0, hd: 0, hp: 80, ar: 1, ds: 1 }], b: [], r: [], w: [], g: [], d: [],
      fl: [], board: [{ id: "me", n: "Me", tm: 0, k: 0, d: 0, c: 0 }], ev, bv: 1, me: { ...me, alive, ...(alive ? {} : { cause: { by: "Bob", bt: 1, w: "gas" } }) },
      pw: [[0, 4]], em: [[1, 610, 300, 0, 1]], cn: [[2, 620, 300, 120, 0, 1, 700, 300, 1]], gz: [[3, 640, 300, 1, 90]], gw: [[4, 640, 300, 1, 8, 90]] });
    client.state(view([]), [], stat, 0);
    client.state(view([{ k: "pick", x: 600, y: 300, pid: "me" }, { k: "got", p: "gas" }, { k: "emp", pid: "me" }, { k: "emph", x: 1, y: 2, tm: 1, pid: "b" },
      { k: "gas", x: 640, y: 300, tm: 1, pid: "b" }, { k: "well", x: 640, y: 300, tm: 1, pid: "b" }]), [], undefined, 66);
    client.frame(300);
    client.state(view([], false), [], undefined, 132);
    expect(() => { for (let i = 0; i < 40; i++) client.frame(320 + i * 30); }).not.toThrow();
  });
});
