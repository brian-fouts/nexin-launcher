// Castle Squabble building levels (owner 2026-12-11: "all placed buildings should be upgradable. lets say up to level
// 10 ... every time we upgrade a building, the monsters it produces should show that they are upgraded somehow. the easy
// solution is probably to just make them bigger ... the towers should also look upgraded ... they must still sit in the
// same square without bleeding into neighboring squares"). castle.py has the rules (MAX_LEVEL, UPGRADE_FRAC,
// LEVEL_STEP); this is how a level looks and reads. Pure (tested).
import type { Selection } from "./hudLogic";
import type { ShopDef, ShopItem } from "./shopLogic";

/** castle.py MAX_LEVEL / UPGRADE_FRAC / LEVEL_STEP (the server sends them in static `upgrade`; these stand in). */
export const MAX_LEVEL = 10;
export type UpgradeSpec = { max: number; frac: number; step: number; cost: Record<string, number>;
  /** per kind (castle.py level_step, plan step 3b: towers and shrines 0.25, spawners and Banks 0.5); `step` is the old single one */
  steps?: Record<string, number> };

/** The level step of `kind`: the server's per-kind one, else the single one, else 0.5. */
export const stepFor = (up: UpgradeSpec | undefined, kind: string) => up?.steps?.[kind] ?? up?.step ?? 0.5;

/** A multiplier as the HUD shows it: x1.0, x1.5, x3.25 (two decimals only when needed). */
const fmtMult = (v: number) => `x${v.toFixed(2).replace(/(\.\d)0$/, "$1")}`;

/** The shrine's per-level line (plan step 3b): its heal steps by its own step, and two shrines' heals don't add up. */
export const shrineLine = (step: number) => `+${Math.round(step * 100)}% a level; shrines don't stack`;

export const clampLevel = (lvl: number | undefined, max = MAX_LEVEL) => Math.min(max, Math.max(1, Math.round(lvl ?? 1)));

// (a monster's size and look per level: castleUnitTier.ts)

/** hp and damage at `lvl` in level-1 units (castle.py level_mult). */
export const levelMult = (lvl: number, step = 0.5) => 1 + step * (clampLevel(lvl) - 1);

/** The building row's level (castle.py view `b`: index 8, sent only past 1, or with a sell value). */
export const rowLevel = (r: readonly unknown[]) => clampLevel(r[8] as number | undefined);

/** What selling your building pays (castle.py view `b` index 9, half of everything paid; feedback 2026-12-19 step 4,
 *  owner 73499033). Absent for Banks (they can't be sold) and for others' buildings: undefined. */
export const rowSell = (r: readonly unknown[]): number | undefined => (r[7] && typeof r[9] === "number" ? r[9] : undefined);

/** How long a refused sell's reason stays in the HUD hint row (CQ6: the hint slot, never over the play area). */
export const NOTICE_MS = 3000;

/** The hint row's text: a fresh notice (a refused sell) wins over the game's usual hint until NOTICE_MS passed. */
export function hintWithNotice(base: string, notice: { text: string; t: number } | null, now: number): string {
  return notice && now - notice.t < NOTICE_MS ? notice.text : base;
}

/** A building's income at `lvl` (castle.py level_income: its base income x the gold in it over its base cost). */
export const levelIncome = (income: number, lvl: number, frac = 0.4) => Math.floor(income * (1 + frac * (clampLevel(lvl) - 1)) + 0.5);

/** A building of `kind` you own, picked on the map: what it is at its level, what the next level costs and does. */
export function upgradeInfo(b: { label: string; income: number; unit: string | null }, kind: string, lvl: number, gold: number,
  up: UpgradeSpec | undefined): Selection {
  const max = up?.max ?? MAX_LEVEL, step = stepFor(up, kind), frac = up?.frac ?? 0.4, L = clampLevel(lvl, max);
  const title = `${b.label} · level ${L}/${max}`;
  const what = b.unit ? "units' hp & damage" : kind === "tower" ? "arrows & hp" : kind === "shrine" ? "healing & hp" : "hp";
  const m = (l: number) => fmtMult(levelMult(l, step));
  const rows: [string, string][] = [["Strength", `${m(L)} ${what}`]];
  if (kind === "shrine") rows.push(["Per level", shrineLine(step)]);
  if (b.income) rows.push(["Income", `+${levelIncome(b.income, L, frac)} / 10s`]);
  const sell = kind === "bank" ? " · Banks can't be sold" : " · Sell in the popover or shift-click";
  if (L >= max) return { title, rows, hint: `fully upgraded${sell}` };
  const cost = up?.cost?.[kind] ?? 0;
  rows.push(["Next level", `${cost}g: ${m(L + 1)}${b.income ? `, +${levelIncome(b.income, L + 1, frac)} income` : ""}`]);
  return { title, rows, hint: (gold >= cost ? "upgrade it in the popover (U)" : `need ${cost - gold}g more`) + sell };
}

