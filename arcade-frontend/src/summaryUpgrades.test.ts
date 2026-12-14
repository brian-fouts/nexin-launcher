// Bling My Grunt's game-over upgrade levels (feedback 0323910d; tech BL2, BL3; art A1, A2).
import { describe, expect, it } from "vitest";
import { SHOPS } from "./games/shopLogic";
import { BEST_CLASS } from "./summaryLogic";
import { COLORS } from "./util";
import {
  FIT, NAME_W, TRACK_W, cardMaxHeight, cardWidth, colWidths, summaryHeight, swatch, trackBest, upgradeClass, upgradeCols,
  upgradesBlock, upgradesWidth, type Doc,
} from "./summaryUpgrades";

// the server's TRACKS order and full names (bling.py)
const SERVER = [["atk_speed", "Attack speed"], ["move_speed", "Move speed"], ["armor", "Armor"], ["health", "Health"],
  ["regen", "Regeneration"], ["count", "More grunts"], ["damage", "Damage"], ["splash", "Splash"]];
const KEYS = SERVER.map(([k]) => k);
/** style.css as text (node:fs without the Node types, as summaryLogic.test.ts does). */
async function styleCss(): Promise<string> {
  const fs: any = await import(/* @vite-ignore */ ["node", "fs"].join(":"));
  return fs.readFileSync(new URL("./style.css", import.meta.url), "utf8");
}
const lv = (o: Record<string, number> = {}) => ({ ...Object.fromEntries(KEYS.map((k) => [k, 0])), ...o });

/** A tiny fake DOM: records text, attributes and children, and fails on any HTML parsing. */
class Node_ {
  kids: Node_[] = []; attrs: Record<string, string> = {}; className = ""; text = "";
  constructor(public tag: string) {}
  set textContent(t: string) { this.text = t; this.kids = []; }
  get textContent(): string { return this.text + this.kids.map((k) => k.textContent).join(""); }
  set innerHTML(_: string) { throw new Error("innerHTML used"); }
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  append(...k: Node_[]) { this.kids.push(...k); }
  all(tag: string): Node_[] { return this.kids.flatMap((k) => [...(k.tag === tag ? [k] : []), ...k.all(tag)]); }
}
const doc: Doc = { createElement: (t) => new Node_(t), createTextNode: (t) => Object.assign(new Node_("#text"), { text: t }) };

function sum(players: Record<string, any>[]) {
  return { teams: [{ players: players.slice(0, 1) }, { players: players.slice(1) }], track_cols: SERVER };
}
const block = (players: Record<string, any>[]) => upgradesBlock(doc, sum(players)) as unknown as Node_;
const bodyRows = (b: Node_) => b.all("tbody")[0].all("tr");

