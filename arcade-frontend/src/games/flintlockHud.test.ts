// Capture the Flag bottom panel (feedback 2026-12-17 step 7, owner da285863; docs/art/arcade-hud.md "Capture the
// Flag bottom panel"): actions 2x2 | inventory 3x2 | log column | team board, 70 px tiles, BAR_H unchanged. The real
// Hud on the tiny DOM: every box lands in the bottom panel in that order, the boxes match the brief's table at 1280 and
// 1920, the board stacks each team's players, kill lines land in the log (never the top line or the play view).
import { afterEach, describe, expect, it, vi } from "vitest";
import css from "./hud.css?raw";
import { miniDom, type MiniDom, type MiniEl } from "./miniDom.fixture";
import flintlockSrc from "./flintlock.ts?raw";
import { LOG_CHARS, wrapLog } from "./hudLogic";
import { BAR_H, nameFits, nameW, splitBoardW, splitBoxes } from "./commandBarLogic";
import { FF_ACTIONS, FF_INVENTORY, killLine, longName, teamBoard, TILE_NAME, type BoardEntry } from "./flintlockLogic";

describe("the CTF boxes (brief table)", () => {
  it("1280 x 720 and 1920 x 1080: actions, inventory, log column, board where the brief puts them", () => {
    expect(splitBoxes(1280, FF_ACTIONS, FF_INVENTORY)).toEqual({ actions: [10, 156], inventory: [166, 388], log: [398, 870], board: [880, 1270] });
    expect(splitBoxes(1920, FF_ACTIONS, FF_INVENTORY)).toEqual({ actions: [10, 156], inventory: [166, 388], log: [398, 1294], board: [1304, 1910] });
    expect(splitBoardW(1000)).toBe(390); // held at the ends
    expect(splitBoardW(2560)).toBe(606);
    for (const w of [1280, 1440, 1600, 1920, 2560]) {
      const b = splitBoxes(w, FF_ACTIONS, FF_INVENTORY);
      expect(b.log[1] - b.log[0], `${w}`).toBeGreaterThanOrEqual(340); // the log's 46-character budget
    }
    // two rows of 70 px tiles with a 6 px gap = the content row (146): BAR_H unchanged
    expect(2 * FF_INVENTORY.tile + 6).toBe(146);
    expect(BAR_H).toBe(194);
  });

  it("every action and gadget name fits a 70 px tile", () => {
    for (const n of ["Fire", "Jump", "Supplies", "Armory", ...Object.values(TILE_NAME)]) {
      if (longName(n)) continue;
      expect(nameFits(n, 6.8, nameW(70)), n).toBe(true);
      expect(n, n).not.toMatch(/\s/); // one line
    }
    // 10 px and tighter; Chrome draws it 57 px wide of the 58
    expect(Object.values(TILE_NAME).filter(longName)).toEqual(["Blunderbuss"]);
    expect(css).toMatch(/\.cmdbar\.split \.cmdtile\.long \.nm \{ font-size: 10px; letter-spacing: -\.3px; \}/);
  });
});

describe("the team board (D9)", () => {
  const twelve: BoardEntry[] = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, n: `Player${i}`, tm: i % 2, k: i, d: 12 - i, a: i === 3 ? 0 : 1, f: i === 4 ? 1 : 0 }));
  it("one column per team, captures in the head, players sorted by kills then deaths", () => {
    const cols = teamBoard(twelve, [2, 1], "p0");
    expect(cols.map((c) => [c.name, c.score, c.rows.length])).toEqual([["Red", 2, 6], ["Green", 1, 6]]);
    expect(cols[0].rows.map((r) => r.name)).toEqual(["Player10", "Player8", "Player6", "Player4", "Player2", "Player0"]);
    expect(cols[0].rows.find((r) => r.name === "Player4")).toMatchObject({ flag: true, score: "4/8" });
    expect(cols[1].rows.find((r) => r.name === "Player3")).toMatchObject({ dead: true });
    expect(cols[0].rows.at(-1)!.me).toBe(true);
  });
});

