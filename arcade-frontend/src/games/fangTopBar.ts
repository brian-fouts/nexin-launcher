// Of Fire and Fang's top bar on phones (docs/art/of-fire-and-fang-topbar.md): which form it has at a width, its short
// values, and the road of its messages: below 1100 px the bar has no message box, so what it would say goes to the
// message column in the bottom panel (the hint slot, fangHintSlot.ts). Pure and DOM-free; the look is in hud.css.
import { HINT_TIERS, type SlotLine } from "./fangHintSlot";
import type { MessageSink } from "./hud";
import { MessageQueue, type HudMessage, type MsgKind } from "./hudLogic";

/** wide: as on a desktop. sideways: no message box, a phone held sideways (many are 915 to 956 px wide). upright: one row of small plaques. */
export type BarForm = "wide" | "sideways" | "upright";
export const WIDE_FROM = 1100, SIDEWAYS_FROM = 700;
export const barForm = (width: number): BarForm => (width >= WIDE_FROM ? "wide" : width >= SIDEWAYS_FROM ? "sideways" : "upright");

/** Stock in at most three figures: 999, then "1k". */
export const upright1k = (n: number) => (n < 1000 ? `${Math.floor(n)}` : `${Math.floor(n / 1000)}k`);

/** The channel's line in two short lines: "Breaking the bar: 3 s. Stand still, ..." -> "3 s. Stand still: a hit stops it". */
export const shortWarning = (work: string) => work.replace(/^(?:Breaking|Tearing) [^:]*: (\d+ s)\. Stand still.*$/, "$1. Stand still: a hit stops it");

export const OLD_PAGE = "This page is out of date: reload to get the current map", OLD_PAGE_KEY = "map";
/** The same where a vote leaves it two short lines. */
export const OLD_PAGE_SHORT = "This page is out of date: reload";

/** The longest tips in some 90 letters for a phone held upright, where the column cuts the end off. The numbers and the
 *  direction stay the line's own; any other line is returned as it is. */
const UPRIGHT_TIPS: readonly [RegExp, string][] = [
  [/^Night in (\d+) s: your workers (head for the light at \d+ s|are heading for the light)\. Bring your hero .*$/, "Night in $1 s: workers $2. Bring your hero in."],
  [/^Torchlight ahead: 1 tower .*$/, "Torchlight ahead, 1 tower watches it: archers see you there."],
  [/^Torchlight ahead: (\d+) towers .*$/, "Torchlight ahead, $1 towers watch it: archers see you there."],
  [/^Day 1: pick berries .*: (\d+\/\d+) food for dawn$/, "Day 1: $1 food for dawn. Pick berries or hunt deer."],
  [/^Day 2: the evidence points ([a-z-]+): raid .*$/, "The evidence points $1: raid the nest by day, in pairs."],
  [/^Day 2: kills left in the open .*$/, "Day 2: bodies outside point the way to the vampire's nest."],
  [/^Day 2: kills you left in the open .*$/, "Day 2: hide your kills, or the humans find your nest."],
  [/^The iron plaque at the screen edge .*$/, "The iron plaque points to the vampire: filled = seen now, grey = seen last."],
  [/^You are the vampire\. Sunlight burns: .* Night in (\d+:\d\d)\.$/, "You are the vampire. Sun burns: stay in the shade. Night in $1."],
  [/^Village \(U\): set a number, the village keeps it\.$/, "Build, then Village: set a number, the village keeps it."],
];
export function uprightTip(text: string): string {
  for (const [long, short] of UPRIGHT_TIPS) if (long.test(text)) return text.replace(long, short);
  return text;
}

const rank = (l: SlotLine | null) => (l ? HINT_TIERS.indexOf(l.tier) : HINT_TIERS.length);
const REPORT = HINT_TIERS.indexOf("report"), NEWS = HINT_TIERS.indexOf("news"), DUSK = HINT_TIERS.indexOf("dusk");

/** The top bar's messages on a phone: warnings as danger lines, the rest as news, each for its time on the page: one
 *  waits (and doesn't age) while the column says something more urgent, news also during a vote. A sighting comes before
 *  the warnings. The old page's line takes only a tip's or a learned fact's place, and comes back after anything else. */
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
    const from = w && at > REPORT ? this.warn : n && !voting && at > NEWS ? this.news : this.old && at > DUSK ? null : undefined;
    const m = from?.current;
    const out: SlotLine | null = m ? { tier: m.kind === "warn" ? "danger" : "news", text: m.count > 1 ? `${m.text} (x${m.count})` : m.text,
      look: m.kind === "normal" ? null : { tone: m.kind === "warn" ? "danger" : "brass" } }
      : from === null ? { tier: "danger", text: OLD_PAGE_SHORT, look: { tone: "danger" } } : line;
    this.warn.tick(now, hold || from !== this.warn);
    this.news.tick(now, hold || from !== this.news);
    return out;
  }
}
