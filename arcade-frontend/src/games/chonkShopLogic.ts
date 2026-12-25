// Chonk Sticks' shop and gold, the DOM-free part (plan 2026-12-08 step 5; docs/arcade/chonk-sticks.md "Economy + shop
// numbers"). The server decides everything (range, price, cap, which slots exist, tech X2): this only turns its view
// and static data into shop items, the stall hit test, and the gold popups.
import type { ShopItem } from "./shopLogic";
import { SHOPS } from "./shopLogic";
import { stallPlace } from "./chonkStallLogic";

export const SHOP = SHOPS["chonk-sticks"];

/** What the server sends once (Game.static): the stalls, the price of each level, the cap and every level's text per stat. */
export interface ChonkStatic {
  shops: [number, number, number, number][];
  slots?: number; items_v?: string | number; // inventory (C36): the slot count and the item catalog's version
  price: number; max: number; prices?: number[]; // prices[lv]: gold for the next level at level lv
  stats: Record<string, { label: string; levels: string[] }>;
  hook?: { len: number[]; sp: number[]; w: number }; // hook length and speed per level (round_trip's inputs)
}

/** Seconds out and back (mirrors chonk.py round_trip): 2 x range / speed at the two levels. Chain paid out by
 *  walking adds its length / speed on top ("+ chain you walk"). */
export function roundTrip(hk: NonNullable<ChonkStatic["hook"]>, lenLv: number, spLv: number): number {
  const at = (a: number[], lv: number) => a[Math.max(0, Math.min(a.length - 1, lv))];
  return 2 * at(hk.len, lenLv) / at(hk.sp, spLv); // chain model: the tip retraces its path (speed and length brief)
}

const tripText = (t: number) => `${t.toFixed(1)} s out and back + chain you walk`;

/** The popover's items from the server's text: cost, level, and now -> next (or MAX). Hook length and hook speed add
 *  the round trip at your other level (curve brief: the length vs speed choice reads before you buy). */
export function chonkShopItems(st: ChonkStatic, up: Record<string, number>): ShopItem[] {
  const hk = st.hook, len = up.hook_length ?? 0, sp = up.hook_speed ?? 0;
  return SHOP.items.map(({ key, hot }) => {
    const t = st.stats[key], lv = up[key] ?? 0;
    let now = t?.levels[lv], next = t?.levels[lv + 1];
    if (hk && (key === "hook_length" || key === "hook_speed")) {
      const trip = (l: number) => key === "hook_length" ? roundTrip(hk, l, sp) : roundTrip(hk, len, l);
      if (now !== undefined) now = `${now}, ${tripText(trip(lv))}`;
      if (next !== undefined) next = `${next}, ${tripText(trip(lv + 1))}`;
    }
    return { key, hot, label: t?.label ?? key, level: lv, max: st.max, cost: st.prices?.[lv] ?? st.price, now, next };
  });
}

/** A click at world point (x, y) is on the stall drawn for rect r (its whole baked frame, awning included): that
 *  click opens the shop (owner 2026-12-11: it opens only on U or a click, never by itself). */
export function onStall(x: number, y: number, r: [number, number, number, number]): boolean {
  const [fx, fy, fw, fh] = stallPlace(r);
  return x >= fx && x <= fx + fw && y >= fy && y <= fy + fh;
}

/** The number keys buy while you're at the stall (1-7, the items' hot keys). */
/** Chonk's Stop hotkey (owner 2026-12-12: "s wont work because s is bound to wasd down"): R, which no Chonk control
 *  uses (WASD/arrows walk, Space hooks, U shop, Esc closes it, 1-7 buy, Q E F C X Z items). It was X until feedback
 *  94dd9664 gave X to the Grappling hook. */
export const CHONK_STOP_KEY = "r";

export function hotkeySlot(key: string, near: boolean): string | null {
  if (!near) return null;
  return SHOP.items.find((i) => i.hot === key)?.key ?? null;
}

/** Half-length (world u) of the tick at the aim line's end, the hook's reach (step 5 cue). Step 6: it grows with the
 *  bought hook length level (7 at level 0, 14 at 20), so buying range visibly changes the cue, not only its place. */
export const REACH_TICK = 7, REACH_TICK_GAIN = 0.35;
export const reachTick = (hookLengthLevel: number) => REACH_TICK + REACH_TICK_GAIN * Math.max(0, Math.min(20, hookLengthLevel));

export interface Popup { text: string; color: string; big?: boolean }