describe("the CTF panel in the Hud", () => {
  let dom: MiniDom, hud: any, clock: number;
  const within = (el: MiniEl, cls: string) => { for (let n: MiniEl | null = el; n; n = n.parent) if (n.classList.contains(cls)) return true; return false; };
  const tile = (key: string, hot: string, label: string) => ({ key, hot, label, icon: "", desc: `${label} does things`, onClick: () => {} });
  const start = async (width: number) => {
    dom = miniDom();
    clock = 1000;
    (dom.document as any).querySelector = () => null;
    (dom.canvas as any).parentElement = dom.stage;
    dom.stage.clientWidth = width;
    vi.stubGlobal("document", dom.document);
    vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined, innerWidth: width, setTimeout: () => 1 }));
    vi.stubGlobal("performance", { now: () => clock });
    const { Hud } = await import("./hud");
    hud = new Hud({ canvas: dom.canvas, g2: {} as any, hud: dom.hud, send: () => {}, meId: "p0", role: "player", toast: () => {} } as any,
      { game: "capture-the-flag", log: true, grid: FF_INVENTORY, split: { lead: FF_ACTIONS } });
    hud.setTiles([tile("fire", "LMB", "Fire"), tile("jump", "Space", "Jump"), tile("shop", "B", "Supplies"), tile("armory", "C", "Armory"),
      ...["Q", "E", "R", "F", "G", "V"].map((h, i) => tile(`slot-${i}`, h, ""))]);
    hud.fit();
  };
  afterEach(() => { hud.destroy(); vi.unstubAllGlobals(); vi.resetModules(); });

  for (const width of [1280, 1920]) {
    it(`${width}: actions 2x2 | inventory 3x2 | log column | board, 70 px tiles; the bar's height and the canvas are unchanged`, async () => {
      await start(width);
      const bar = hud.bar.el as MiniEl;
      expect(bar.classList.contains("split")).toBe(true);
      expect(bar.classList.contains("small-tiles")).toBe(true);
      const kids = bar.children.map((c) => c.className.split(" ").slice(0, 2).join(" "));
      expect(kids).toEqual(["cmdbar-grid cmdbar-lead", "cmdbar-grid", "cmdbar-left", "hud-board", "hud-hint"]);
      const [lead, inv, , board] = bar.children;
      const el = (k: string) => hud.bar.tileEl(k);
      expect(lead.children).toEqual(["fire", "jump", "shop", "armory"].map(el)); // Fire, Jump / Supplies, Armory
      expect(lead.style.gridTemplateColumns).toBe("repeat(2, var(--tile-w))");
      expect(inv.children).toEqual([0, 1, 2, 3, 4, 5].map((i) => el(`slot-${i}`))); // Q E R over F G V
      expect(inv.style.gridTemplateColumns).toBe("repeat(3, var(--tile-w))");
      expect(bar.style["--tile-w"]).toBe("70px");
      expect(bar.style["--tile-h"]).toBe("70px");
      expect(bar.style.height).toBe(`${BAR_H}px`);
      hud.teams(teamBoard([{ id: "p0", n: "Me", tm: 0, k: 1, d: 0 }], [0, 0], "p0"));
      expect(board.style.width).toBe(`${width === 1280 ? 390 : 606}px`);
      expect(dom.canvas.style.top).toBe("40px");
      expect(dom.canvas.style.height).toBe(`calc(100% - ${40 + BAR_H}px)`);
    });
  }

  it("12 players: two columns, every row shown, k/d and the flag mark in each row, dead dim, your row brass; written only on change", async () => {
    await start(1280);
    const board: BoardEntry[] = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, n: `Player_number_${i}`, tm: i % 2, k: i, d: 1, a: i === 3 ? 0 : 1, f: i === 4 ? 1 : 0 }));
    hud.teams(teamBoard(board, [2, 1], "p0"));
    const cols = dom.hud.all("hud-team");
    expect(cols).toHaveLength(2);
    for (const c of cols) {
      expect(within(c, "hud-bottom")).toBe(true);
      expect(c.children[0].className).toBe("hud-team-head");
      expect(c.children.slice(1).map((r) => r.className.split(" ")[0])).toEqual(Array(6).fill("hud-board-row")); // stacked, no "+N more"
    }
    expect(cols[0].children[0].children.map((x) => x.textContent)).toEqual(["", "Red", "2"]);
    const rowOf = (n: string) => dom.hud.all("hud-board-row").find((r) => r.children[1].textContent === n)!;
    expect(rowOf("Player_number_4").children.map((x) => x.className)).toContain("hud-flagmark");
    expect(rowOf("Player_number_4").children[2].textContent).toBe("4/1");
    expect(rowOf("Player_number_3").classList.contains("dead")).toBe(true);
    expect(rowOf("Player_number_0").classList.contains("me")).toBe(true);
    const w = hud.writes.board;
    for (let i = 0; i < 50; i++) hud.teams(teamBoard(board, [2, 1], "p0"));
    expect(hud.writes.board).toBe(w);
    // a bigger team than the column: "+N more", your own row still shown
    const big: BoardEntry[] = Array.from({ length: 10 }, (_, i) => ({ id: `q${i}`, n: `Q${i}`, tm: 0, k: 20 - i, d: 0 }));
    hud.teams(teamBoard([...big, { id: "p0", n: "Me", tm: 0, k: 0, d: 9 }], [0, 0], "p0"));
    const red = dom.hud.all("hud-team")[0];
    expect(red.children.at(-1)!.textContent).toBe("+6 more");
    expect(red.children.some((r) => r.children[1]?.textContent === "Me")).toBe(true);
  });

  it("kill lines land in the log column (D9), not the top message line; a hovered tile's details cover only the log column", async () => {
    await start(1280);
    const name = (g: string) => g;
    hud.log(killLine({ by: "Maximilian_the_Great", v: "Bartholomew99 (bot)", gun: "volley" }, name), "good");
    const log = dom.hud.all("hud-log")[0];
    expect(within(log, "cmdbar-left")).toBe(true);
    expect(within(log, "hud-bottom")).toBe(true);
    expect(hud.logShown.at(-1)).toBe("Maximilian_t… killed Bartholomew9… with volley gun");
    expect(dom.hud.all("hud-msg-text").every((t) => t.textContent === "")).toBe(true);
    const desc = dom.hud.all("cmdbar-desc")[0];
    expect(desc.parent!.className).toBe("cmdbar-left"); // the log column, between the actions and the board
  });
});

