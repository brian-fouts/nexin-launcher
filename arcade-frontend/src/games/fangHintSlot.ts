// Of Fire and Fang, the bottom panel's hint slot by priority (first 10 minutes audit #4; game-designer brief
// "First 10 minutes brief: vampire start and teaching", hint-slot priority). One line shows at a time, in the HUD's
// hint slot only (never over the play view). Highest first:
//   command   : a command waiting for its target click (G / T / E / Y / K), a piece being placed, a drag in hand:
//               nothing ever hides it (game-designer review 2026-12-20)
//   answer    : the reply to what you just did (a refusal, an order given: "Gathering wood"), held briefly
//   danger    : a death or a danger line (a villager taken, missing, the bell, a raid), held 5 s
//   report    : a sighting or an attack report (a villager saw the vampire): it replaces a tip, a notice or the dusk
//               warning at once (step 13: under a tip it was never read before the first death)
//   news      : the village's own news (a bar broken, a brazier down, the night's lines at dawn)
//   dusk      : the dusk warning (followers outside the light; steps 2-8 add the timed one)
//   tip       : the goal tip (first-match teaching chain)
//   knowledge : what you learned (evidence, a plaque's meaning), shown once per thing, then it ages out
// Timed lines are posted; standing lines (the waiting command, the tip) are passed each frame. Pure and DOM-free.
import type { HintLook } from "./hud";

export const HINT_TIERS = ["command", "answer", "danger", "report", "news", "dusk", "tip", "knowledge"] as const;
export type HintTier = (typeof HINT_TIERS)[number];

/** How long a posted line holds the slot (ms) unless a higher tier takes it. */
export const HOLD_MS: Record<HintTier, number> = { answer: 4000, command: 4000, danger: 5000, report: 8000, news: 8000, dusk: 8000, tip: 8000, knowledge: 8000 };
/** A second answer this soon after "{n} of {m} take it" belongs to the same order: it waits its turn (`HintSlot.reply`). */
export const SAME_ORDER_MS = 1000;
/** A knowledge line with the same key is not posted again within this (ms): it shows once, then ages (audit #4). */
export const REPOST_MS = 30000;

export interface SlotLine { tier: HintTier; text: string; look: HintLook | null }
/** A standing line: its text, in the slot's dim colour, or with a look of its own. */
export type Standing = string | { text: string; look: HintLook };
interface Posted extends SlotLine { at: number; until: number; key?: string }

export class HintSlot {
  private posted = new Map<HintTier, Posted>();
  /** The answer that follows the one that shows (`reply`): one at most, so an order gives two lines at most. */
  private second: Posted | null = null;
  private partial = false;
  private keys = new Map<string, number>();
  /** The standing command prompt last seen by pick, and since when (a reply holds against it unless it is newer). */
  private command: string | null = null;
  private commandSince = -Infinity;

  /** Posts a timed line on its tier (replacing that tier's line). `key`: a line's identity (a sighting: the creature).
   *  The same key within REPOST_MS is no new post: if its line still shows, its text is updated in place (same timer:
   *  a creature seen again every second never restarts or floods the slot; verifier 2026-12-20). Returns whether a
   *  new line was posted. */
  post(tier: HintTier, text: string, now: number, look: HintLook | null = null, hold = HOLD_MS[tier], key?: string): boolean {
    if (key !== undefined) {
      const last = this.keys.get(key);
      if (last !== undefined && now - last < REPOST_MS) {
        const p = this.posted.get(tier);
        if (p && p.key === key && now < p.until) { p.text = text; p.look = look; }
        return false;
      }
      this.keys.set(key, now);
      if (this.keys.size > 200) for (const [k, t] of this.keys) if (now - t >= REPOST_MS) this.keys.delete(k);
    }
    this.posted.set(tier, { tier, text, look, at: now, until: now + hold, key });
    if (tier === "answer") { this.second = null; this.partial = false; }
    return true;
  }

  /** The server's answer to an order. `partial`: it says how many take it ("1 of 2 take it: ..."); what the server says
   *  of the same order right after (the plan waits for wood) then shows after it, not in its place. */
  reply(text: string, now: number, partial = false) {
    const first = this.posted.get("answer");
    if (!partial && this.partial && first && now < first.until && now - first.at <= SAME_ORDER_MS) {
      this.second = { tier: "answer", text, look: null, at: first.at, until: first.until + HOLD_MS.answer };
      return;
    }
    this.post("answer", text, now);
    this.partial = partial;
  }

  /** The first answer has had its time: the one that waited takes its place. */
  private turn(now: number) {
    const first = this.posted.get("answer");
    if (!this.second || first && now < first.until) return;
    this.posted.set("answer", this.second);
    this.second = null;
    this.partial = false;
  }

  /** Drops a tier's posted line (e.g. a reply made stale by a new command). */
  clear(tier: HintTier) {
    this.posted.delete(tier);
    if (tier === "answer") this.second = null;
  }

  /** The line to show now: the highest tier holding a live posted line or a standing line (`standing`, this frame's
   *  waiting command / tip / ...). A standing line beats a posted one on the same tier. */
  pick(now: number, standing: Partial<Record<HintTier, Standing | null | undefined>> = {}): SlotLine | null {
    this.turn(now);
    const cmd = (typeof standing.command === "object" ? standing.command?.text : standing.command) || null;
    if (cmd !== this.command) { this.command = cmd; this.commandSince = now; }
    // a reply (a refusal: "Can't build there: Blocked") holds its full time; only a command prompt newer than it
    // takes the slot back (the prompt it answers waits under it, then returns)
    const reply = this.posted.get("answer");
    if (cmd && reply && now < reply.until && reply.at >= this.commandSince) return { tier: "answer", text: reply.text, look: reply.look };
    for (const tier of HINT_TIERS) {
      const s = standing[tier];
      if (s) return typeof s === "string" ? { tier, text: s, look: null } : { tier, ...s };
      const p = this.posted.get(tier);
      if (p) {
        if (now < p.until) return { tier, text: p.text, look: p.look };
        this.posted.delete(tier);
      }
    }
    return null;
  }

  /** The posted line of a tier, if still live (tests, the bell's calm tint). */
  line(tier: HintTier, now: number): (SlotLine & { at: number }) | null {
    this.turn(now);
    const p = this.posted.get(tier);
    return p && now < p.until ? p : null;
  }
}
