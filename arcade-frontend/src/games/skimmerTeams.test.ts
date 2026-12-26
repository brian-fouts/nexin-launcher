// Skimmer Skirmish 3-4 teams (open-work 2026-12-14 step 9; brief "Step 9 brief: 3-4 teams on a 4-way arena", Done 6).
// Play area stays clear (owner 2026-12-13): flag news lands in the HUD's message line (.hud-msg inside .hud-top), the
// scores in the bottom panel's board slot (fixed size), the rule on the goal plaque; nothing is written over the map.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom } from "./miniDom.fixture";
import { BoltTracker, DEATHMATCH, DYES, GOAL_CHARS, MSG_CHARS, PEN_CHARS, SWITCHES, TEAMS_GOAL, TileGrid, goalPlaque, penLive, teamFlagLine, teamScoreParts } from "./skimmerLogic";

vi.mock("../audio", () => ({ play: () => {} }));
vi.mock("./modelLayer", () => ({ ModelLayer: class { dispose() {} } }));

const FOUR = ["Red", "Green", "Blue", "Yellow"];

describe("3-4 team lines and scores", () => {
  it("flag lines name teams; yours in brass, your losses in rust", () => {
    expect(teamFlagLine({ e: "taken", tm: 0, by: 2 }, FOUR, 2)).toEqual({ text: "Blue took Red's flag", kind: "good" });
    expect(teamFlagLine({ e: "taken", tm: 0, by: 2 }, FOUR, 0)).toEqual({ text: "Blue took Red's flag", kind: "warn" });
    expect(teamFlagLine({ e: "taken", tm: 0, by: 2 }, FOUR, 1).kind).toBe("normal");
    expect(teamFlagLine({ e: "captured", tm: 1, by: 3 }, FOUR, 1)).toEqual({ text: "Yellow scored on Green", kind: "warn" });
    expect(teamFlagLine({ e: "returned", tm: 0, by: 0 }, FOUR, 0)).toEqual({ text: "Red returned its flag", kind: "good" });
    expect(teamFlagLine({ e: "returned", tm: 3, by: null }, FOUR, null)).toEqual({ text: "Yellow's flag went home", kind: "normal" });
    expect(teamFlagLine({ e: "dropped", tm: 1, by: 2 }, FOUR, 2).text).toBe("Green's flag dropped");
    for (const e of ["taken", "captured", "returned", "dropped"]) for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) if (a !== b || e === "returned")
      expect(teamFlagLine({ e, tm: a, by: b }, FOUR, 0).text.length).toBeLessThanOrEqual(MSG_CHARS);
  });

  it("one score per team in its dye, in team order", () => {
    expect(teamScoreParts([2, 1, 3, 0], FOUR)).toEqual([
      { text: "Red 2", color: DYES[0] }, { text: "Green 1", color: DYES[1] }, { text: "Blue 3", color: DYES[2] }, { text: "Yellow 0", color: DYES[3] }]);
    expect(teamScoreParts([0, 0, 0], FOUR.slice(0, 3))).toHaveLength(3);
    expect(TEAMS_GOAL.label + " " + TEAMS_GOAL.value).toBe("Most flags in 10 min wins");
  });

  it("every goal plaque variant (2/3/4 teams, every mode) fits the 190 px plaque whole (live verify 2026-12-14: '...: a.')", () => {
    // .hud-goal: 190 px at every window size (the HUD never resizes), 2 x 10 px padding + 6 px label/value gap;
    // 12 px serif, conservatively ~6.7 px a character
    expect(Math.floor((190 - 20 - 6) / 6.7)).toBeGreaterThanOrEqual(GOAL_CHARS);
    const all: string[] = [];
    for (const mode of [undefined, "flags", DEATHMATCH, SWITCHES]) for (const teams of [2, 3, 4])
      for (const n of [3, 5, 9]) for (const t of [0, 5, 30, 120]) {
        const g = goalPlaque(mode, teams, n, t);
        if (g) all.push(g.label + g.value);
      }
    expect(all.length).toBeGreaterThan(0);
    for (const t of all) expect(t.length, t).toBeLessThanOrEqual(GOAL_CHARS);
    expect(goalPlaque(DEATHMATCH, 4)).toBeNull();
    expect(goalPlaque(undefined, 2)).toBeNull();
    expect(goalPlaque(undefined, 3)).toEqual(TEAMS_GOAL);
  });

  it("pens: `[ ] { }` for Red, Green, Blue, Yellow are walls; a pen past the live teams draws grey", () => {
    const tg = new TileGrid(["#####", "#[]{}", "#....", "#####"], 32);
    expect([1, 2, 3, 4].map((x) => tg.pen[1 * tg.cols + x])).toEqual([1, 2, 3, 4]);
    expect([1, 2, 3, 4].every((x) => tg.blocksShip(x, 1))).toBe(true);
    expect(PEN_CHARS).toBe("[]{}");
    expect([0, 1, 2, 3].map((t) => penLive(t, 3))).toEqual([true, true, true, false]);
  });
});