/** A kill's gold popups for me (Decision 6 feedback: team share, "Comeback xN", "Bounty +N"). */
export function goldPopups(e: { tm: number; share: number; cb: number; bounty: number; kid: string }, myId?: string, myTeam?: number): Popup[] {
  if (myId == null || myTeam == null || e.tm !== myTeam) return [];
  const out: Popup[] = [{ text: `+${e.share}g team`, color: "#ffd43b" }];
  if (e.cb > 1) out.push({ text: `Comeback x${e.cb}`, color: "#ff922b" });
  if (e.kid === myId) out.push({ text: `Bounty +${e.bounty}g`, color: "#ffe066", big: e.bounty > 20 });
  return out;
}


/** Where the "Respawning in…" countdown goes (screen px): the middle, or just above the open shop popover so the
 *  popover never covers it (owner 2026-12-11: you can shop while dead). */
export function respawnY(h: number, bottom: number, shopH: number): number {
  return shopH > 0 ? Math.min(h / 2, h - bottom - shopH - 24) : h / 2;
}

// ------------------------------------------------------------------------------------------------ items (step 8)
/** One item of the server's catalog (chonk.py ITEM_CATALOG, sent on {act: "items"}, cached by `items_v`). */
export interface ItemInfo { name: string; kind: "consumable" | "permanent"; price: number; charges: number; cap: number; cd: number; text: string }
export type ItemCatalog = Record<string, ItemInfo>;
/** A slot of `me.inv` (C36): [item, charges, cd_tenths] (Land mines + the next refill's tenths), or 0 = empty. */
export type InvRow = [string, number, number] | [string, number, number, number] | 0;

/** The Items group's keys, in popover order (shopLogic SHOPS["chonk-sticks"].groups). */
export const ITEM_KEYS = (SHOP.groups ?? [])[0]?.items.map((i) => i.key) ?? [];
/** C34 mirrored for the tooltip and the Sell chip: floor(SELL_BACK x price x charges left / charges), a permanent
 *  SELL_BACK x price (the server's number is the one paid). */
export const SELL_BACK = 0.5;
export const sellValue = (it: ItemInfo, n: number) =>
  Math.floor(SELL_BACK * it.price * (it.kind === "consumable" ? n / Math.max(1, it.charges) : 1));

/** The Items group's cells from the catalog and my slots: price, owned count, why it can't be bought (a permanent you
 *  have, a full stack, no free slot = "Inventory full", the shop cell's disabled state), and its sell value while owned
 *  (sold from the popover, only where you can shop: the server checks). */
export function chonkItemShopItems(cat: ItemCatalog | null, inv: InvRow[]): ShopItem[] {
  const free = inv.some((r) => r === 0);
  return ITEM_KEYS.map((key) => {
    const it = cat?.[key];
    if (!it) return { key, label: key, level: 0, max: 1, cost: 0, item: true, full: true, fullText: "Loading" };
    const row = inv.find((r): r is Exclude<InvRow, 0> => r !== 0 && r[0] === key);
    const n = row ? row[1] : 0, perm = it.kind === "permanent";
    const full = row ? perm || n + it.charges > it.cap : !free;
    const fullText = !full ? undefined : row ? (perm ? "Yours" : `Stack full (${it.cap})`) : "Inventory full";
    const extra = perm ? ["permanent"] : [`${it.charges} charge${it.charges === 1 ? "" : "s"} a buy, up to ${it.cap}`];
    if (row) extra.push(`sells for ${sellValue(it, n)}g`);
    return { key, label: it.name, level: 0, max: 1, cost: it.price, item: true, about: it.text, extra, full, fullText,
      badge: row ? (perm ? "owned" : `x${n}`) : undefined, sell: row ? sellValue(it, n) : undefined };
  });
}

/** How often a client with no item catalog asks the server again (verifier 2026-12-20: one ask, sent while the match
 *  was loading, was dropped and the shop stayed "Loading" for the whole match). */
export const CATALOG_RETRY_MS = 1500;

/** When to ask for the item catalog ({act: "items"}): never once it's here; while it's missing, at once, then every
 *  CATALOG_RETRY_MS, and at once whenever the shop opens (`force`). */
export class CatalogAsk {
  private last = -Infinity;
  due(missing: boolean, now: number, force = false): boolean {
    if (!missing || (!force && now - this.last < CATALOG_RETRY_MS)) return false;
    this.last = now;
    return true;
  }
}
