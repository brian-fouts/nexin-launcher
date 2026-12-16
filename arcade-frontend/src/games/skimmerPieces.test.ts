// Skimmer Skirmish step 9: the map pieces on the client. The tile legend matches the server's (skimmer_maps.py), the
// neutral banner reads as neutral, and a frame with currents, portal stones, warded ramparts, the neutral stand and
// obelisks draws without throwing (placeholder shapes until the art of step 10).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom } from "./miniDom.fixture";
import trace from "./skimmerTrace.fixture.json";
import { CURRENT_CHARS, CURRENT_DIRS, DYES, NEUTRAL, NEUTRAL_DYE, PORTAL_CHARS, TileGrid, bannerDye, flagLine } from "./skimmerLogic";

vi.mock("../audio", () => ({ play: () => {} }));
vi.mock("./hud", () => ({
  Hud: class {
    cameraMode = "follow";
    bar = { status: { style: {}, parentElement: null }, el: { append() {}, classList: { add() {} } }, update() {} };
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
});