describe("3-4 teams in the HUD, not over the map (real Hud)", () => {
  let dom: MiniDom, client: any, fillTexts: string[], clock = 1000;
  const ctx = (): any => new Proxy({}, {
    get: (t: any, k) => (k in t ? t[k] : k === "fillText" || k === "strokeText" ? (s: string) => fillTexts.push(String(s))
      : k === "createLinearGradient" || k === "createRadialGradient" ? () => ({ addColorStop() {} })
        : k === "measureText" ? () => ({ width: 10 }) : () => {}),
    set: (t: any, k, v) => { t[k] = v; return true; },
  });
  const grid = ["##########", "#[s....t]#", "#1......2#", "#4......3#", "#}y....u{#", "##########"];
  const stat = { arena: "Spoke Test", tile: 32, grid, w: 320, h: 192, stands: [[48, 80], [272, 80], [272, 112], [48, 112]],
    neutral: null, base_zone: 6, capture_r: 48, teams: FOUR, mana_max: 100, bolt_mana: 10, hp: 100, respawn: 5, mode: "ctf",
    causes: { bolt: { name: "laser", counter: "Strafe" } }, special_ids: [], specials: {} };
  const me = { id: "me", tm: 2, alive: true, rs: 0, hp: 80, mana: 60, k: 0, d: 0, c: 0, fl: -1, seq: 1, vx: 0, vy: 0, x: 200,
    y: 100, base: false, sh: 0, sp: "ricochet", ch: [], rf: [] };
  const board = FOUR.flatMap((_n, t) => [0, 1].map((i) => ({ id: `p${t}${i}`, n: `Pilot${t}${i}`, tm: t, k: i, d: 0, c: t, bot: true })));
  const view = (extra: any = {}, ev: any[] = []) => ({ t: 590, score: [2, 1, 3, 0],
    s: [{ id: "me", tm: 2, x: 200, y: 100, vx: 0, vy: 0, hd: 0, a: 0, hp: 80 }, { id: "p00", tm: 0, x: 150, y: 100, vx: 0, vy: 0, hd: 0, a: 0, hp: 80, fl: 2 }],
    b: [], fl: [0, 1, 2, 3].map((t) => ({ tm: t, st: t === 2 ? "carried" : "home", x: stat.stands[t][0], y: stat.stands[t][1], w: 0 })),
    d: [], board, ev, bv: 1, me, ...extra });
  const shown = () => dom.hud.all("hud-msg-line").filter((d: any) => d.classList.contains("on")).map((d: any) => d.title);
  const top = () => dom.hud.all("hud-top")[0];

  beforeEach(async () => {
    dom = miniDom();
    fillTexts = [];
    const mk = dom.document.createElement;
    dom.document.createElement = ((tag: string) => { const e: any = mk(tag); e.getContext = () => ctx(); return e; }) as any;
    vi.stubGlobal("document", dom.document);
    vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined }));
    clock = 1000;
    vi.stubGlobal("performance", { now: () => clock });
    (dom.hud.style as any).removeProperty = function (this: any, k: string) { delete this[k]; };
    const skimmer = (await import("./skimmer")).default;
    client = skimmer({ canvas: dom.canvas, g2: ctx(), hud: dom.hud, send: () => {}, meId: "me", role: "player", toast: () => {} } as any);
  });
  afterEach(() => { client.destroy(); vi.unstubAllGlobals(); });

  it("steal and capture lines land in .hud-msg inside .hud-top; nothing over the map", () => {
    const stageKids = dom.stage.children.length;
    client.state(view({}, [{ k: "flag", e: "taken", tm: 2, by: 0, who: "Pilot00" }]), [], stat, 1000);
    client.frame(1000);
    expect(shown()).toEqual(["Red took Blue's flag"]);
    const msg = dom.hud.all("hud-msg")[0];
    let inTop = false; for (let p: any = msg; p; p = p.parent) if (p === top()) inTop = true;
    expect(inTop).toBe(true);
    client.state(view({}, [{ k: "flag", e: "captured", tm: 3, by: 2, who: "Me" }]), [], undefined, 1066);
    const seen = new Set<string>();
    for (let f = 0; f < 200; f++) { clock += 50; client.frame(clock); shown().forEach((t: string) => seen.add(t)); }
    expect(seen.has("Blue scored on Yellow")).toBe(true);
    expect(dom.stage.children.length).toBe(stageKids); // no overlay added to the stage
    expect(fillTexts.filter((t) => /flag|took|scored|Red|Blue|Most captures/.test(t))).toEqual([]); // nothing on the map
  });

  it("the board slot: four dyed scores and one column per team; the goal plaque names the rule; the chip reads 2-1-3-0", () => {
    client.state(view(), [], stat, 1000);
    client.frame(1000);
    const b = dom.hud.all("sk-board")[0];
    let inBar = false; for (let p: any = b; p; p = p.parent) if (p.classList?.contains("cmdbar")) inBar = true;
    expect(inBar).toBe(true);
    const head = b.children[0], rows = b.children[1];
    const spans = head.children.filter((c: any) => c.tagName === "SPAN");
    expect(spans.map((s: any) => s.textContent)).toEqual(["Red 2", "Green 1", "Blue 3", "Yellow 0"]);
    expect(spans.map((s: any) => s.style.color)).toEqual(DYES);
    expect(rows.style.gridTemplateColumns).toBe("repeat(4,minmax(0,1fr))");
    expect(rows.children.filter((r: any) => r.children[0].textContent).map((r: any) => r.style.gridColumn)).toEqual(["1", "1", "2", "2", "3", "3", "4", "4"]);
    expect(b.style.width).toBe("268px"); // layout v3 at 1280: fixed (the HUD never resizes)
    expect(dom.hud.all("hud-goal")[0].title).toBe("Most flags in 10 min wins");
  });
});