describe("hud.css: the split panel and the 70 px tile label fix", () => {
  const rule = (sel: string) => css.replace(/\/\*[\s\S]*?\*\//g, "").split("}")
    .find((r) => r.split("{")[0].split(",").some((x) => x.trim() === sel)) ?? "";
  it("the log column takes the rest, at least 340 px; tile grids never shrink", () => {
    expect(rule(".cmdbar.split > .cmdbar-left")).toMatch(/flex: 1 1 0/);
    expect(rule(".cmdbar.split > .cmdbar-left")).toMatch(/min-width: 340px/);
    expect(rule(".cmdbar.split > .cmdbar-grid")).toMatch(/flex: none/);
  });
  it("on 70 px tiles the hotkey is 10 px and the icon starts below it, ~10 % smaller (\"Space\" never touches it)", () => {
    expect(rule(".cmdbar.small-tiles .cmdtile .hot")).toMatch(/font-size: 10px/);
    expect(rule(".cmdbar.small-tiles .cmdtile")).toMatch(/padding-top: 13px/);
    expect(rule(".cmdbar.small-tiles .cmdtile .ic")).toMatch(/font-size: 23px/);
  });
  it("team rows: 18 px, k/d never cut (only the name ellipsizes), the flag mark is CSS (no emoji)", () => {
    expect(rule(".hud-team .hud-board-row")).toMatch(/height: 18px/);
    expect(rule(".hud-board-row span")).toMatch(/min-width: 0/);
    expect(rule(".hud-board-row b")).toMatch(/flex: none/);
    expect(rule(".hud-flagmark")).toMatch(/clip-path/);
  });
});

// The arena name + hint tables (arcade-backend flintlock_maps.py ARENAS): every row the log shows <= LOG_CHARS. The
// fixture below is checked against the backend source on a full checkout (a glob: the Docker test mounts only
// arcade-frontend), as iceTeach.test.ts does for the escape level tables.
const mapsPy = Object.values(import.meta.glob<string>(["../../../arcade-backend/arcade/games/flintlock_maps.py"],
  { query: "?raw", import: "default", eager: true }))[0];
const ARENA_TEXT: Record<string, string> = {
  Quarry: "Cliffs and ramps around a sunken quarry floor; sniper nests over each flag and a mesa in the middle.",
  "Old Fort": "A walled keep per side with ramparts above it, doorways and corridors: close fights and powder kegs.",
};
describe("CTF arena hints in the log (live review 8025b456: the log never cuts)", () => {
  it("the fixture is the backend's ARENAS name + blurb table", () => {
    if (!mapsPy) return; // frontend-only checkout
    const found: Record<string, string> = {};
    for (const m of mapsPy.matchAll(/\n    "([^"]+)": \{[\s\S]*?"blurb": ((?:"(?:[^"\\]|\\.)*"\s*)+)/g))
      found[m[1]] = [...m[2].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((p) => p[1]).join("");
    expect(found).toEqual(ARENA_TEXT);
  });
  it("every arena's start line wraps to rows of <= 46 characters, at words, nothing lost", () => {
    for (const [name, blurb] of Object.entries(ARENA_TEXT)) {
      const rows = wrapLog(`${name}: ${blurb}`);
      for (const r of rows) expect(r.length, r).toBeLessThanOrEqual(LOG_CHARS);
      expect(rows.join(" ")).toBe(`${name}: ${blurb}`);
    }
    expect(LOG_CHARS).toBe(46);
  });
  it("flintlock.ts writes the log only through logRows (wrapLog)", () => {
    expect(flintlockSrc.match(/shell\.log\(/g)).toHaveLength(1); // inside logRows
    expect(flintlockSrc).toMatch(/const logRows = \(text: string, kind\?: LogKind\) => \{ for \(const r of wrapLog\(text\)\) shell\.log\(r, kind\); \};/);
  });
});
