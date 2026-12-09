// Chonk Sticks' shop and gold, the DOM-free part (plan 2026-12-08 step 5; docs/arcade/chonk-sticks.md "Economy + shop
// numbers"). The server decides everything (range, price, cap, which slots exist, tech X2): this only turns its view
// and static data into shop items, the stall's "you're close enough" state, and the gold popups.
import type { ShopItem } from "./shopLogic";
import { SHOPS } from "./shopLogic";

export const SHOP = SHOPS["chonk-sticks"];

/** What the server sends once (Game.static): the stalls, the flat price, the cap and every level's text per stat. */
export interface ChonkStatic {
  shops: [number, number, number, number][];
  price: number; max: number;
  stats: Record<string, { label: string; levels: string[] }>;
}

/** The popover's items from the server's text: cost, level, and now -> next (or MAX). */
export function chonkShopItems(st: ChonkStatic, up: Record<string, number>): ShopItem[] {
  return SHOP.items.map(({ key, hot }) => {
    const t = st.stats[key], lv = up[key] ?? 0;
    return { key, hot, label: t?.label ?? key, level: lv, max: st.max, cost: st.price, now: t?.levels[lv], next: t?.levels[lv + 1] };
  });
}

/** Should the popover be open? It follows the stall: opens when you step up to it, closes when you walk off. A player
 *  who closed it by hand keeps it closed until they leave and come back. */
export class ShopProximity {
  private was = false;
  private dismissed = false;
  /** Returns "open" / "close" when the popover should change, else null. */
  update(near: boolean, isOpen: boolean): "open" | "close" | null {
    const entered = near && !this.was, left = !near && this.was;
    this.was = near;
    if (left) { this.dismissed = false; return isOpen ? "close" : null; }
    if (entered && !this.dismissed) return isOpen ? null : "open";
    if (!near && isOpen) return "close";
    return null;
  }
  /** The player closed it (Esc, ✕ or U) while standing at the stall. */
  dismiss() { this.dismissed = true; }
  reopen() { this.dismissed = false; }
}

/** The number keys buy while you're at the stall (1-6, the items' hot keys). */
export function hotkeySlot(key: string, near: boolean): string | null {
  if (!near) return null;
  return SHOP.items.find((i) => i.hot === key)?.key ?? null;
}

export interface Popup { text: string; color: string; big?: boolean }

/** A kill's gold popups for me (Decision 6 feedback: team share, "Comeback xN", "Bounty +N"). */
export function goldPopups(e: { tm: number; share: number; cb: number; bounty: number; kid: string }, myId?: string, myTeam?: number): Popup[] {
  if (myId == null || myTeam == null || e.tm !== myTeam) return [];
  const out: Popup[] = [{ text: `+${e.share}g team`, color: "#ffd43b" }];
  if (e.cb > 1) out.push({ text: `Comeback x${e.cb}`, color: "#ff922b" });
  if (e.kid === myId) out.push({ text: `Bounty +${e.bounty}g`, color: "#ffe066", big: e.bounty > 20 });
  return out;
}