describe("allied ships block allied shots, as drawn (owner 2026-12-26)", () => {
  const none = () => false;
  const hull = (id: string, x: number, tm = 0, extra = {}) => ({ id, x, y: 0, tm, ...extra });
  const drawn = (t: BoltTracker, hulls: any[], ms: number, rows: number[][] = []) => {
    for (let now = 16; now <= ms; now += 16) t.sync(rows, 0, now, none, null, hulls, null, "me");
    return t.list.filter((b) => !b.spent).length;
  };
  const shot = () => { const t = new BoltTracker(); t.fire(1, 14, 0, 1, 0, 400, 0, 0, 0, 0); return t; };

  it("your unconfirmed shot ends at an ally's hull, never at your own", () => {
    expect(drawn(shot(), [hull("me", 0), hull("ally", 80)], 300)).toBe(0);
    expect(drawn(shot(), [hull("me", 0)], 300)).toBe(1);
    expect(drawn(shot(), [hull("me", 0), hull("behind", -4)], 300)).toBe(1); // stacked, but you are in front
  });
  it("it is drawn again when the server let it past (the ally had moved on)", () => {
    const t = shot();
    expect(drawn(t, [hull("me", 0), hull("ally", 80)], 300)).toBe(0);
    t.sync([[7, 140, 0, 400, 0, 0, 1]], 0, 316, none, null, [hull("me", 0), hull("ally", 80)], null, "me");
    expect(t.list.filter((b) => !b.spent)).toHaveLength(1);
  });
  /** A whole shot as you see it over a real connection: the server's rows come `lag` ms late, and it ends the bolt at the
   *  ally (or, `past`, lets it by: the ally had moved on). Returns the farthest x at which the laser was drawn. */
  const flight = (lag: number, ally: number, past = false) => {
    const t = shot(), hulls = [hull("me", 0), hull("ally", ally)], view = 1000 / 30;
    let far = 0;
    for (let now = 8; now <= 900; now += 8) {
      const at = Math.floor((now - lag) / view) * view, x = 14 + 0.4 * at;
      const rows = at >= 0 && (past || x < ally - 15) ? [[7, Math.round(x), 0, 400, 0, 0, 1]] : [];
      t.sync(rows, (now - lag - at) / 1000, now, none, null, hulls, null, "me");
      for (const b of t.list) if (!b.spent) far = Math.max(far, b.x);
    }
    return far;
  };
  it("a laser the server has confirmed stops at the ally too, at any lag (owner: \"lasers aren't\")", () => {
    for (const lag of [20, 60, 120, 200]) for (const ally of [40, 80, 160, 300]) expect(flight(lag, ally), `${lag} ms, ally at ${ally}`).toBeLessThan(ally);
    expect(flight(60, 80, true)).toBeGreaterThan(250); // the server let it by: it is drawn again past the ally
  });
  it("in a stack only the front ship's laser is drawn", () => {
    expect(drawn(shot(), [hull("me", 0), hull("front", 4)], 16)).toBe(0);
    expect(drawn(shot(), [hull("first", 0), hull("me", 0)], 16)).toBe(0); // exactly level: the one that joined first fires
    expect(drawn(shot(), [hull("me", 0), hull("later", 0)], 16)).toBe(1);
  });
  it("a shot the server says an ally blocked is gone at once", () => {
    const t = shot();
    t.blocked(1);
    expect(t.list).toHaveLength(0);
    expect(t.pending()).toBe(0);
  });
  it("nobody waiting in the pen stops a shot, enemy or not", () => {
    expect(drawn(shot(), [hull("me", 0), hull("e", 80, 1, { pn: true })], 300)).toBe(1);
    expect(drawn(shot(), [hull("me", 0), hull("e", 80, 1)], 300)).toBe(0);
  });
});
