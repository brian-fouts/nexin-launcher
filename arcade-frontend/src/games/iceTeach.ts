// Ice Shenanigans teach lines (owner 1189e772, plan docs/feedback-2026-12-17.md D10 / step 8): every new mechanic is
// explained in the bottom panel's log (Hud.log, kind "teach"), never over the play view. The level's name and hint
// go there at level start; a one-line explanation goes there the first time you touch each new surface, item or
// object. Each line once per game (per client).

/** A log row shows about 46 characters (art-director, step 8 fix round 1): longer lines are split into rows. */
export const LOG_CHARS = 46;

/** The first-touch explanations, by what you touched: one or two log rows each, every row <= LOG_CHARS. */
export const ICE_TEACH = {
  snow: ["Snow banks: one touch and you're down,", "on every kind of ice."],
  m: ["Purple MIRROR ice flips your steering.", "You need skates to steer on it."],
  f: ["Blue FAST ice: much faster. Turn early."],
  u: ["Black ice can't be steered, even on skates.", "Line up before you reach it."],
  T: ["Violet portals carry you on, same heading."],
  M: ["Milestone: your team regroups here", "and comes back here after a fall."],
  skates: ["Skates: now you steer on purple and blue ice."],
  boost: ["Space: BOOST, a burst of speed on ice.", "No steering while it lasts; every 10 s."],
} as const;
export type TeachId = keyof typeof ICE_TEACH;

/** Word-wraps `text` into rows of at most `max` characters (a longer single word is cut). */
export function wrapLog(text: string, max = LOG_CHARS): string[] {
  const out: string[] = [];
  let row = "";
  for (let w of text.split(/\s+/).filter(Boolean)) {
    while (w.length > max) { if (row) { out.push(row); row = ""; } out.push(w.slice(0, max)); w = w.slice(max); }
    if (!w) continue;
    if (!row) row = w;
    else if (row.length + 1 + w.length <= max) row += " " + w;
    else { out.push(row); row = w; }
  }
  if (row) out.push(row);
  return out;
}

/** The level-start lines: the level's name, then its hint (the "New:" line), wrapped to log rows. */
export function levelLines(lvl: { i: number; name: string; hint?: string }): string[] {
  return [...wrapLog(`Level ${lvl.i + 1}: ${lvl.name}`), ...(lvl.hint ? wrapLog(lvl.hint) : [])];
}

export interface TeachMe { x: number; y: number; al?: boolean; ice?: boolean; sk?: boolean }

/** Which explanations are due for you this snapshot: each id once. `tileAt` gives the map tile under a point. */
export class IceTeach {
  private seen = new Set<TeachId>();

  next(me: TeachMe | undefined, tileAt: (x: number, y: number) => string | undefined, rules: { boost?: boolean; skates?: string }): string[] {
    const due: TeachId[] = [];
    if (!this.seen.has("snow")) due.push("snow"); // the rule that kills: before anything else
    if (me && me.al !== false) {
      const t = tileAt(me.x, me.y);
      if (t === "m" || t === "f" || t === "u" || t === "T" || t === "M") due.push(t);
      if (me.sk && rules.skates) due.push("skates");
      if (me.ice && rules.boost) due.push("boost");
    }
    const out: string[] = [];
    for (const id of due) {
      if (this.seen.has(id)) continue;
      this.seen.add(id);
      out.push(...ICE_TEACH[id]);
    }
    return out;
  }
}
