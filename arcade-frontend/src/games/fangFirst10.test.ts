// Of Fire and Fang, first 10 minutes audit 2026-12-20: #1 night losses told (taken lines, the dawn count), #4 the hint
// slot by priority (command prompt > danger > dusk > tip > knowledge; a knowledge line shows once; orders confirmed),
// #6 the vampire plaque (stale / dawn, clear of torches and edge arrows, fangs not a claw), #12 no "hit" for blood loss.
// @ts-ignore: Node builtins (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HINT_TIERS, HOLD_MS, HintSlot, REPOST_MS } from "./fangHintSlot";
import { MARKER_EMBLEM } from "./fangIcons";
import {
  AVOID_PAD, LAST_ON_SCREEN_S, LAST_STALE_S, NightLosses, PLAQUE_H, freshKnown, placePlaques, plaqueBox, plaqueWants, reportKey, reportLine, SIGHT_MS, SightNames, takenLine,
  type KnowRow,
} from "./fangKnow";
import { KIND, STATE } from "./fangLogic";
import { CMD_TARGET, gatherWord, orderLine } from "./fangSelect";
import { FangSound, QUIET_S } from "./fangSound";
import MAP from "./fangMap.json";

describe("audit #4: the hint slot by priority", () => {
  it("the brief's order: command prompt, your own replies, danger, sightings, news, dusk, goal tip, knowledge", () => {
    expect(HINT_TIERS).toEqual(["command", "answer", "danger", "report", "news", "dusk", "tip", "knowledge"]);
    expect(HOLD_MS.danger).toBe(5000);
  });
  it("a waiting command prompt is never replaced by a reply, a tip, a knowledge, dusk or danger line", () => {
    const s = new HintSlot();
    s.post("knowledge", "Edda saw a creature south-east of the village, 0 s ago", 0);
    s.post("danger", "Bram was taken east of the village", 10);
    s.post("answer", "Order given: Guard", 15);
    const prompt = CMD_TARGET.gather;
    expect(s.pick(20, { command: prompt, dusk: "Night in 60 s", tip: "Build a wall" })?.text).toBe(prompt);
    expect(s.pick(20, { tip: "Build a wall" })?.text).toBe("Order given: Guard"); // the reply, once no prompt waits
    expect(s.pick(HOLD_MS.answer + 100, { tip: "Build a wall" })?.text).toBe("Bram was taken east of the village"); // danger over the tip
    expect(s.pick(HOLD_MS.answer + 100, { dusk: "Night in 60 s", tip: "Build a wall" })?.text).toBe("Bram was taken east of the village");
    expect(s.pick(6000, { dusk: "Night in 60 s", tip: "Build a wall" })?.text).toBe("Night in 60 s"); // dusk over the tip
    expect(s.pick(6000, { tip: "Build a wall" })?.text).toBe("Build a wall"); // the danger line held 5 s
    expect(s.pick(6000, {})?.text).toMatch(/saw a creature/); // the knowledge line under everything
  });
  it("a knowledge line arriving mid-command leaves the prompt showing (review 2026-12-20)", () => {
    const s = new HintSlot();
    const prompt = CMD_TARGET.build;
    expect(s.pick(0, { command: prompt })?.text).toBe(prompt);
    s.post("knowledge", "Edda saw a creature south-east of the village, 0 s ago", 100, null, undefined, "report|Edda");
    for (let t = 100; t < 9000; t += 500) expect(s.pick(t, { command: prompt })?.text).toBe(prompt);
  });
  it("the same knowledge line is posted once, not every tick, and may come back after it aged", () => {
    const s = new HintSlot();
    const key = "report|Edda|3|south-east of the village";
    expect(s.post("knowledge", "Edda saw a creature south-east of the village, 0 s ago", 0, null, undefined, key)).toBe(true);
    for (let t = 50; t < 3000; t += 50) expect(s.post("knowledge", `Edda saw a creature south-east of the village, ${Math.round(t / 1000)} s ago`, t, null, undefined, key)).toBe(false);
    expect(s.pick(HOLD_MS.knowledge + 1)).toBeNull(); // it aged out
    expect(s.post("knowledge", "Edda saw a creature south-east of the village, 31 s ago", REPOST_MS + 1, null, undefined, key)).toBe(true);
  });
  it("an order given gets one short line", () => {
    expect(orderLine("gather", 2, "wood")).toBe("Gathering wood: 2 villagers");
    expect(orderLine("gather", 1, null)).toBe("Gathering: 1 villager");
    expect(orderLine("build", 1)).toBe("Building the site: 1 villager");
    expect(orderLine("follow", 3)).toBe("Following you: 3 villagers");
    const wood = (MAP as any).resources.find((r: any) => r.kind === "wood"), stone = (MAP as any).resources.find((r: any) => r.kind === "stone");
    expect(gatherWord(MAP as any, wood.x, wood.y)).toBe("wood");
    expect(gatherWord(MAP as any, stone.x + 1, stone.y)).toBe("stone");
    const t = (MAP as any).trees[0];
    expect(["wood", "stone", "berries"]).toContain(gatherWord(MAP as any, t[0], t[1]));
  });
  it("fang.ts routes every hint through the slot: no line is drawn over the play view", () => {
    const src = readFileSync(new URL("./fang.ts", import.meta.url), "utf8");
    expect(src).toContain("slot.pick(now, { command: sel.pending ? CMD_TARGET[sel.pending]");
    expect(src).toMatch(/sayLine\(reportLine\(sights\.keep\(e, now\)\), "report", reportKey\(e\)\)/);
    expect(src).toMatch(/sayLine\(takenLine\(e\), "danger"\)/);
    expect(src).not.toMatch(/buildHint\(note/);
  });
});

describe("audit #1: night losses", () => {
  it("a taken line names who and where (a place word, no spot)", () => {
    expect(takenLine({ n: "Edda", at: "east of the village" })).toEqual({ text: "Edda was taken east of the village", look: { tone: "danger" } });
    expect(takenLine({ n: "Bram", at: "near the Hollow", f: 1 }).text).toBe("Bram was found dead near the Hollow");
  });
  it("the dawn line counts the night's losses and where, most first; nothing with none", () => {
    const l = new NightLosses();
    expect(l.dawnLine()).toBeNull();
    l.add("Edda", "east of the village");
    l.add("Bram", "east of the village");
    l.add("Cora", "in the village");
    l.add("Edda", "east of the village"); // taken, then its missing notice: one loss
    l.add("Dirk", undefined);
    l.add("Finn", "east of the village");
    expect(l.dawnLine()?.text).toBe("Last night: 5 villagers lost, 3 east of the village, 1 in the village, 1 unaccounted for");
    expect(l.dawnLine(true)?.text).toBe("Last night: 5 villagers lost, 3 east of the village, 2 elsewhere"); // the plan panel is open
    l.clear();
    expect(l.count).toBe(0);
  });
});

describe("audit #6: the vampire plaque", () => {
  const W = 1280, H = 720;
  const screen = (x: number, y: number): [number, number] => [W / 2 + x * 10, H / 2 - y * 10];
  const on = (x: number, y: number) => { const [sx, sy] = screen(x, y); return sx >= 0 && sx <= W && sy >= 0 && sy <= H; };
  it("a last-known vampire goes at dawn, past 60 s, or on screen past 20 s; humans' rows for vampires stay", () => {
    const k: KnowRow[] = [[1, 1, 5, 5, 10], [2, 1, 5, 5, LAST_ON_SCREEN_S + 1], [3, 1, 300, 0, LAST_ON_SCREEN_S + 1], [4, 1, 300, 0, LAST_STALE_S + 1], [5, 2, 0, 0, 999]];
    expect(freshKnown(k, false, on).map((r) => r[0])).toEqual([1, 3, 5]);
    expect(freshKnown(k, true, on).map((r) => r[0])).toEqual([5]);
  });
  it("an on-screen last-known plaque never sits on a torch or an edge arrow", () => {
    const wants = plaqueWants(0, [], [[9, 1, 0, 10, 3]], 0, 0);
    const plain = placePlaques(wants, screen, W, H);
    expect(plain[0]).toMatchObject({ edge: "top", down: true, x: W / 2 });
    const torch: [number, number] = [W / 2, 30]; // a torch drawn right under the plaque
    const moved = placePlaques(wants, screen, W, H, [torch]);
    const b = plaqueBox(moved[0]);
    expect(torch[0] < b[0] - AVOID_PAD || torch[0] > b[2] + AVOID_PAD).toBe(true);
    expect(Math.abs(moved[0].x - W / 2)).toBeLessThan(80); // the nearest clear spot along the edge
    // an off-screen plaque on the left edge slides clear of the home arrow there
    const left = plaqueWants(0, [], [[8, 1, -300, 0, 3]], 0, 0);
    const p0 = placePlaques(left, screen, W, H)[0];
    const arrow: [number, number] = [p0.x + PLAQUE_H / 2, p0.y];
    const p1 = placePlaques(left, screen, W, H, [arrow])[0];
    const b1 = plaqueBox(p1);
    expect(arrow[1] < b1[1] - AVOID_PAD || arrow[1] > b1[3] + AVOID_PAD).toBe(true);
  });
  it("the emblem is a mouth with fangs (lips, the mouth's hole, two fangs), not two hanging claws", () => {
    expect(MARKER_EMBLEM.fangs.match(/M/g)).toHaveLength(4);
  });
});

describe("audit #12: blood loss makes no hit sound", () => {
  const W = 1000, H = 600;
  const flat = (x: number, y: number, w: number, h: number, out: Float64Array) => { out[0] = (x / 100) * w; out[1] = h - (y / 60) * h; return true; };
  const row = (uid: number, kind: number, x: number, y: number, state: number, hp = 100) => [uid, kind, x * 10, y * 10, 0, state, hp];
  async function rig() {
    const calls: string[] = [];
    const s = new FangSound({ onScreen: flat, play: ((c: string) => { calls.push(c); }) as any, loop: () => null, load: () => Promise.resolve(), ready: () => true });
    s.ensureLoaded(); await Promise.resolve(); await Promise.resolve();
    s.listen(1, 1, 50, 30, W, H);
    s.frame(100, 0, undefined, [], false);
    return { s, calls };
  }
  it("the vampire's blood draining a point (no foe near) is silent", async () => {
    const { s, calls } = await rig();
    const t = 100 + QUIET_S + 1;
    for (let i = 0; i < 6; i++) s.rows(row(1, KIND.vampire, 50, 30, STATE.idle, 100 - i), t + i * 21);
    expect(calls).toEqual([]);
  });
  it("a blow from a foe swinging beside it still sounds", async () => {
    const { s, calls } = await rig();
    const t = 100 + QUIET_S + 1;
    s.rows([...row(1, KIND.vampire, 50, 30, STATE.idle, 100), ...row(7, KIND.hero, 52, 30, STATE.idle)], t);
    s.rows([...row(1, KIND.vampire, 50, 30, STATE.idle, 100), ...row(7, KIND.hero, 52, 30, STATE.attacking)], t + 0.1);
    s.rows([...row(1, KIND.vampire, 50, 30, STATE.idle, 90), ...row(7, KIND.hero, 52, 30, STATE.attacking)], t + 0.6);
    expect(calls).toEqual(["ff_swing", "ff_hit_body"]);
  });
});

describe("art 2026-12-20: the panel's right half holds the hint (no unused screen space, HUD never resizes)", () => {
  it("the news column takes the hint row; the board keeps at least one column, the column at least 240 px when it can", async () => {
    const { newsBoardFree, NEWS_MIN_W, PAD, gridLayout } = await import("./commandBarLogic");
    expect(newsBoardFree(524)).toBe(524 - NEWS_MIN_W - PAD); // 1280 px: one board column, the rest to the hints
    expect(newsBoardFree(268)).toBe(168); // 1024 px: the Ready tiles keep one column
    expect(newsBoardFree(1164)).toBe(3 * 172 - 4); // 1920 px: the board stops at 3 columns, the hints get the rest
    expect(newsBoardFree(100)).toBe(100);
    const { FANG_GRID } = await import("./fangSelect");
    expect(gridLayout(FANG_GRID, 1280).height).toBe(gridLayout(FANG_GRID, 1920).height); // the panel's height is fixed
  });
  it("the CSS puts the hint inside the column and gives the groove's height back (the panel's height is unchanged)", async () => {
    const css = (await import("./hud.css?raw")).default as string;
    expect(css).toMatch(/\.cmdbar\.news \{ padding-bottom: 10px; \}/);
    expect(css).toMatch(/\.hud-news \{[^}]*flex: 1 1 0/);
    expect(css).toMatch(/\.cmdbar\.news \.hud-news \.hud-hint \{[^}]*inset: 0/);
    const src = readFileSync(new URL("./fang.ts", import.meta.url), "utf8");
    expect(src).toMatch(/new Hud\(c, \{ game: "of-fire-and-fang", grid: FANG_GRID, news: true, sink: /);
  });
});

describe("the news column in the DOM", () => {
  it("CommandBar({news}) puts the hint row in the column right of the board; without it the hint stays at the bottom", async () => {
    const { vi } = await import("vitest");
    const { miniDom } = await import("./miniDom.fixture");
    const dom = miniDom();
    vi.stubGlobal("document", dom.document);
    vi.stubGlobal("window", dom.window);
    dom.canvas.parentElement = dom.stage;
    try {
      const { CommandBar } = await import("./commandBar");
      const { FANG_GRID } = await import("./fangSelect");
      const bar = new CommandBar(dom.canvas as any, dom.hud as any, { grid: FANG_GRID, news: true });
      const kids = (bar.el as any).children as any[];
      expect(kids[kids.length - 1]).toBe(bar.news);
      expect((bar.news as any).children).toContain(bar.hint);
      expect((bar.el as any).className).toContain("news");
      const h1 = bar.fit();
      const plain = new CommandBar(dom.canvas as any, dom.hud as any, { grid: FANG_GRID });
      expect(plain.news).toBeNull();
      expect(plain.fit()).toBe(h1); // the same panel height
      expect(bar.boardFit.cols).toBe(1); // 1280 px: one board column, the rest is the message column
    } finally { vi.unstubAllGlobals(); }
  });
});

describe("verifier 2026-12-20: sightings refresh in place; a refusal stays readable", () => {
  const sight = (s: HintSlot, now: number, ago: number, at = "south-east of the village") => {
    const e = { k: "report", n: "Edda", kind: 3, u: 41, ago, at };
    const l = reportLine(e);
    return s.post("knowledge", l.text, now, l.look, undefined, reportKey(e));
  };
  it("a sighting stream every 1 s while a refusal shows: the refusal holds its full time", () => {
    const s = new HintSlot();
    sight(s, 0, 0);
    s.post("answer", "Can't build there: Blocked: pick open ground", 500);
    for (let t = 1000; t < 500 + HOLD_MS.answer; t += 1000) {
      sight(s, t, 0);
      s.post("danger", "Bram was taken east of the village", t);
      expect(s.pick(t + 1, { tip: "Build a wall" })?.text).toBe("Can't build there: Blocked: pick open ground");
    }
    // the refusal of a placement click shows over the waiting placement prompt it answers, for its time
    const s2 = new HintSlot();
    expect(s2.pick(0, { command: "R / wheel: turn, Esc: drop" })?.tier).toBe("command");
    s2.post("answer", "Can't build there: Someone is standing there", 100);
    for (let t = 200; t < 100 + HOLD_MS.answer; t += 1000) { sight(s2, t, 0); expect(s2.pick(t, { command: "R / wheel: turn, Esc: drop" })?.text).toMatch(/Someone is standing there/); }
    expect(s2.pick(100 + HOLD_MS.answer + 1, { command: "R / wheel: turn, Esc: drop" })?.tier).toBe("command"); // then the prompt is back
    // only a new command prompt takes the slot from it
    s2.post("answer", "Can't build there: Blocked: pick open ground", 10000);
    expect(s2.pick(10100, { command: CMD_TARGET.gather })?.text).toBe(CMD_TARGET.gather);
  });
  it("two who watch the same creature: the line keeps the first name while the sight lasts", () => {
    const s = new HintSlot(), names = new SightNames();
    const tell = (n: string, now: number, u = 41) => {
      const e = names.keep({ k: "report", n, kind: 3, u, ago: 0, at: "east of the village" }, now), l = reportLine(e);
      s.post("report", l.text, now, l.look, undefined, reportKey(e));
      return s.line("report", now)!.text;
    };
    for (let t = 0; t < 4000; t += 400) expect(tell(t % 800 ? "Tilde" : "Zola", t)).toBe("Zola saw a creature east of the village, just now");
    expect(tell("Tilde", 4000, 42)).toContain("Tilde saw"); // another creature, another watcher
    expect(names.keep({ n: "Tilde", u: 41 }, 3600 + SIGHT_MS + 1).n).toBe("Tilde"); // a new sight, whoever tells first
  });
  it("the same creature seen again updates the line in place: no re-post, no new timer, never '0 s ago'", () => {
    const s = new HintSlot();
    expect(sight(s, 0, 3)).toBe(true);
    const first = s.line("knowledge", 0)!;
    for (let t = 1000; t < HOLD_MS.knowledge; t += 1000) expect(sight(s, t, 0, "east of the village")).toBe(false);
    const now = s.line("knowledge", HOLD_MS.knowledge - 1)!;
    expect(now.at).toBe(first.at); // the same timer
    expect(now.text).toBe("Edda saw a creature east of the village, just now"); // refreshed in place
    expect(now.text).not.toMatch(/\b0 s ago/);
    expect(s.line("knowledge", HOLD_MS.knowledge + 1)).toBeNull(); // it ages out on its first timer
    expect(sight(s, HOLD_MS.knowledge + 2000, 0)).toBe(false); // and isn't posted again within REPOST_MS
    expect(reportKey({ u: 41, kind: 3 })).toBe(reportKey({ u: 41, kind: 3 }));
    expect(reportKey({ u: 41 })).not.toBe(reportKey({ u: 42 }));
  });
});
