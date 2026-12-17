// Chonk Sticks' inventory bar, the DOM-free part (plan step 8, docs/arcade/chonk-sticks.md; tech C33, C36, C42): the
// six slot keys, each slot tile's look from `me.inv` and the item catalog, and Giant's Arm's two targets. The server
// decides every use (range, side, cooldown, charges: tech X2); this only picks the slot and the cursor.
import type { InvRow, ItemCatalog } from "./chonkShopLogic";

/** The slots' keys by physical position (e.code): Q E R F G C on QWERTY. */
export const SLOT_CODES = ["KeyQ", "KeyE", "KeyR", "KeyF", "KeyG", "KeyC"] as const;
export const SLOT_HOT = ["Q", "E", "R", "F", "G", "C"] as const;
/** The bottom panel's tiles: a 5 x 2 grid of 70 px tiles at every width, so the board fits beside the log (art ruling
 *  2026-12-17, docs/art/arcade-hud.md "Chonk Sticks"); Stop opens the second row. */
export const CHONK_GRID = { cols: 5, rows: 2, tile: 70 }, CHONK_STOP_AT = 5;
/** Tile labels for item names too wide for a 70 px tile (art ruling 2026-12-17: the full name stays in the shop and
 *  the details). */
export const SHORT_LABEL: Record<string, string> = { "Grappling hook": "Grapple", Bloodletter: "Bleed" };
export const tileLabel = (name: string) => SHORT_LABEL[name] ?? name;
/** Keys a slot never takes, whatever the layout: walking (WASD, arrows), Space (hook), U (shop), X (Stop), Esc. The
 *  game's walking reads e.key, so on AZERTY the physical Q key ("a") walks left and must not also cast slot 1. */
const RESERVED = new Set(["w", "a", "s", "d", "u", "x", " ", "escape", "arrowup", "arrowdown", "arrowleft", "arrowright"]);

export interface KeyLike { code?: string; key?: string; repeat?: boolean; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean }

/** Which slot (0-5) a keydown casts, or null. By physical key (e.code), else by the letter on the key (e.key, so the key
 *  labelled Q casts slot 1 on AZERTY too); never a reserved key, never a held key's repeat, never with a modifier. */
export function slotKey(e: KeyLike): number | null {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return null;
  const k = (e.key ?? "").toLowerCase();
  if (RESERVED.has(k)) return null;
  const i = SLOT_CODES.indexOf((e.code ?? "") as (typeof SLOT_CODES)[number]);
  if (i >= 0) return i;
  const j = SLOT_HOT.findIndex((h) => h.toLowerCase() === k);
  return j >= 0 ? j : null;
}
/** The same slot for a keyup (Giant's Arm casts on release): repeat and modifiers don't matter there. */
export const slotKeyUp = (e: KeyLike) => slotKey({ code: e.code, key: e.key });

/** Items with nothing to cast: always on (aged-brass rim, no glow, no cooldown). */
export const PASSIVE = new Set(["backhook", "bouncy"]);
/** Items cast in two steps while the key is held: grab, then the landing target (released = thrown). */
export const HOLD_CAST = new Set(["arm"]);

/** One slot tile's look: written to the bar only when it changes (C42). */
export interface SlotLook {
  item: string | null;
  label: string; desc: string;
  cost: string; // top-right: charges (11 px tabular-nums), mines left 0-3, or ""
  cool: number; // 0..1 the dark radial sweep (cooldown / recast)
  fill?: number; // 0..1 Land mines' refill strip while one comes back
  dim: boolean; // nothing to cast (no mines left)
  passive: boolean; empty: boolean;
}

/** Tracks each slot's longest timer since it was last ready (the sweep's full turn: recasts and refills vary). */
export class SlotLooks {
  private coolMax: number[] = [];
  private fillMax: number[] = [];
  looks(inv: InvRow[], cat: ItemCatalog | null): SlotLook[] {
    return SLOT_HOT.map((hot, i) => {
      const r = inv[i] ?? 0;
      if (r === 0) {
        this.coolMax[i] = 0; this.fillMax[i] = 0;
        return { item: null, label: "Empty", desc: `Empty slot (${hot}): buy items in the shop`, cost: "", cool: 0, dim: false, passive: false, empty: true };
      }
      const [item, n, cdT] = r;
      const it = cat?.[item];
      const name = it?.name ?? item;
      const passive = PASSIVE.has(item);
      const cd = cdT / 10;
      this.coolMax[i] = cd > 0 ? Math.max(this.coolMax[i] ?? 0, cd, it?.cd ?? 0) : 0;
      const cool = cd > 0 ? Math.min(1, cd / this.coolMax[i]) : 0;
      const refill = (r.length > 3 ? (r as [string, number, number, number])[3] : 0) / 10;
      this.fillMax[i] = refill > 0 ? Math.max(this.fillMax[i] ?? 0, refill) : 0;
      const mines = item === "mines";
      const counted = mines || it?.kind === "consumable";
      const how = passive ? "always on" : HOLD_CAST.has(item) ? `hold ${hot}: grab the chonk nearest the mouse, release over where it lands`
        : `${hot} or click: at the mouse`;
      return {
        item, label: tileLabel(name), desc: `${it?.text ?? name} (${how})`,
        cost: counted ? String(n) : "", cool: passive ? 0 : cool,
        fill: mines && refill > 0 ? 1 - refill / this.fillMax[i] : undefined,
        dim: mines && n <= 0, passive, empty: false,
      };
    });
  }
}

// ------------------------------------------------------------------------------------------------ Giant's Arm
/** chonk.py ITEMS["arm"]["params"] grab (body edge to body edge) and throw (centre to centre): the preview only. */
export const ARM_GRAB = 100, ARM_THROW = 650;
export interface Body { id: string; x: number; y: number; r: number; tm?: number; sh?: number }

/** The chonk the Arm grabs: nearest the cursor among those within ARM_GRAB of me (no shielded enemy), as the server. */
export function armGrab(me: Body, chonks: Body[], cx: number, cy: number): Body | null {
  let best: Body | null = null, bd = Infinity;
  for (const o of chonks) {
    if (o.id === me.id || Math.hypot(o.x - me.x, o.y - me.y) - me.r - o.r > ARM_GRAB) continue;
    if (o.tm !== me.tm && (o.sh ?? 0) > 0) continue;
    const d = Math.hypot(o.x - cx, o.y - cy);
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}

/** Where it lands: the chonk nearest the cursor within ARM_THROW of me, not the grabbed one. */
export function armLanding(me: Body, grabbed: string, chonks: Body[], cx: number, cy: number): Body | null {
  let best: Body | null = null, bd = Infinity;
  for (const o of chonks) {
    if (o.id === me.id || o.id === grabbed || Math.hypot(o.x - me.x, o.y - me.y) > ARM_THROW) continue;
    const d = Math.hypot(o.x - cx, o.y - cy);
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}

/** "Flare: revealed N chonks" (G6): the HUD message line for the thrower's team, never over the play view. */
export const flareText = (n: number) => `Flare: revealed ${n} chonk${n === 1 ? "" : "s"}`;
