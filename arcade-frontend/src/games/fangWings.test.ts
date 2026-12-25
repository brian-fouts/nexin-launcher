// N15 W4 (Of Fire and Fang): the vampire's wings on the client: the S3 look (row code 13), the wing clip states through
// AnimFsm with the CLIP_FALLBACK stand-ins until W3b, the Q / G keys and tiles, and the lines in the HUD's slots.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom, type MiniEl } from "./miniDom.fixture";
import { ACT_KEYS, FALLBACK, KIND, MODELS, STATE, modelsFor, VAMPIRE_S3_CODE, clipFor, clipOrFallback, kindOf, modelName, unitRows } from "./fangLogic";
import { ORDER_KEYS } from "./fangVillage";
import { FangHud, GUARD_TIP, PARRIED_HINT, WING_LINE, WING_TILES, parryLine, wingInfo, wingTiles } from "./fangHud";
import { ACT_FRAME, VAMPIRE_ICON } from "./fangIcons";
import { WING_CLIPS, bodyGraphDef, compile, route } from "../art/animGraph";

// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
const read = async (u: string) => (await import("node:fs")).readFileSync(new URL(u, import.meta.url), "utf8") as string;

describe("N15 W4: the S3 look", () => {
  it("row code 13 is the vampire in its S3 look; the vampire's other code and every soldier stay as they were", () => {
    expect(VAMPIRE_S3_CODE).toBe(13);
    expect(kindOf(13)).toBe(KIND.vampire);
    expect(kindOf(KIND.vampire)).toBe(KIND.vampire);
    expect(kindOf(10)).toBe(KIND.soldier);
    const [v3, v1] = unitRows([5, 13, 10, 20, 0, 0, 90, 6, KIND.vampire, 10, 20, 0, 0, 90]);
    expect([v3.kind, v3.code, v3.w]).toEqual([KIND.vampire, 13, undefined]);
    expect([v1.kind, v1.code]).toEqual([KIND.vampire, undefined]);
  });

  it("modelName: fang-vampire-s3 for code 13 (loaded only with the wings on), fang-vampire before; S3 falls back to the S1 file", () => {
    expect(modelName(KIND.vampire, 5, 13)).toBe("fang-vampire-s3");
    expect(modelName(KIND.vampire, 5)).toBe("fang-vampire");
    expect(modelName(KIND.villager, 5, 13)).toBe("fang-worker-girl");
    expect(MODELS).not.toContain("fang-vampire-s3"); // cto WC1: not in a match without wings (AG6 15 MB)
    expect(modelsFor(false)).toEqual(MODELS);
    expect(modelsFor(true)).toEqual([...MODELS, "fang-vampire-s3"]);
    expect(FALLBACK["fang-vampire-s3"]).toBe("fang-vampire");
  });

  it("the scene re-makes a vampire whose code changed (the level 7 swap) and passes the code to its model", async () => {
    const src = await read("./fangScene.ts");
    expect(src).toMatch(/u\.kind === KIND\.vampire && \(u\.code \?\? u\.kind\) !== had\.code\) \{[^}]*this\.actors\.drop\(u\.uid/);
    expect(src).toContain("this.modelFor(u.kind, u.uid, u.code)");
    expect(src).toContain("this.loadModels(false);");
    const game = await read("./fang.ts");
    expect(game).toContain("if (stat.wings) scene.loadModels(true);");
    const bench = await read("./fangBenchPage.ts"); // WC3's renderer.info scene: &s3=n S3 vampires, the wings on
    expect(bench).toContain("i < s3 ? VAMPIRE_S3_CODE : 1");
    expect(bench).toContain("...(s3 > 0 || feedCode === 13 ? { wings: 1 } : {})");
    expect(bench).toContain("k >= drainAt ? 35 : 1"); // AS6: &drainAt=k, the villagers drained from view k on
  });
});

describe("N15 W4: the wing clips", () => {
  it("states 40-43 play the wing clips; until W3b the claw strike stands in, the guard stays idle (never a flinch)", () => {
    expect([STATE.wingStrike, STATE.wingSweep, STATE.wingGuardL, STATE.wingGuardR]).toEqual([40, 41, 42, 43]);
    expect([40, 41, 42, 43].map((s) => clipFor(KIND.vampire, s))).toEqual([...WING_CLIPS]);
    const s1 = new Set(["idle", "walk", "run", "attack", "hit", "die"]);
    const has = (c: string) => s1.has(c);
    expect(WING_CLIPS.map((c) => clipOrFallback(has, c))).toEqual(["attack", "attack", "idle", "idle"]);
    const s3 = new Set([...s1, ...WING_CLIPS]);
    expect(WING_CLIPS.map((c) => clipOrFallback((x) => s3.has(x), c))).toEqual([...WING_CLIPS]);
  });

  it("the vampire graph routes idle / walk / run to strike and sweep and back to idle; a guard from anywhere hands back", () => {
    const all = new Set(["idle", "walk", "run", "attack", "hit", "die", "feed", "hide-drag", ...WING_CLIPS]);
    const g = compile(bodyGraphDef("vampire", (c) => all.has(c)));
    for (const w of ["wing-strike", "wing-sweep"]) for (const from of ["idle", "walk", "run"]) expect(route(g, from, w)).toEqual([from, w]);
    for (const w of WING_CLIPS) expect(route(g, w, "idle")).toEqual([w, "idle"]);
    expect(route(g, "walk", "wing-guard-L")).toEqual(["walk", "wing-guard-L"]);
    expect(g.ret[g.ids["wing-guard-R"]]).toBe(1);
    // without the clips the states go and the stand-ins play (bodyGraphDef cuts them; compile still holds)
    const old = compile(bodyGraphDef("vampire", (c) => c !== "" && !WING_CLIPS.includes(c) && all.has(c)));
    expect(WING_CLIPS.some((c) => c in old.ids)).toBe(false);
  });
});