/** Someone else's building, picked on the map (owner 2026-12-12: "when you select a tower, it should tell you what
 *  level it is. each tower is leveled individually"): its own level and strength, nothing to buy. */
export function otherInfo(b: { label: string; income: number; unit: string | null }, kind: string, lvl: number, ally: boolean,
  up: UpgradeSpec | undefined): Selection {
  const max = up?.max ?? MAX_LEVEL, step = stepFor(up, kind), L = clampLevel(lvl, max);
  const rows: [string, string][] = [["Strength", strength(b, kind, L, step)]];
  if (kind === "shrine") rows.push(["Per level", shrineLine(step)]);
  return { title: `${ally ? "Ally" : "Enemy"} ${b.label} · level ${L}/${max}`, rows,
    hint: "each building has its own level" };
}

type Spec = { label: string; income: number; unit: string | null };
const strength = (b: Spec, kind: string, l: number, step: number) =>
  `${fmtMult(levelMult(l, step))} ${b.unit ? "units' hp & damage" : kind === "tower" ? "arrows & hp" : kind === "shrine" ? "healing & hp" : "hp"}`;

/** The upgrade popover (memory "shop is a popover": you buy in it, never on the command bar): opened by clicking one
 *  of your buildings or U over it. Two items: this building, and every one of yours of its kind. */
export const UPGRADE_SHOP: ShopDef = { title: "Upgrade", key: "u", items: [{ key: "one", placeholder: "⬆" }, { key: "all", placeholder: "⏫" }] };

/** The popover's items for your building of `kind` at `lvl`; `levels` = the levels of all your buildings of that kind.
 *  `sell` = what selling this building pays (rowSell): its tile then offers "Sell <n>g" (not for Banks: undefined). */
export function upgradeItems(b: Spec, kind: string, lvl: number, levels: number[], up: UpgradeSpec | undefined,
  sell?: number): ShopItem[] {
  const max = up?.max ?? MAX_LEVEL, step = stepFor(up, kind), frac = up?.frac ?? 0.4, cost = up?.cost?.[kind] ?? 0;
  const L = clampLevel(lvl, max);
  const inc = (l: number) => (b.income ? `, +${levelIncome(b.income, l, frac)} income` : "");
  const one: ShopItem = { key: "one", label: b.label, level: L, max, cost,
    now: strength(b, kind, L, step) + inc(L), next: L < max ? strength(b, kind, L + 1, step) + inc(L + 1) : undefined,
    ...(kind === "shrine" ? { about: shrineLine(step) } : {}), ...(sell !== undefined ? { sell } : {}) };
  const below = levels.filter((l) => clampLevel(l, max) < max).length;
  const all: ShopItem = below
    ? { key: "all", label: `+1 level to each ${b.label} (${levels.length})`, level: 0, max, cost: cost * below, badge: `x${below}`,
      about: `each one rises from its own level (${below} below level ${max})` }
    : { key: "all", label: `+1 level to each ${b.label} (${levels.length})`, level: max, max, cost: 0 };
  return [one, all];
}

/** Which of your buildings "all" upgrades, lowest level first, as many as `gold` pays for (ids). */
export function upgradeAllIds(rows: readonly (readonly unknown[])[], kind: string, gold: number, up: UpgradeSpec | undefined): number[] {
  const max = up?.max ?? MAX_LEVEL, cost = up?.cost?.[kind] ?? 0;
  const mine = rows.filter((r) => r[7] && r[1] === kind && rowLevel(r) < max).sort((a, b) => rowLevel(a) - rowLevel(b) || (a[0] as number) - (b[0] as number));
  const n = cost > 0 ? Math.min(mine.length, Math.floor(gold / cost)) : mine.length;
  return mine.slice(0, n).map((r) => r[0] as number);
}
