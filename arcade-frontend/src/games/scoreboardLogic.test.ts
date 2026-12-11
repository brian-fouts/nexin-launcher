// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { rowClass } from "../summaryLogic";
import {
  bestValues, boardFits, boardSize, changedRows, rowCells, rowKey, SB, SCORE_COLS, scoreRows, Throttle,
} from "./scoreboardLogic";

// plan docs/arcade/bling-my-grunt.md 2026-12-11 step 3, tech B7
const lv = (n: number) => ({ atk_speed: n, move_speed: 0, armor: 1, health: 0, regen: 0, count: 0, damage: 0, splash: 0 });
const base = (id: string, k: number, out = false, extra: Record<string, unknown> = {}) =>
  ({ id, n: id.toUpperCase(), c: id.charCodeAt(0) % 8, x: 0, y: 0, hp: out ? 0 : 0.734, out, k, lv: lv(k), lost: 2, gk: 0, n_units: 5, ...extra });

describe("Bling scoreboard rows", () => {
  it("columns match the server's SCORE_COLS (bling.py) and every row has a value for each", () => {
    expect(SCORE_COLS.map(([k]) => k)).toEqual(["st", "hp", "n_units", "k", "lost", "gk", "bling"]);
    const [r] = scoreRows([base("a", 3)], "a");
    for (const [k] of SCORE_COLS) expect(r[k]).toBeDefined();
    expect(r).toMatchObject({ st: "Alive", hp: 73, n_units: 5, k: 3, lost: 2, gk: 0, bling: 4, me: true, sw: "a".charCodeAt(0) % 8 });
  });
  it("sorted by the win rule: standing Garages first, then kills; ties keep the server's order", () => {
    const rows = scoreRows([base("a", 9, true), base("b", 1), base("c", 4), base("d", 4), base("e", 0, true)]);
    expect(rows.map((r) => r.id)).toEqual(["c", "d", "b", "a", "e"]);
    expect(rows[3].st).toBe("Out");
    expect(rows[3].hp).toBe(0);
  });
  it("best values are marked like the game-over table (never Lost), and eliminated rows get the 'out' class", () => {
    const rows = scoreRows([base("a", 9), base("b", 1, true)]);
    const best = bestValues(rows, SCORE_COLS);
    const cells = rowCells(rows[0], SCORE_COLS, best);
    expect(cells[SCORE_COLS.findIndex(([k]) => k === "k")].cls).toBe("best");
    expect(cells[SCORE_COLS.findIndex(([k]) => k === "lost")].cls).toBe("");
    expect(cells[SCORE_COLS.findIndex(([k]) => k === "st")].cls).toBe("");
    expect(rowClass({ out: true })).toBe("out");
    expect(rowClass({ out: false })).toBe("");
  });
});

describe("Bling scoreboard updates (B7)", () => {
  it("a row's key changes only when something it shows changes", () => {
    const one = scoreRows([base("a", 3), base("b", 1)]);
    const k1 = one.map((r) => rowKey(r, SCORE_COLS, bestValues(one, SCORE_COLS)));
    const same = scoreRows([{ ...base("a", 3), x: 999, y: 5 }, base("b", 1)]); // positions are not on the board
    const k2 = same.map((r) => rowKey(r, SCORE_COLS, bestValues(same, SCORE_COLS)));
    expect(changedRows(k1, k2)).toEqual([]);
    const more = scoreRows([base("a", 3), base("b", 1, false, { lost: 3 })]);
    const k3 = more.map((r) => rowKey(r, SCORE_COLS, bestValues(more, SCORE_COLS)));
    expect(changedRows(k1, k3)).toEqual([1]);
    expect(changedRows([], k3)).toEqual([0, 1]);
  });
  it("at most 4 updates a second; opening the board always paints", () => {
    const t = new Throttle();
    let n = 0;
    for (let ms = 0; ms < 1000; ms += 16) if (t.due(ms)) n++;
    expect(n).toBeLessThanOrEqual(4);
    expect(t.due(1001, true)).toBe(true);
  });
  it("fixed size, sized for 8 players, fits 1280x720 under the top bar without scrolling", () => {
    const { w, h } = boardSize(SCORE_COLS);
    expect(SB.maxRows).toBe(8);
    expect(boardFits(SCORE_COLS, 1280, 720)).toBe(true);
    expect(h).toBe(2 * SB.frame + SB.title + SB.head + 8 * SB.row);
    expect(w).toBeLessThanOrEqual(1280 - 16);
    expect(boardSize(SCORE_COLS)).toEqual({ w, h }); // no player-count input: never resizes
  });
});

describe("Bling scoreboard DOM rules", () => {
  const src = readFileSync(new URL("./scoreboard.ts", import.meta.url), "utf8") as string;
  const code = src.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
  const css = readFileSync(new URL("./hud.css", import.meta.url), "utf8") as string;
  const bling = readFileSync(new URL("./bling.ts", import.meta.url), "utf8") as string;
  it("Tab is preventDefault'ed (focus never walks), key-up and window blur close it, no innerHTML", () => {
    expect(code).toMatch(/e\.key === "Tab"\) \{ e\.preventDefault\(\)/);
    expect(code).toMatch(/addEventListener\("keyup"/);
    expect(code).toMatch(/addEventListener\("blur", this\.close\)/);
    expect(code).not.toMatch(/innerHTML/);
  });
  it("is an overlay in the arcade HUD palette: bone text, dim headers, dried-blood out rows, no scrolling", () => {
    const rule = (sel: string) => css.match(new RegExp(`${sel.replace(/[.*]/g, (m) => `\\${m}`)}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
    expect(rule(".sb")).toMatch(/position: absolute/);
    expect(rule(".sb")).toMatch(/overflow: hidden/);
    expect(rule(".sb")).toMatch(/#e4dac4/);
    expect(rule(".sb")).toMatch(/--hud-stone/);
    expect(rule(".sb")).toMatch(/--hud-iron/);
    expect(css).toMatch(/\.sb th \{[^}]*#9c927e/);
    expect(css).toMatch(/\.sb tr\.out td[^{]*\{[^}]*#a8443a/);
  });
  it("Bling wires it: columns from the server, updates from each snapshot, removed on destroy", () => {
    expect(bling).toMatch(/new ScoreBoard\(/);
    expect(bling).toMatch(/board\.setCols\(s\.score_cols\)/);
    expect(bling).toMatch(/board\.update\(g\.bases, now\)/);
    expect(bling).toMatch(/board\.destroy\(\)/);
  });
});
