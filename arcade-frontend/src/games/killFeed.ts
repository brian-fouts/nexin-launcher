import { logName } from "./hudLogic";

// The short kill-feed line every arcade game writes on the HUD's message line (owner 2026-12-13: plain text in the
// HUD, never over the play area): "Ann → Hugo (bounce)", sized to the message line so nothing is cut off with "...".

/** Characters the HUD message line shows whole at its narrowest (.hud-msg is never under 200 px, a 1280 px window;
 *  13 px serif, 10 px padding a side = 180 px of text; ~7.3 px a character, capitals included). */
export const MSG_CHARS = 24;

/** "Ann → Hugo" + `tail` within MSG_CHARS, or "Hugo" + `alone` + `tail` with no killer. A stand-in's " (bot)" suffix
 *  goes (bots are marked on the board); long names are cut with "…", the longer one first. */
export function arrowLine(by: string | null | undefined, v: string, tail: string, alone: string): string {
  const clean = (n: string) => n.replace(/\s*\(bot\)$/i, "");
  let a = by ? clean(by) : "", b = clean(v);
  const room = MSG_CHARS - tail.length - (by ? 3 : alone.length);
  const cut = (n: string, k: number) => (n.length > k ? `${n.slice(0, Math.max(1, k - 1))}…` : n);
  while (a.length + b.length > room) {
    if (a.length >= b.length) a = cut(a, a.length - 1); else b = cut(b, b.length - 1);
    if (a.length <= 2 && b.length <= 2) break;
  }
  return by ? `${a} → ${b}${tail}` : `${b}${alone}${tail}`;
}

/** A name for a log line: a stand-in's " (bot)" suffix goes (bots are marked on the board), cut to 12 (hudLogic). */
export function logPlayer(n: string | null | undefined): string {
  return logName(String(n ?? "?").replace(/\s*\(bot\)$/i, ""));
}

/** The log's kill line (plan D9): "<killer> killed <victim> with <weapon>", or "<victim> <alone>" with no killer. */
export function killedLine(by: string | null | undefined, v: string, weapon: string, alone = "died"): string {
  return by ? `${logPlayer(by)} killed ${logPlayer(v)} with ${weapon}` : `${logPlayer(v)} ${alone}`;
}