describe("N15 W4: keys and tiles", () => {
  it("Q / G are the vampire's wing keys; a human's Q / G stay Ring / Gather (handled first, and humans only strike)", async () => {
    expect([ACT_KEYS.q, ACT_KEYS.g]).toEqual(["wing", "sweep"]);
    expect(ORDER_KEYS.q).toBeTruthy();
    expect(ORDER_KEYS.g).toBeTruthy();
    const src = await read("./fang.ts");
    expect(src).toContain('(me.side !== HUMANS || ACT_KEYS[k] === "strike")');
  });

  it("the tiles: Wing strike (Q), Wing sweep (G), Wing guard (no key); icons for all three, frames pending", () => {
    expect(WING_TILES.map((t) => [t.key, t.hot, t.label])).toEqual([["wing", "Q", "Wing strike"], ["sweep", "G", "Wing sweep"], ["guard", "", "Wing guard"]]);
    for (const t of WING_TILES) { expect(VAMPIRE_ICON[t.key]).toMatch(/^<svg/); expect(ACT_FRAME[t.key]).toBe(`act-${t.key}`); }
    expect(WING_TILES[2].desc).toBe(GUARD_TIP);
  });

  it("wingTiles: greyed with a Level 7 tooltip below L7; strike / sweep greyed while cooling or with no foe near; guard by the server", () => {
    const low = wingTiles({ side: 1, hp: 50, max: 80, alive: true, level: 6 }, true);
    for (const k of ["wing", "sweep", "guard"] as const) expect(low[k]).toEqual({ dim: true, desc: "Level 7", cool: 0 });
    const me = { side: 1, hp: 90, max: 120, alive: true, level: 7, wings: [0, 5, 1] as [number, number, number] };
    const w = wingTiles(me, true);
    expect(w.wing.dim).toBe(false);
    expect(w.sweep).toMatchObject({ dim: true, cool: 0.5 });
    expect(w.guard.dim).toBe(false);
    expect(wingTiles(me, false).wing.dim).toBe(true);
    expect(wingTiles({ ...me, wings: [0, 0, 0] }, true).guard.dim).toBe(true);
    expect(wingTiles({ ...me, wings: [0, 5, 1] }, true, 2).sweep.cool).toBe(0.25);
  });

  it("the wing line: once, at level 7+, only in a match with the wings on", () => {
    expect(wingInfo(7, true, false)).toBe(WING_LINE);
    expect(wingInfo(8, true, true)).toBeNull();
    expect(wingInfo(6, true, false)).toBeNull();
    expect(wingInfo(7, false, false)).toBeNull();
  });

  it("fang.ts: wing tiles only with the static wings flag; the guard tile does nothing; refusals and parries to the slots", async () => {
    const src = await read("./fang.ts");
    expect(src).toContain("...(st?.wings ? WING_TILES : [])");
    expect(src).toContain('k === "guard") return;');
    expect(src).toContain('(e.k === "wingno" || e.k === "feedno" || e.k === "sabno") && e.why) say(e.why)');
    expect(src).toContain('e.k === "parry") say(parryLine(e.n))');
    expect(src).toContain('e.k === "parried") say(PARRIED_HINT)');
  });
});

describe("N15 W4: the lines land in the HUD (miniDom)", () => {
  let dom: MiniDom;
  beforeEach(() => {
    dom = miniDom();
    vi.stubGlobal("document", dom.document);
    vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined, innerWidth: 1280, setTimeout: () => 1 }));
    vi.stubGlobal("fetch", () => Promise.reject(new Error("no network in tests")));
    vi.stubGlobal("performance", { now: () => 1000 });
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

  it("the wing refusals, the parry lines and the level line go to the bottom panel's hint slot, never over the view", async () => {
    (dom.document as any).querySelector = () => null;
    (dom.canvas as any).parentElement = dom.stage;
    const { Hud } = await import("./hud");
    const hud = new Hud({ canvas: dom.canvas, g2: {} as any, hud: dom.hud, send: () => {}, meId: "p1", role: "player", toast: () => {} } as any, { game: "of-fire-and-fang" });
    hud.fit();
    const ui = new FangHud(hud);
    const within = (el: MiniEl, cls: string) => { for (let n: MiniEl | null = el; n; n = n.parent) if (n.classList.contains(cls)) return true; return false; };
    for (const t of ["Your wings grow at level 7", "Channelling: no wings (a move stops it)", "Nothing in wing reach (2.2 m)",
      parryLine("Ada"), PARRIED_HINT, WING_LINE]) {
      ui.hint(t);
      const hint = dom.hud.all("hud-hint")[0];
      expect(hint.textContent).toBe(t);
      expect(within(hint, "hud-bottom")).toBe(true);
    }
    expect(parryLine("Ada")).toBe("Your wing turned Ada's blow from behind");
    expect(dom.stage.children.filter((c: MiniEl) => c !== dom.canvas && /wing/i.test(c.textContent ?? "")).length).toBe(0);
    hud.destroy();
  });
});
