import { BASE_R, headAbove } from "./chonkOrcsLogic";

// Chonk Sticks round 2 step 7: headshot (docs/arcade/chonk-sticks.md "Headshot brief"). A dragged chonk hit by an
// enemy's outgoing hook dies at once. The fx text is big system serif in its own colour (distinct from
// BLOCKED cyan, SAVED green; no emoji on HEADSHOT), the toast names both throwers when the first hook was
// a teammate's, and a one-time tip teaches the classic move the first time it's possible.

/** HEADSHOT's colour: a pale violet, readable over blood with the fx text's black outline. */
export const HEADSHOT_COLOR = "#e599f7";
/** The system serif stack for HEADSHOT (drawFx `serif`). */
export const SERIF = "Georgia, 'Times New Roman', serif";
export const HEADSHOT_TEXT = "HEADSHOT";
export const HEADSHOT_PX = 30;

/** Where HEADSHOT's fx sits (fix round 2: centred on the victim it hid the body and its die clip): over the orc's head
 *  (headAbove: one orc-height on the tilted screen), so drawFx's text, drawn 20 above that and drifting up, never
 *  covers the body. r: the victim's radius (last seen), BASE_R when unknown. */
export function headshotTextY(y: number, r: number | undefined): number {
  return y - headAbove(r ?? BASE_R);
}

/** "O2 + O1 HEADSHOT V" (O1 = the teammate who was dragging V), or "O2 HEADSHOT V". */
export function headshotToast(e: { by: string; v: string; with?: string }): string {
  return `${e.with ? `${e.by} + ${e.with}` : e.by} HEADSHOT ${e.v}`;
}

/** Server death tips that already name the killer (fb 2026-12-19 b step 12: the double-snack catch). */
export const NAMED_TIPS = ["Headshot by", "Bled out by", "Double-snack catch by"];

/** The victim's kill toast: the server's headshot tip already names the thrower ("Headshot by O2: ..."). */
export function victimToast(e: { by: string; tip?: string }): string {
  if (NAMED_TIPS.some((p) => e.tip?.startsWith(p))) return e.tip!; // (they name the killer)
  return e.tip ? `${e.by} got you. ${e.tip}` : `${e.by} got you`;
}

/** My toast for a kill event, by its `how` (headshot tuning brief): the killer, the headshot's first-hook teammate
 *  (`aid`: an assist, no gold) or the victim; null when I'm none of them. */
export function killToast(e: { kid: string; vid: string; aid?: string; how?: string; by: string; v: string; tip?: string },
  myId: string | undefined): { text: string; color: string } | null {
  if (!myId) return null;
  if (e.kid === myId) {
    const text = e.how === "headshot" ? `HEADSHOT on ${e.v}! Chonk level up`
      : e.how === "bleed" ? `${e.v} bled out! Chonk level up` // Bloodletter (feedback 2026-12-17 D5): "bled out"
      : `You chomped ${e.v}! Chonk level up`;
    return { text, color: e.how === "headshot" ? HEADSHOT_COLOR : "#ffd43b" };
  }
  if (e.aid === myId) return { text: `Headshot assist on ${e.v}`, color: HEADSHOT_COLOR };
  if (e.vid === myId) return { text: victimToast(e), color: "#ff8787" };
  return null;
}

export const HEADSHOT_TIP_ID = "headshot";
export const HEADSHOT_TIP = "Hook the dragged enemy for a HEADSHOT";

/** Is a teammate (not me) dragging an enemy right now? A dragged enemy row (`dr`) with a hook of my team's at it. */
export function teammateDragsEnemy(chonks: { id: string; tm: number; x: number; y: number; dr?: boolean }[],
  hooks: { o: string; x: number; y: number }[], myId: string, myTm: number, teamOf: (id: string) => number | undefined): boolean {
  for (const v of chonks) {
    if (!v.dr || v.tm === myTm) continue;
    for (const h of hooks) {
      if (h.o !== myId && teamOf(h.o) === myTm && Math.hypot(h.x - v.x, h.y - v.y) < 2) return true;
    }
  }
  return false;
}

/** The one-time headshot tip, remembered per game in storage (like the HUD's afford tip). */
export class HeadshotTip {
  private done: boolean;
  private pending = false; // on screen now: marked seen only once it stayed its full time (live-verify fix)
  constructor(private readonly store: Pick<Storage, "getItem" | "setItem"> | null) {
    this.done = !!store?.getItem(HeadshotTip.KEY);
  }
  static readonly KEY = "nexin.hud.headshot.chonk-sticks";
  get shown() { return this.done; }

  /** The tip text when a teammate drags an enemy while my hook is ready, unless already seen or on screen; null else. */
  check(hookReady: boolean, dragging: boolean): string | null {
    if (this.done || this.pending || !hookReady || !dragging) return null;
    this.pending = true;
    return HEADSHOT_TIP;
  }

  /** It stayed up its full time (or was clicked away): remembered, never again. */
  seen() {
    this.pending = false;
    this.done = true;
    try { this.store?.setItem(HeadshotTip.KEY, "1"); } catch { /* private mode: once per page */ }
  }

  /** Cut short (hidden or replaced): not seen, so the next eligible drag shows it again. */
  cut() { this.pending = false; }
}