describe("game-over upgrade levels (feedback 0323910d)", () => {
  it("columns: the shop's order and short labels, the server's full name as the title; unknown keys dropped", () => {
    const cols = upgradeCols([...SERVER, ["laser", "Laser"], "junk", [3, "x"]]);
    expect(cols.map((c) => c.key)).toEqual(SHOPS["bling-my-grunt"].items.map((i) => i.key));
    expect(cols.find((c) => c.key === "atk_speed")).toEqual({ key: "atk_speed", short: "Atk spd", title: "Attack speed" });
    for (const c of cols) expect(c.short.length).toBeLessThanOrEqual(7);
    expect(upgradeCols(SERVER.filter(([k]) => k !== "regen")).map((c) => c.key)).not.toContain("regen");
    expect(upgradeCols(undefined)).toEqual([]);
  });

  it("one row per player with a cell per track holding the real level; headers carry the tooltip", () => {
    const ps = [{ n: "A", sw: 0, lv: lv({ damage: 12, count: 3 }) }, { n: "B", sw: 1, lv: lv({ armor: 20 }) },
      { n: "C", sw: 2, bot: true, out: true, lv: lv() }];
    const b = block(ps);
    const rows = bodyRows(b);
    expect(rows).toHaveLength(3);
    for (const r of rows) expect(r.all("td")).toHaveLength(1 + 8);
    const keys = upgradeCols(SERVER).map((c) => c.key);
    expect(rows[0].all("td")[1 + keys.indexOf("damage")].textContent).toBe("12");
    expect(rows[0].all("td")[1 + keys.indexOf("count")].textContent).toBe("3");
    expect(rows[1].all("td")[1 + keys.indexOf("armor")].textContent).toBe("20");
    expect(rows[2].className).toBe("out");
    expect(rows[2].all("td")[0].textContent).toBe("C 🤖");
    const ths = b.all("th");
    expect(ths.map((t) => t.textContent)).toEqual(["Upgrades", ...SHOPS["bling-my-grunt"].items.map((i) => i.short)]);
    expect(ths.slice(1).map((t) => t.attrs.title)).toEqual(upgradeCols(SERVER).map((c) => c.title));
  });

  it("A1: every player tied for a track's top level is marked, nothing when the top level is 0", async () => {
    const ps = [{ lv: lv({ damage: 5, armor: 2 }) }, { lv: lv({ damage: 5 }) }, { lv: lv({ damage: 1, armor: 2 }) }];
    const cols = upgradeCols(SERVER);
    const best = trackBest(ps, cols);
    expect(best.damage).toBe(5);
    expect(ps.map((p) => upgradeClass(p, "damage", best))).toEqual([BEST_CLASS, BEST_CLASS, ""]);
    expect(ps.map((p) => upgradeClass(p, "armor", best))).toEqual([BEST_CLASS, "", BEST_CLASS]);
    expect(best.splash).toBe(0);
    expect(ps.map((p) => upgradeClass(p, "splash", best))).toEqual(["", "", ""]);
    // and in the DOM: the all-0 column has no mark, the tie has two
    const rows = bodyRows(block(ps));
    const col = (k: string) => 1 + cols.findIndex((c) => c.key === k);
    expect(rows.map((r) => r.all("td")[col("splash")].className)).toEqual(["", "", ""]);
    expect(rows.filter((r) => r.all("td")[col("damage")].className === BEST_CLASS)).toHaveLength(2);
    // a fallen player's top level is still marked here (the score table greys out a fallen player's best)
    const css = await styleCss();
    expect(css).toMatch(/\.summary \.upgrades tr\.out td\.best \{ color: #ffd43b; font-weight: 700; \}/);
  });

  it("A2: fixed column widths, the same with levels 0 and 20 (a 2-digit level shifts nothing)", async () => {
    const widths = (b: Node_) => b.all("col").map((c) => c.attrs.style);
    const zero = block([{ n: "A", lv: lv() }, { n: "B", lv: lv() }]);
    const twenty = block([{ n: "A", lv: lv(Object.fromEntries(KEYS.map((k) => [k, 20]))) }, { n: "B", lv: lv({ damage: 20 }) }]);
    expect(widths(zero)).toEqual(widths(twenty));
    expect(widths(zero)).toEqual(colWidths(upgradeCols(SERVER)).map((w) => `width:${w}px`));
    expect(colWidths(upgradeCols(SERVER))).toEqual([NAME_W, ...Array(8).fill(TRACK_W)]);
    const css = await styleCss();
    expect(css).toMatch(/\.summary \.upgrades table \{[^}]*table-layout: fixed/);
  });

  it("BL3: 8 players x 8 tracks fit the card at 1280x720 with no scrolling; the card box is unchanged", async () => {
    const vh = 720, vw = 1280;
    expect(cardMaxHeight(vh)).toBe(648);
    // the winner + the rest, the fallen line and a rematch line showing: still inside 90vh
    expect(summaryHeight(8, 2, { upgrades: true, fell: true, rematch: true })).toBeLessThanOrEqual(cardMaxHeight(vh));
    expect(summaryHeight(8, 1, { upgrades: true, fell: true, rematch: true })).toBeLessThanOrEqual(cardMaxHeight(vh));
    expect(upgradesWidth(8)).toBeLessThanOrEqual(cardWidth(vw) - 2 * 26);
    // the box itself: the same .card / .card.wide rules as before (no new width or max-height anywhere)
    const css = await styleCss();
    expect(css).toContain(".card { background: var(--panel); border: 1px solid var(--line); border-radius: 14px; padding: 22px 26px; width: min(640px, 94vw); max-height: 90vh;");
    expect(css).toContain(".card.wide { width: min(980px, 96vw); }");
    const dense = css.split("\n").filter((l: string) => /\.card\.dense|\.summary\.dense|\.summary \.upgrades/.test(l)).join("\n");
    expect(dense).not.toMatch(/max-height|[^-]width:\s*\d|min-height|[{ ]height:/);
    expect(FIT.td).toBeGreaterThanOrEqual(19);
  });

  it("names and labels go in as text: a player named <img src=x onerror=alert(1)> stays text", () => {
    const evil = "<img src=x onerror=alert(1)>";
    const b = block([{ n: evil, sw: 0, lv: lv() }, { n: "B", sw: 1, lv: lv() }]);
    const cell = bodyRows(b)[0].all("td")[0];
    expect(cell.textContent).toBe(evil);
    expect(cell.all("img")).toHaveLength(0);
    expect(b.all("img")).toHaveLength(0);
  });

  it("the swatch colour passes the S2 check, else the default", () => {
    expect(swatch(2)).toBe(COLORS[2]);
    expect(swatch("#abc")).toBe("#abc");
    expect(swatch("#a1b2c3d4")).toBe("#a1b2c3d4");
    expect(swatch("red;background:url(x)")).toBe(COLORS[0]);
    expect(swatch(undefined)).toBe(COLORS[0]);
    const b = block([{ n: "A", sw: "x;y", lv: lv() }, { n: "B", sw: 1, lv: lv() }]);
    expect(b.all("i")[0].attrs.style).toBe(`background:${COLORS[0]}`);
  });

  it("bad levels show 0 (only ints 0..99 from the server)", () => {
    const b = block([{ n: "A", lv: { damage: "9", armor: -1, health: 1.5, regen: 1e9 } }, { n: "B", lv: null }]);
    for (const r of bodyRows(b)) for (const td of r.all("td").slice(1)) expect(td.textContent).toBe("0");
  });
});
