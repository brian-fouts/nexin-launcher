// Emotes and teases in the HUD (feedback d5d6408b): incoming ones become a line in the top bar's message slot, the
// tease sound is a cycling tile in the bottom bar. Pure helpers, no DOM.
import { EMOTE_ICONS, TEASE_ICONS } from "../audio/sounds";

export type Menus = { teases: Record<string, string>; emotes: Record<string, string> };
/** One incoming emote or tease, waiting to show in the message line (one per sender, newest last). */
export type Reaction = { from: string; color: string; icon: string; label: string; at: number };

export const MAX_REACTIONS = 8; // HQ6 / D5: pending reactions kept at most
export const REACTION_SECONDS = 3;
export const DEFAULT_COLOR = "#f4eef2";

/** S2: a sender colour reaches the DOM only as a plain hex colour. */
export function safeColor(c: unknown): string {
  return typeof c === "string" && /^#[0-9a-fA-F]{3,8}$/.test(c) ? c : DEFAULT_COLOR;
}

/** HQ6: icon and label come from our own menu by id; an unknown id is dropped (null). */
export function reactionFor(kind: "emote" | "tease", id: unknown, from: unknown, color: unknown, menus: Menus | null | undefined,
  at: number): Reaction | null {
  if (typeof id !== "string" || typeof from !== "string" || !from) return null;
  const menu = kind === "emote" ? menus?.emotes : menus?.teases;
  const icons = kind === "emote" ? EMOTE_ICONS : TEASE_ICONS;
  if (!menu || !Object.prototype.hasOwnProperty.call(menu, id) || !Object.prototype.hasOwnProperty.call(icons, id)) return null;
  return { from, color: safeColor(color), icon: icons[id], label: menu[id], at };
}

/** A burst from one sender replaces their entry in place; a new sender is added; at most MAX_REACTIONS wait. */
export function addReaction(list: Reaction[], r: Reaction): Reaction[] {
  const i = list.findIndex((x) => x.from === r.from);
  if (i >= 0) return list.map((x, j) => (j === i ? r : x));
  return [...list, r].slice(-MAX_REACTIONS);
}

// HQ7: the tease sound picked on the tile, one versioned key, checked against the menu.
export const TEASE_KEY = "holdem.teaseSound.v1";
const DEFAULT_TEASE = "crickets";

export function teaseSound(stored: string | null, teases: Record<string, string>): string {
  const ids = Object.keys(teases).filter((id) => id in TEASE_ICONS);
  if (stored && ids.includes(stored)) return stored;
  return ids.includes(DEFAULT_TEASE) ? DEFAULT_TEASE : ids[0] ?? DEFAULT_TEASE;
}

/** The next sound when the tile is clicked (wraps around). */
export function nextTease(current: string, teases: Record<string, string>): string {
  const ids = Object.keys(teases).filter((id) => id in TEASE_ICONS);
  if (!ids.length) return current;
  return ids[(ids.indexOf(current) + 1) % ids.length];
}

export function loadTease(teases: Record<string, string>): string {
  let v: string | null = null;
  try { v = localStorage.getItem(TEASE_KEY); } catch { /* private mode */ }
  return teaseSound(v, teases);
}

export function saveTease(id: string): void {
  try { localStorage.setItem(TEASE_KEY, id); } catch { /* private mode */ }
}
