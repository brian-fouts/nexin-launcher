// Chonk Sticks' shop and gold, the DOM-free part (plan 2026-12-08 step 5; docs/arcade/chonk-sticks.md "Economy + shop
// numbers"). The server decides everything (range, price, cap, which slots exist, tech X2): this only turns its view
// and static data into shop items, the stall hit test, and the gold popups.
import type { ShopItem } from "./shopLogic";
import { SHOPS } from "./shopLogic";
import { stallPlace } from "./chonkStallLogic";

export const SHOP = SHOPS["chonk-sticks"];

/** What the server sends once (Game.static): the stalls, the flat price, the cap and every level's text per stat. */
export interface ChonkStatic {
  shops: [number, number, number, number][];
  price: number; max: number;
  stats: Record<string, { label: string; levels: string[] }>;
  /** The round trip's inputs (chonk.py static "hook"): range per hook length level, base speed and gain per level,
   *  the reference throw [x, body r, hook r] and the map width. */
  hook?: { len: number[]; sp: number; spg: number; ref: [number, number, number]; w: number };
}

/** Seconds out and back for the reference throw (mirrors chonk.py round_trip, CTO HL7): range / speed + the straight
 *  flight home / speed. The tip starts at ref x + body r and reflects between hook r and W - hook r. */
export function roundTrip(hk: NonNullable<ChonkStatic["hook"]>, lenLv: number, spLv: number): number {
  const rng = hk.len[Math.max(0, Math.min(hk.len.length - 1, lenLv))], sp = hk.sp * (1 + hk.spg * spLv);
  const [x0, r, hr] = hk.ref, lo = hr, span = hk.w - 2 * hr;
  const s = (x0 + r - lo + rng) % (2 * span), x = lo + (s <= span ? s : 2 * span - s);
  return (rng + Math.max(0, Math.abs(x - x0) - r)) / sp;
}

const tripText = (t: number) => `${t.toFixed(1)} s out and back`;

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
    return { key, hot, label: t?.label ?? key, level: lv, max: st.max, cost: st.price, now, next };
  });
}

/** A click at world point (x, y) is on the stall drawn for rect r (its whole baked frame, awning included): that
 *  click opens the shop (owner 2026-12-11: it opens only on U or a click, never by itself). */
export function onStall(x: number, y: number, r: [number, number, number, number]): boolean {
  const [fx, fy, fw, fh] = stallPlace(r);
  return x >= fx && x <= fx + fw && y >= fy && y <= fy + fh;
}

/** The number keys buy while you're at the stall (1-7, the items' hot keys). */
/** Chonk's Stop hotkey (owner 2026-12-12: "s wont work because s is bound to wasd down"): X, which no Chonk control
 *  uses (WASD/arrows walk, Space hooks, U shop, Esc closes it, 1-7 buy). */
export const CHONK_STOP_KEY = "x";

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
