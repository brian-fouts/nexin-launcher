// Bling My Grunt's game-over upgrade block (feedback 0323910d, docs/arcade/bling-my-grunt.md "Player feedback
// 0323910d"; tech BL2, BL3; art A1, A2): one row per player under the score table, each player's level in every
// upgrade track. Headers are the shop's short labels (full name as the title tooltip), columns have fixed widths,
// the top level of each track is marked with the summary's "best" class (every tied player; nothing when it is 0).
// Text only via textContent / text nodes; the swatch colour is checked (S2).
import { COLORS, color } from "./util";
import { SHOPS } from "./games/shopLogic";
import { BEST_CLASS } from "./summaryLogic";

export interface UpgradeCol { key: string; short: string; title: string }

/** The block's columns: the client's shop order and short labels, by key; keys the server sends that the shop doesn't
 *  know are dropped, and a shop key the server didn't send is left out. The title is the server's full name. */
export function upgradeCols(trackCols: unknown, game = "bling-my-grunt"): UpgradeCol[] {
  const sent = new Map<string, string>();
  if (Array.isArray(trackCols)) for (const c of trackCols) {
    if (Array.isArray(c) && typeof c[0] === "string") sent.set(c[0], typeof c[1] === "string" ? c[1] : c[0]);
  }
  return (SHOPS[game]?.items ?? []).filter((i) => sent.has(i.key))
    .map((i) => ({ key: i.key, short: i.short ?? sent.get(i.key)!, title: sent.get(i.key)! }));
}

/** A player's level in a track: an int 0..99, anything else 0. */
export function level(p: Record<string, any>, key: string): number {
  const v = p?.lv?.[key];
  return Number.isInteger(v) && v >= 0 && v < 100 ? v : 0;
}

/** Each track's top level over every player; 0 = nobody bought it (A1: then nothing is marked). */
export function trackBest(players: Record<string, any>[], cols: UpgradeCol[]): Record<string, number> {
  return Object.fromEntries(cols.map((c) => [c.key, Math.max(0, ...players.map((p) => level(p, c.key)))]));
}

/** A cell's class: "best" for every player tied at a track's top level, never when that level is 0 (A1). */
export function upgradeClass(p: Record<string, any>, key: string, best: Record<string, number>): string {
  return best[key] > 0 && level(p, key) === best[key] ? BEST_CLASS : "";
}

/** The swatch colour (S2): a hex colour string, or a palette index, else the default. */
export function swatch(sw: unknown): string {
  if (typeof sw === "string" && /^#[0-9a-fA-F]{3,8}$/.test(sw)) return sw;
  if (typeof sw === "number" && Number.isInteger(sw)) return color(sw);
  return COLORS[0];
}

/** Fixed column widths in px (A2: a 2-digit level never shifts a column): the name, then every track. */
export const NAME_W = 210, TRACK_W = 88;
export const colWidths = (cols: UpgradeCol[]) => [NAME_W, ...cols.map(() => TRACK_W)];

// ------------------------------------------------------------------------------------------- fit (BL3)
/** The game-over card's box at a window of h px: .card max-height 90vh (style.css), width min(980px, 96vw); the
 *  upgrades never change it. Heights in px of the dense Bling card (style.css .card.dense, .summary.dense), each with
 *  its collapsed top margin, measured in Chrome at 1280x720 (8 players: 605 px, 633 px with the rematch line) and
 *  rounded up: card padding, h1, the result line, the "who took your Garage" line, a team heading, a header row, a
 *  player row, the gap above the upgrades, the rematch line, the button row. */
export const FIT = { pad: 28, h1: 47, result: 35, fell: 28, h2: 30, th: 18, td: 19, upGap: 8, rematch: 28, buttons: 53 };
export function summaryHeight(nPlayers: number, nTeams: number, o: { upgrades?: boolean; fell?: boolean; rematch?: boolean } = {}): number {
  const F = FIT;
  let h = F.pad + F.h1 + F.result + (o.fell ? F.fell : 0) + nTeams * (F.h2 + F.th) + nPlayers * F.td + F.buttons;
  if (o.upgrades) h += F.upGap + F.th + nPlayers * F.td;
  return h + (o.rematch ? F.rematch : 0);
}
export const cardMaxHeight = (vh: number) => Math.floor(0.9 * vh);
export const cardWidth = (vw: number) => Math.min(980, Math.floor(0.96 * vw));
/** The table's width: the name and the eight tracks, inside the card's padding (26 px a side). */
export const upgradesWidth = (cols: number) => NAME_W + cols * TRACK_W;

// ------------------------------------------------------------------------------------------- DOM
/** The DOM the builder needs (document, or a fake in the tests). */
export interface Doc { createElement(tag: string): any; createTextNode(text: string): any }

/** The upgrades block: a fixed-layout table, one row per player in the summary's order. */
export function upgradesBlock(doc: Doc, sum: { teams: { players: Record<string, any>[] }[]; track_cols?: unknown }) {
  const cols = upgradeCols(sum.track_cols);
  const players = sum.teams.flatMap((t) => t.players);
  const best = trackBest(players, cols);
  const mk = (tag: string, cls = "", text?: string) => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const wrap = mk("div", "upgrades"); // no heading of its own: the name column's header says "Upgrades" (BL3 height)
  const table = mk("table");
  const group = mk("colgroup");
  for (const w of colWidths(cols)) { const c = mk("col"); c.setAttribute("style", `width:${w}px`); group.append(c); }
  const head = mk("tr");
  head.append(mk("th", "", "Upgrades"));
  for (const c of cols) { const th = mk("th", "", c.short); th.setAttribute("title", c.title); head.append(th); }
  const thead = mk("thead"); thead.append(head);
  const tbody = mk("tbody");
  for (const p of players) {
    const tr = mk("tr", p.out ? "out" : "");
    const name = mk("td");
    const sw = mk("i", "sw"); sw.setAttribute("style", `background:${swatch(p.sw)}`);
    name.append(sw, doc.createTextNode(String(p.n ?? "") + (p.bot ? " 🤖" : "")));
    tr.append(name);
    for (const c of cols) tr.append(mk("td", upgradeClass(p, c.key, best), String(level(p, c.key))));
    tbody.append(tr);
  }
  table.append(group, thead, tbody);
  wrap.append(table);
  return wrap;
}
