// Of Fire and Fang's top bar on phones (docs/art/of-fire-and-fang-topbar.md): which form it has at a width, its short
// values, and the road of its messages: below 900 px the bar has no message box, so what it would say goes to the
// message column in the bottom panel (the hint slot, fangHintSlot.ts). Pure and DOM-free; the look is in hud.css.
import { HINT_TIERS, type SlotLine } from "./fangHintSlot";
import type { MessageSink } from "./hud";
import { MessageQueue, type HudMessage, type MsgKind } from "./hudLogic";

/** wide: as on a desktop. sideways: no message box, a phone held sideways. upright: one row of small plaques. */
export type BarForm = "wide" | "sideways" | "upright";
export const WIDE_FROM = 900, SIDEWAYS_FROM = 700;
export const barForm = (width: number): BarForm => (width >= WIDE_FROM ? "wide" : width >= SIDEWAYS_FROM ? "sideways" : "upright");

/** Stock in at most three figures: 999, then "1k". */
export const upright1k = (n: number) => (n < 1000 ? `${Math.floor(n)}` : `${Math.floor(n / 1000)}k`);

/** The channel's line in two short lines: "Breaking the bar: 3 s. Stand still, ..." -> "3 s. Stand still: a hit stops it". */
export const shortWarning = (work: string) => work.replace(/^(?:Breaking|Tearing) [^:]*: (\d+ s)\. Stand still.*$/, "$1. Stand still: a hit stops it");

export const OLD_PAGE = "This page is out of date: reload to get the current map", OLD_PAGE_KEY = "map";
/** The same where a vote leaves it two short lines. */
export const OLD_PAGE_SHORT = "This page is out of date: reload";

const rank = (l: SlotLine | null) => (l ? HINT_TIERS.indexOf(l.tier) : HINT_TIERS.length);
const DANGER = HINT_TIERS.indexOf("danger"), NEWS = HINT_TIERS.indexOf("news");

/** The top bar's messages on a phone: warnings as danger lines, the rest as news, each for its time on the page: one
 *  waits (and doesn't age) while the column says something as urgent, news also during a vote. The old page's line
 *  stays until something more urgent needs the place, and comes back after it. */
export class PhoneNotes implements MessageSink {
  private readonly warn = new MessageQueue();
  private readonly news = new MessageQueue();
  private old = false;

  post(text: string, kind: MsgKind, key?: string) {
    if (key === OLD_PAGE_KEY) { this.old = !!text; return; }
    const to = kind === "warn" ? this.warn : this.news;
    if (key) (to === this.warn ? this.news : this.warn).clear(key); // dawn's good news takes the night warning's place
    to.post(text, kind, key);
  }

  clear(key: string) {
    if (key === OLD_PAGE_KEY) this.old = false;
    this.warn.clear(key);
    this.news.clear(key);
  }

  /** Everything still to be said (the window got wide: the top bar takes it back). */
  takeAll(): HudMessage[] {
    const old: HudMessage[] = this.old ? [{ text: OLD_PAGE, kind: "warn", key: OLD_PAGE_KEY, count: 1, shown: 0 }] : [];
    this.old = false;
    return [...old, ...this.warn.takeAll(), ...this.news.takeAll()];
  }

  /** The column's line this frame: `line` (the hint slot's own pick) or a message that outranks it. */
  pick(now: number, line: SlotLine | null, voting: boolean, hold = false): SlotLine | null {
    const at = rank(line), w = this.warn.current, n = this.news.current;
    const from = w && at > DANGER ? this.warn : this.old && at > DANGER ? null : n && !voting && at > NEWS ? this.news : undefined;
    const m = from?.current;
    const out: SlotLine | null = m ? { tier: m.kind === "warn" ? "danger" : "news", text: m.count > 1 ? `${m.text} (x${m.count})` : m.text,
      look: m.kind === "normal" ? null : { tone: m.kind === "warn" ? "danger" : "brass" } }
      : from === null ? { tier: "danger", text: OLD_PAGE_SHORT, look: { tone: "danger" } } : line;
    this.warn.tick(now, hold || from !== this.warn);
    this.news.tick(now, hold || from !== this.news);
    return out;
  }
}
