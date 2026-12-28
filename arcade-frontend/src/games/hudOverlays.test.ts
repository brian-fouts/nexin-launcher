// Step 2 of "Play area stays clear" (owner 2026-12-13: "nothing will obscure the play area unless it can't fit on the
// hud"): Bounty, Chonk Sticks, Castle Squabble and Flintlock Flags draw nothing but world labels over the play view.
// Their scores, respawn countdowns, banners, feeds and hints land in the HUD's fixed slots (docs/tech/hud-messages.md V3).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { miniDom, type MiniDom, type MiniEl } from "./miniDom.fixture";
import { bountyBoard, bountyStatus } from "./bountyHud";
import { chonkBoard, chonkHook, chonkStatus } from "./chonkHudLogic";
import { selectionHtml } from "./hudLogic";
import { TOP, BOTTOM } from "./castleCamera";
import { boostLook, raceGoal, raceRows } from "./escapeRace";
import { blingClock, blingHint, blingUnitCells } from "./blingHud";

const src = (f: string) => readFileSync(new URL(`./${f}.ts`, import.meta.url), "utf8") as string;

/** Every canvas `label(` a game may draw: world-anchored only (names, health, bounty crowns, unit labels, stall tags). */
const WORLD_LABELS: Record<string, RegExp[]> = {
  bounty: [/^label\(g2, hu\.n, hu\.x,/, /^label\(g2, "👑 BOUNTY", hu\.x,/],
  chonk: [/^label\(g2, x\.text, st\.at\[i\]\.x,/, /^label\(g2, ic, sn\.x,/, /^label\(g2, nameText\(ch\), keepX\(ch\.x,/,
    /^label\(g2, nameText\(ch\), keepX\(bx,/, // (the name over the drawn body: held, thrown or pulled, chonkBodyLogic)
    /^label\(g2, ch\.bf\.map/],
  castle: [/^label\(g2, unitLabel\(u\.kind, u\.lvl\), u\.x,/],
  flintlock: [],
  // step 3
  bling: [/^label\(g2, `☠ \$\{bs\.n\}`, bs\.x,/, /^label\(g2, `\$\{bs\.n\}  \$\{bs\.k\}⚔`, bs\.x,/],
  escape: [/^label\(g2, "✖", p\.b\[0\],/, /^label\(g2, p\.n, p\.b\[0\],/, /^label\(g2, p\.n \+/],
  skimmer: [],
};

describe("V3: no screen-space overlays in Bounty, Chonk, Castle, Flintlock", () => {
  for (const game of Object.keys(WORLD_LABELS)) {
    const s = src(game);
    it(`${game}: every canvas label is a world label`, () => {
      const calls = s.match(/\blabel\([^\n]*/g) ?? [];
      for (const call of calls) expect(WORLD_LABELS[game].some((re) => re.test(call)), call).toBe(true);
    });
    it(`${game}: nothing appended to the stage or c.hud outside the bars (only shop popovers)`, () => {
      expect(s).not.toMatch(/c\.hud\.(append|appendChild|prepend)\(/);
      expect(s).not.toMatch(/stage\.(append|appendChild|prepend)\(/);
      expect(s).not.toMatch(/innerHTML\s*=/);
    });
  }
  it("the old overlays are gone", () => {
    expect(src("chonk")).not.toMatch(/Respawning in|HOOK READY|Left bank \$\{|first to \$\{/);
    expect(src("castle")).not.toMatch(/label\(g2, (ATTACK_TEXT|"Your castle|`\$\{TEAM_NAME|fmtTime|`B: Build)/);
    expect(src("flintlock")).not.toMatch(/ff-feed|ff-banner|bannerText/);
    expect(readFileSync(new URL("./flintlock.css", import.meta.url), "utf8")).not.toMatch(/\.ff-(feed|banner)/);
    expect(src("bounty")).toMatch(/shell\.board\(boardRows\)/);
  });
  it("step 3: Bling's card, top line and fell banner, escape's tips, boost meter, standings, Watching and camera toast, and " +
    "Skimmer's own message line and pen countdown are gone from the play view", () => {
    const bling = src("bling"), escape = src("escape"), skimmer = src("skimmer");
    expect(bling).not.toMatch(/roundRect\(cx0|grunts? selected · right-click|: watching`/);
    expect(bling).toMatch(/hud\.units\(sel\.length \? blingUnitCells\(sel\) : null, pickOne\)/);
    expect(bling).toMatch(/hud\.goal\(blingClock\(g\.tl - g\.t\), "Time left"\)/);
    expect(bling).toMatch(/hud\.hint\(blingHint\(/);
    expect(bling).toMatch(/title: fellLine \|\| "Your Garage fell"/);
    expect(escape).not.toMatch(/Camera: Follow|label\(g2, tip|label\(g2, "Watching"|raceLine\(|boost in \$\{/);
    expect(escape).toMatch(/const vh = h, top = 0;/);
    expect(escape).toMatch(/hud\.bar\.update\("boost", boostLook\(me\), now\)/);
    expect(escape).toMatch(/hud\.board\(boardList\)/);
    expect(escape).toMatch(/hud\.hint\(tip/);
    expect(skimmer).not.toMatch(/MessageLine|sk-msg|penLabelPos|strokeText\(tx/);
    expect(skimmer).toMatch(/const say = \(text: string, kind\?: string\) => \{ if \(text\) shell\.message\(text, kind\); \}/);
    expect(skimmer).toMatch(/shell\.message\(l\.text, l\.kind, HOLD_KEY, true\)/); // Switches countdown: the message line
    expect(skimmer).toMatch(/notice: shell\.notice/);
  });
  it("Castle's map fills the canvas: no strips above or below for HP or the hint", () => {
    expect([TOP, BOTTOM]).toEqual([0, 0]);
  });
  it("each game feeds its slots: goal, board, status, message line, hint", () => {
    expect(src("bounty")).toMatch(/shell\.goal\(String\(g\.limit\), "First to"\)/);
    expect(src("chonk")).toMatch(/shell\.goal\(`\$\{g\.score\[0\]\} : \$\{g\.score\[1\]\}`/);
    expect(src("chonk")).toMatch(/shell\.bar\.update\("hook", chonkHook\(/);
    expect(src("castle")).toMatch(/hud\.message\(ATTACK_TEXT, "warn", "attack"\)/);
    expect(src("castle")).toMatch(/hud\.hint\(/);
    expect(src("flintlock")).toMatch(/shell\.message\(text, kind\)/);
  });
});

describe("the moved overlays land in the HUD elements", () => {
  let dom: MiniDom, hud: any;
  const within = (el: MiniEl, cls: string) => { for (let n: MiniEl | null = el; n; n = n.parent) if (n.classList.contains(cls)) return true; return false; };
  const one = (cls: string) => dom.hud.all(cls)[0];

  beforeEach(async () => {
    dom = miniDom();
    (dom.canvas as any).parentElement = dom.stage;
    vi.stubGlobal("document", dom.document);
    vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined, innerWidth: 1280, setTimeout: () => 1 }));
    vi.stubGlobal("performance", { now: () => 1000 });
    const { Hud } = await import("./hud");
    hud = new Hud({ canvas: dom.canvas, g2: {} as any, hud: dom.hud, send: () => {}, meId: "p1", role: "player", toast: () => {} } as any,
      { game: "test" });
    hud.setTiles([{ key: "hook", hot: "Space", label: "Hook", icon: "", desc: "", onClick: () => {} }]);
    hud.fit();
  });
  afterEach(() => { hud.destroy(); vi.unstubAllGlobals(); vi.resetModules(); });

  it("Bounty and Chonk respawn countdowns are in the status box (bottom panel)", () => {
    hud.select(bountyStatus({ alive: false, respawn: 2.5 }, { id: "p1", n: "Ann", s: 0, k: 0, d: 1, st: 0 }));
    expect(within(one("cmdbar-status"), "hud-bottom")).toBe(true);
    expect(selectionHtml(bountyStatus({ alive: false, respawn: 2.5 }, { id: "p1", n: "Ann", s: 0, k: 0, d: 1, st: 0 })))
      .toContain('<div class="hud-sel-respawn"><span>Respawn</span><b>2.5 s</b></div>');
    const ch = chonkStatus({ n: "Ann", tm: 0, k: 0, d: 1 }, { alive: false, respawn: 4, cd: 0 }, true, true, 0, "U: shop", "");
    expect(selectionHtml(ch)).toMatch(/hud-sel-respawn.*4\.0 s.*hud-sel-banner">U: shop</);
  });
  it("scoreboards go on the bottom panel's board", () => {
    hud.board(bountyBoard([{ id: "p1", n: "Ann", s: 3, k: 3, d: 0, st: 0, c: 0 }], "p1"));
    expect(within(one("hud-board-row"), "hud-board")).toBe(true);
    expect(within(one("hud-board"), "hud-bottom")).toBe(true);
    hud.board(chonkBoard([{ id: "p1", n: "Bo", tm: 1, k: 1, d: 0 }], "p1", ["#f00", "#00f"]));
    const row = dom.hud.all("hud-board-row")[0];
    expect(row.children.map((c) => c.textContent)).toEqual(["", "Bo", "1/0"]);
    expect(row.classList.contains("me")).toBe(true);
  });
  it("the Hook is a tile in the bottom panel with its cooldown", () => {
    expect(within(one("cmdtile"), "hud-bottom")).toBe(true);
    expect(chonkHook({ alive: true, cd: 1.3 }, 2.6)).toMatchObject({ cool: 0.5, cost: "1.3s" });
  });
  it("Castle's attack line is on the top bar's message line; its build hint in the hint row, back after a tip", () => {
    hud.message("Your castle is under attack!", "warn", "attack");
    expect(within(one("hud-msg"), "hud-top")).toBe(true);
    expect(one("hud-msg-text").textContent).toContain("under attack");
    hud.hint("B: Build menu");
    expect(within(one("hud-hint"), "hud-bottom")).toBe(true);
    expect(one("hud-hint").textContent).toBe("B: Build menu");
    const w = hud.writes.hint;
    hud.hint("B: Build menu");
    expect(hud.writes.hint).toBe(w); // written only on change
  });
  it("Bling's selected grunts: an icon grid in the board slot (bottom panel), +N when they don't fit, a click picks one", () => {
    const picked: number[] = [];
    const cells = Array.from({ length: 300 }, (_, i) => ({ id: i, icon: "🪓", hp: 0.3, gold: i === 0 }));
    hud.units(cells, (id: number) => picked.push(id));
    const units = dom.hud.all("hud-unit");
    expect(units.length).toBeGreaterThan(0);
    expect(within(units[0], "hud-board")).toBe(true);
    expect(within(units[0], "hud-bottom")).toBe(true);
    expect(units.at(-1)!.textContent).toMatch(/^\+\d+$/);
    expect(units[0].classList.contains("gold")).toBe(true);
    const w = hud.writes.board;
    hud.units(cells.map((u) => ({ ...u })), (id: number) => picked.push(id));
    expect(hud.writes.board).toBe(w); // same picture: no write
    hud.units(null);
    expect(dom.hud.all("hud-unit").length).toBe(0);
  });
  it("escape's tips and Skimmer's watching line use the hint row; escape's Boost tile cools like any tile", () => {
    hud.hint("No boots: you can't steer on ice! Grab 👢");
    expect(one("hud-hint").textContent).toContain("No boots");
    expect(boostLook({ al: true, bc: 5, bo: 0 })).toMatchObject({ cool: 0.5, cost: "5s" });
    expect(boostLook({ al: true, bc: 0, bo: 1 })).toMatchObject({ on: true });
    expect(boostLook({ al: false })).toMatchObject({ disabled: true });
  });
  it("Flintlock's feed line and banner: message line (text only) and the brass status line", () => {
    hud.message('<img src=x onerror=alert(1)> took the Red flag!', "good");
    expect(one("hud-msg-text").textContent).toContain("<img"); // shown as text, never parsed
    expect(selectionHtml({ title: "You: Musket", banner: "Protected 3" })).toContain('<div class="hud-sel-banner">Protected 3</div>');
  });
});

describe("step 3 content helpers", () => {
  it("escape race standings become board rows and a short goal", () => {
    const pl = [{ tm: 0, n: "Ann" }, { tm: 1, n: "Bo" }];
    expect(raceRows({ mode: "2 teams", rw: "finish order", pts: { 1: 5 }, fin: [1], pl }, ["Red team", "Blue team"], ["#f00", "#00f"]))
      .toEqual([{ name: "Blue team", color: "#00f", score: "5pt ✔1st", out: false }, { name: "Red team", color: "#f00", score: "0pt", out: false }]);
    expect(raceRows({ mode: "2 teams", wr: true, pl }, ["R", "B"], ["#f00", "#00f"])).toEqual([]);
    expect(raceGoal({ mode: "free for all", rw: "last standing", elim: [1], pl })).toEqual(["1 left", "Last standing"]);
  });
  it("Bling: clock, hint and unit cells", () => {
    expect(blingClock(125.7)).toBe("2:05");
    expect(blingClock(-3)).toBe("0:00");
    expect(blingHint("follow", null, 0)).toMatch(/^drag\/click to select grunts/);
    expect(blingHint("manual", null, 3)).toMatch(/^3 selected: right-click sends them/);
    expect(blingHint("manual", "move", 3)).toMatch(/^click where the 3 selected should go/);
    expect(blingUnitCells([[7, 1, 0, 0, 0.5, 1, 1]])).toEqual([{ id: 7, icon: "⚔️", hp: 0.5, gold: true }]);
  });
});
