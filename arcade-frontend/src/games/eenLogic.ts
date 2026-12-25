// Een's table client logic (docs/een-design.md Plan v1 step 5, tech docs/tech/een.md F1-F5): pure functions and small
// classes with no DOM and no three.js, so vitest checks them. The view is the server's (een.py `view`, protocol in
// docs/tech/een.md "Protocol (step 4)"). Layout is in CSS px of the play area, y down.
import { CARD_H, CARD_W, COLOURS, DISCARD_TURNS, INDEX_STRIP, fanLayout, type Colour, type Placed } from "./eenAtlas";

export interface Seat { id: string; n: string; c: number; een: boolean; bot: boolean }
export interface Me {
  id: string; hand: string[]; called: boolean; drawn: string | null; pick: boolean; can: string[];
  een_ok: boolean; catch_ok: boolean; msg: string | null;
}
export interface EenView {
  turn: string | null; left: number; dir: number; color: string; stack: number; pick: boolean; top: string;
  hist: string[]; pile: number; seats: Seat[]; win: { who: string; left: number }[]; over: boolean;
  winner: string | null; me?: Me;
}

export const COLOUR_NAMES: Record<Colour, string> = { g: "garnet", a: "amber", j: "jade", m: "amethyst" };
const VALUE_NAMES: Record<string, string> = { S: "Skip", R: "Reverse", D2: "Draw Two" };

/** "a7" -> "amber 7", "jD2" -> "jade Draw Two", "w" / "w_m" -> "Wild" / "Wild (amethyst)". */
export function cardName(code: string): string {
  if (code === "w") return "Wild";
  if (code.startsWith("w_")) return `Wild (${COLOUR_NAMES[code[2] as Colour] ?? "?"})`;
  const c = COLOUR_NAMES[code[0] as Colour] ?? "?", v = code.slice(1);
  return `${c} ${VALUE_NAMES[v] ?? v}`;
}

const VALUE_ORDER = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "S", "R", "D2"];
/** A hand in reading order: by colour (garnet, amber, jade, amethyst), then value; Wilds last. */
export function sortHand(hand: readonly string[]): string[] {
  const rank = (k: string) => k === "w" ? 999 : COLOURS.indexOf(k[0] as Colour) * 20 + VALUE_ORDER.indexOf(k.slice(1));
  return [...hand].sort((a, b) => rank(a) - rank(b));
}

// ------------------------------------------------------------------------------------------------ layout
export interface Card extends Placed { id: string; layer: number }
export interface Placard { id: string; name: string; n: number; x: number; y: number; scale: number }
export interface Scene {
  cards: Card[]; placards: Placard[];
  /** The bottom player's hand cards (top-most last), for clicks. */
  hand: Card[];
  /** The draw pile's centre and size (a click there draws). */
  pile: { x: number; y: number; w: number; h: number };
  /** The bottom seat (you, or the first seat for a watcher) and where each seat's cards leave/arrive. */
  bottom: string; seatAt: Record<string, { x: number; y: number; rot: number; h: number }>;
  handH: number;
}

/** Hand card height for a play area height: >= 96 px at 1080 p (brief "Sizes on screen"). */
export const handHeightFor = (h: number) => Math.max(96, Math.round(h * 0.16));
/** The hand's width budget on a `w` px play area. */
export const handWidthFor = (w: number) => (w < 760 ? w - 24 : Math.min(w * 0.8, 1500));

/** The card height that fits `n` fanned cards (each step at least the index strip) into `maxW`, at most `h`. A card
 *  turned by the fan reaches a little further than its width: `extra` px are kept free at each end. */
export function fitHandHeight(n: number, h: number, maxW: number): number {
  const k = CARD_W / CARD_H, span = (hh: number) => hh * k * (1 + Math.max(0, n - 1) * INDEX_STRIP) + hh * 0.3;
  return span(h) <= maxW ? h : Math.max(40, Math.floor(maxW / (k * (1 + Math.max(0, n - 1) * INDEX_STRIP) + 0.3)));
}

/** Where the other seats sit, in play order from the bottom seat (clockwise seen from above: the next one is on the
 *  left). */
export function seatSides(n: number): ("left" | "top" | "right")[] {
  return n <= 2 ? ["top"] : n === 3 ? ["left", "right"] : ["left", "top", "right"];
}

/** The whole table for a view: pile, discard (last 5), the opponents' fans with their placards, the bottom hand.
 *  `plays` = cards played so far as the client counted them (discard instance ids, so a card keeps its id and its
 *  turn as it sinks into the pile). */
export function sceneLayout(v: EenView, meId: string, w: number, h: number, plays: number): Scene {
  const cards: Card[] = [], placards: Placard[] = [], seatAt: Scene["seatAt"] = {};
  const cx = w / 2, cy = h * 0.42;
  const me = v.me && v.seats.some((s) => s.id === meId) ? v.me : undefined;
  const bottomIdx = Math.max(0, v.seats.findIndex((s) => s.id === (me ? meId : v.seats[0]?.id)));
  const bottom = v.seats[bottomIdx]?.id ?? "";
  const H0 = handHeightFor(h), maxW = handWidthFor(w);
  const handKeys = me ? sortHand(me.hand) : [];
  const nHand = me ? handKeys.length : v.seats[bottomIdx]?.c ?? 0;
  const H = fitHandHeight(nHand, H0, maxW);
  const P = Math.round(H0 * 1.05), pw = (P * CARD_W) / CARD_H;
  const plScale = Math.max(0.7, H0 / 140), PW = 168 * plScale, PH = 48 * plScale;

  const opp = Math.min(H, Math.max(56, Math.round(H0 * 0.62)));
  // phones (portrait or narrow): side fans would run into the piles, so the others sit in rows at the top, each a
  // row of backs with its placard at the right edge, and the piles go below the rows (as the gallery's phone layout)
  const rows = w < h || opp * 1.5 + 24 > cx - pw * 1.15;
  const rowTop = 8, rowH = opp + 8, nOpp = Math.max(0, v.seats.length - 1);
  const pileY = rows ? Math.max(cy, rowTop + nOpp * rowH + P / 2 + 12) : cy;
  // the draw pile: up to 4 stacked backs offset 1 px (looks like a deck)
  const pile = { x: cx - pw * 0.65, y: pileY, w: pw, h: P };
  const backs = v.pile > 0 ? Math.min(4, Math.ceil(v.pile / 8)) : 0;
  for (let i = backs - 1; i >= 0; i--) cards.push({ id: `p${i}`, key: "back", x: pile.x - i, y: pile.y - i, rot: 0, h: P, dim: 1, layer: 0 });
  // the discard: the last 5 played, each at its own fixed small turn
  const hist = v.hist.slice(-5);
  hist.forEach((key, i) => {
    const seq = plays - (hist.length - 1 - i);
    cards.push({ id: `d${seq}`, key, x: cx + pw * 0.65, y: pileY, rot: DISCARD_TURNS[((seq % 5) + 5) % 5], h: P, dim: 1, layer: 1 });
  });

  // the others' fans, each with a placard lying on the table beside it
  const sides = seatSides(v.seats.length);
  for (let k = 1; k < v.seats.length; k++) {
    const s = v.seats[(bottomIdx + k) % v.seats.length], side = sides[k - 1];
    if (rows) {
      const ow = (opp * CARD_W) / CARD_H, areaW = w - 24 - PW, y = rowTop + (k - 1) * rowH + opp / 2;
      const step = s.c > 1 ? Math.min(ow * 0.62, (areaW - ow) / (s.c - 1)) : 0;
      const x0 = 8 + (areaW - ow - step * Math.max(0, s.c - 1)) / 2 + ow / 2;
      for (let i = 0; i < s.c; i++) cards.push({ id: `o${s.id}:${i}`, key: "back", x: x0 + i * step, y, rot: Math.PI, h: opp, dim: 1, layer: 2 });
      seatAt[s.id] = { x: x0 + (step * Math.max(0, s.c - 1)) / 2, y, rot: Math.PI, h: opp };
      placards.push({ id: s.id, name: s.n, n: s.c, x: w - 8 - PW / 2, y, scale: plScale });
      continue;
    }
    const [x, y, rot] = side === "top" ? [cx, opp * 0.7, Math.PI] : side === "left" ? [opp * 0.7, cy, Math.PI / 2] : [w - opp * 0.7, cy, -Math.PI / 2];
    const fan = fanLayout(Array(s.c).fill("back"), 0, opp / 2, opp, Math.min(w, h) * 0.5, () => false);
    const c = Math.cos(rot), sn = Math.sin(rot);
    let half = (opp * CARD_W) / CARD_H / 2;
    fan.forEach((p, i) => {
      half = Math.max(half, Math.abs(p.x) + (opp * CARD_W) / CARD_H / 2);
      cards.push({ id: `o${s.id}:${i}`, key: "back", x: x + p.x * c - p.y * sn, y: y + p.x * sn + p.y * c, rot: p.rot + rot, h: opp, dim: 1, layer: 2 });
    });
    seatAt[s.id] = { x, y, rot, h: opp };
    const pl = side === "top" ? { x: Math.min(w - PW / 2 - 8, cx + half + 16 + PW / 2), y: Math.max(PH / 2 + 6, opp * 0.7) }
      : { x: side === "left" ? Math.max(PW / 2 + 8, opp * 0.7) : Math.min(w - PW / 2 - 8, w - opp * 0.7), y: Math.max(PH / 2 + 6, cy - half - 16 - PH / 2) };
    placards.push({ id: s.id, name: s.n, n: s.c, ...pl, scale: plScale });
  }

  // the bottom hand: yours face up (fitting cards raised on your turn, the others dimmed), a watcher's bottom seat face down
  const active = !!me && v.turn === meId && !v.over && !me.pick;
  const can = new Set(me?.can ?? []);
  const keys = me ? handKeys : Array(nHand).fill("back");
  const placed = fanLayout(keys, cx, h - 8, H, maxW, active ? (i) => can.has(keys[i]) : () => false);
  const seen = new Map<string, number>(), hand: Card[] = [];
  placed.forEach((p) => {
    const n = seen.get(p.key) ?? 0; seen.set(p.key, n + 1);
    const card = { ...p, id: me ? `h${p.key}#${n}` : `o${bottom}:${hand.length}`, dim: active ? p.dim : 1, layer: 3 };
    hand.push(card); cards.push(card);
  });
  seatAt[bottom] = { x: cx, y: h - 8 - H / 2, rot: 0, h: H };
  if (!me && bottom) placards.push({ id: bottom, name: v.seats[bottomIdx].n, n: nHand, x: Math.min(w - PW / 2 - 8, cx + maxW / 2 + PW / 2), y: h - PH / 2 - 8, scale: plScale });
  return { cards, placards, hand, pile, bottom, seatAt, handH: H };
}

/** A brightness factor as seen on screen -> the factor for the linear-light shader (it multiplies before the sRGB
 *  encode): 0.6 on screen is 0.6^2.2 ~ 0.32 in linear light (art-director 2026-12-19: 79% was measured). */
export const linearDim = (d: number) => (d >= 1 ? 1 : Math.pow(Math.max(0, d), 2.2));

/** Fills `out` with instance slots in draw order: every resting card in its own order, then the moving cards, so a
 *  card in flight always draws above every resting card (instances draw in slot order; z does not sort them).
 *  Returns the count. No allocation (F4). */
export function drawOrder(cards: readonly Card[], moving: (c: Card) => boolean, out: Int32Array): number {
  let n = 0;
  for (let i = 0; i < cards.length && n < out.length; i++) if (!moving(cards[i])) out[n++] = i;
  for (let i = 0; i < cards.length && n < out.length; i++) if (moving(cards[i])) out[n++] = i;
  return n;
}

/** The top-most hand card under (x, y), or null. Cards are turned by `rot` (y down, clockwise). */
export function hitCard(hand: readonly Card[], x: number, y: number): Card | null {
  for (let i = hand.length - 1; i >= 0; i--) {
    const c = hand[i], hw = (c.h * CARD_W) / CARD_H / 2, hh = c.h / 2;
    const dx = x - c.x, dy = y - c.y, co = Math.cos(c.rot), si = Math.sin(c.rot);
    const lx = dx * co + dy * si, ly = -dx * si + dy * co;
    if (Math.abs(lx) <= hw && Math.abs(ly) <= hh) return c;
  }
  return null;
}

/** The four corners of a placed card (tests: nothing leaves the play area). */
export function corners(c: Placed): [number, number][] {
  const hw = (c.h * CARD_W) / CARD_H / 2, hh = c.h / 2, co = Math.cos(c.rot), si = Math.sin(c.rot);
  return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([a, b]) => [c.x + a * co - b * si, c.y + a * si + b * co]);
}

/** What layout depends on (not the timers, not the status line): the layout is recomputed only when this changes. */
export function viewKey(v: EenView, w: number, h: number, plays: number): string {
  const me = v.me;
  return JSON.stringify([w, h, plays, v.turn, v.dir, v.color, v.stack, v.pick, v.hist, v.pile, v.over,
    v.seats.map((s) => [s.id, s.n, s.c]), me ? [me.hand, me.can, me.pick, me.drawn] : 0]);
}

// ------------------------------------------------------------------------------------------------ input
export type Input = { draw: true } | { een: true } | { catch: true } | { color: Colour } | { play: string };

/** A key's input (players only): Space draws, E calls Een!, C catches, 1-4 pick a colour while picking. W, A, S, D
 *  are never commands (owner: WASD is movement only). */
export function keyInput(key: string, picking: boolean): Input | null {
  const k = key.toLowerCase();
  if (k === " " || k === "spacebar") return { draw: true };
  if (k === "e") return { een: true };
  if (k === "c") return { catch: true };
  const i = ["1", "2", "3", "4"].indexOf(k);
  if (i >= 0 && picking) return { color: COLOURS[i] };
  return null;
}

/** A click on the table: a fitting hand card plays it, the pile draws. */
export function clickInput(s: Scene, v: EenView, x: number, y: number): Input | null {
  const me = v.me;
  if (!me || v.over) return null;
  const c = hitCard(s.hand, x, y);
  if (c) return me.can.includes(c.key) ? { play: c.key } : null;
  if (Math.abs(x - s.pile.x) <= s.pile.w / 2 + 4 && Math.abs(y - s.pile.y) <= s.pile.h / 2 + 4) return { draw: true };
  return null;
}

// ------------------------------------------------------------------------------------------------ HUD text
export interface HudModel {
  turnLabel: string;
  dir: string; colour: Colour | ""; stack: number;
  status: { title: string; banner?: string; text?: string; watching?: boolean };
  draw: { ready: boolean; cost: string }; een: boolean; catch: boolean; picking: boolean;
}

export const nameOf = (v: EenView, id: string | null | undefined) => v.seats.find((s) => s.id === id)?.n ?? "Someone";

/** The HUD's slots for a view: top bar (whose turn, direction, colour, stack), the bottom panel's status line and
 *  the tile states. `last` = the last thing that happened (fxText). */
export function hudModel(v: EenView, meId: string, last: string): HudModel {
  const me = v.me && v.seats.some((s) => s.id === meId) ? v.me : undefined;
  const mine = !!me && v.turn === meId && !v.over;
  const who = nameOf(v, v.turn);
  const turnLabel = v.over ? (!v.winner ? "Nobody won" : v.winner === meId ? "You won" : `${nameOf(v, v.winner)} won`) : mine ? "Your turn" : `${who}'s turn`;
  let banner: string | undefined;
  if (mine && me) {
    if (me.pick) banner = "Pick a colour: 1-4";
    else if (me.drawn) banner = me.can.length ? "Play it, or Space to keep it" : "Space to pass";
    else if (v.stack) banner = me.can.length ? `Draw Two, or Space: take ${v.stack}` : `Space: take ${v.stack}`;
    else banner = me.can.length ? "Play a raised card, or Space" : "Nothing fits: Space draws";
  }
  const text = me?.msg || last || undefined;
  return {
    turnLabel, dir: v.dir >= 0 ? "Clockwise" : "Counter-clockwise", colour: (COLOURS as readonly string[]).includes(v.color) ? v.color as Colour : "",
    stack: v.stack,
    status: { title: turnLabel, banner, text, watching: !me },
    draw: { ready: mine && !!me && !me.pick, cost: mine && me?.drawn ? "keep" : mine && v.stack ? `+${v.stack}` : "" },
    een: !!me?.een_ok, catch: !!me?.catch_ok, picking: mine && !!me?.pick,
  };
}

/** Whole seconds left on the turn clock, counted down locally from the view's `left` (server clock, 0.1 s). */
export const secondsLeft = (left: number, sinceMs: number) => Math.max(0, Math.ceil(left - sinceMs / 1000));

/** A public event as a status line ("Rusty played amber 7"); null for events that need no line. */
export function fxText(f: any, v: EenView, meId: string): string | null {
  const n = (id: string) => (id === meId ? "You" : nameOf(v, id));
  switch (f?.k) {
    case "play": return `${n(f.who)} played ${cardName(String(f.card))}`;
    case "drew": return f.why === "draw" ? null : f.why === "stack" ? `${n(f.who)} took the stack: +${f.n}` : null;
    case "een": return `${n(f.who)} called Een!`;
    case "caught": return `${n(f.by)} caught ${f.who === meId ? "you" : n(f.who)}: +${f.n}`;
    case "color": return `${n(f.who)} picked ${COLOUR_NAMES[f.color as Colour] ?? "a colour"}`;
    case "kept": return `The colour stays ${COLOUR_NAMES[f.color as Colour] ?? "as it was"}`; // time ran out on a Wild
    case "skip": return `${n(f.who)} ${f.who === meId ? "are" : "is"} skipped`;
    case "reverse": return "Reverse: play turns around";
    case "shuffle": return "The discards were shuffled into a new pile";
    case "win": return `${n(f.who)} won!`;
    default: return null;
  }
}

/** The recorded sound for an event (docs/art/een.md "Sounds"): [clip, volume] or null. */
export function fxSound(f: any, meId: string): [string, number] | null {
  switch (f?.k) {
    case "deal": case "shuffle": return ["een_shuffle", 0.5];
    case "drew": return ["een_deal1", 0.45]; // one take (owner OK 2026-12-20)
    case "play": return ["een_play", 0.55];
    case "turn": return f.who === meId ? ["een_turn", 0.5] : null;
    case "een": return ["een_call", 0.7];
    case "caught": return ["een_catch", 0.7];
    case "win": return ["e_cheer", 0.5];
    default: return null;
  }
}
export const EEN_CLIPS = ["een_shuffle", "een_deal1", "een_play", "een_turn", "een_call", "een_catch"];

// ------------------------------------------------------------------------------------------------ tweens
export interface Pose { x: number; y: number; rot: number; h: number; dim: number }
interface Tw { from: Pose; to: Pose; cur: Pose; t0: number }
export const TWEEN_MS = 300, DEAL_STAGGER_MS = 35;
const ease = (t: number) => 1 - (1 - t) ** 3;

/** Card tweens (tech F4: no per-frame allocation): each card id keeps one record; a new target starts a tween from
 *  where it is now; a new card flies in from `origin` (the pile, the hand it left). */
export class Tweens {
  private m = new Map<string, Tw>();
  private until = 0;

  /** New targets for every card on the table; cards gone from it are dropped. */
  set(cards: readonly Card[], now: number, origin: (c: Card) => Pose | null) {
    const keep = new Set<string>();
    let spawned = 0;
    for (const c of cards) {
      keep.add(c.id);
      const t = this.m.get(c.id);
      if (!t) {
        const o = origin(c), at = now + (o ? Math.min(40, spawned++) * DEAL_STAGGER_MS : 0);
        const from = o ? { ...o } : pose(c);
        this.m.set(c.id, { from, to: pose(c), cur: { ...from }, t0: at });
        if (o) this.until = Math.max(this.until, at + TWEEN_MS);
      } else if (!same(t.to, c)) {
        this.pose(c.id, now); // cur = where it is now
        Object.assign(t.from, t.cur); Object.assign(t.to, pose(c)); t.t0 = now;
        this.until = Math.max(this.until, now + TWEEN_MS);
      }
    }
    for (const id of [...this.m.keys()]) if (!keep.has(id)) this.m.delete(id);
  }

  /** Where card `id` is at `now` (the same object every call). */
  pose(id: string, now: number): Pose | null {
    const t = this.m.get(id);
    if (!t) return null;
    const k = ease(Math.min(1, Math.max(0, (now - t.t0) / TWEEN_MS)));
    const c = t.cur, a = t.from, b = t.to;
    c.x = a.x + (b.x - a.x) * k; c.y = a.y + (b.y - a.y) * k; c.rot = a.rot + (b.rot - a.rot) * k;
    c.h = a.h + (b.h - a.h) * k; c.dim = a.dim + (b.dim - a.dim) * k;
    return c;
  }

  /** Is card `id` still flying at `now`? */
  moving(id: string, now: number): boolean {
    const t = this.m.get(id);
    return !!t && now < t.t0 + TWEEN_MS && !same(t.from, t.to);
  }

  /** Is anything still flying? */
  active(now: number) { return now < this.until; }
}
const pose = (c: Pose): Pose => ({ x: c.x, y: c.y, rot: c.rot, h: c.h, dim: c.dim });
const same = (a: Pose, b: Pose) => a.x === b.x && a.y === b.y && a.rot === b.rot && a.h === b.h && a.dim === b.dim;

/** Render on demand (tech F5): a frame renders only when something changed or a card is moving. */
export class RenderGate {
  private dirty = true;
  renders = 0; skipped = 0;
  mark() { this.dirty = true; }
  /** Should this frame render? */
  take(moving: boolean): boolean {
    const go = this.dirty || moving;
    this.dirty = false;
    if (go) this.renders++; else this.skipped++;
    return go;
  }
}

/** Fits one line of placard text into `maxW` px: the largest size of `sizes` (biggest first) that fits whole, else the
 *  smallest size with the text cut and an ellipsis. `measure(text, px)` is the text's width at that font size.
 *  (Live check 2026-12-20: "Rusty (bot) 6 cards" on one line was cut off; the placard now has two lines.) */
export function fitPlacardLine(text: string, maxW: number, sizes: readonly number[], measure: (t: string, px: number) => number): { text: string; px: number } {
  for (const px of sizes) if (measure(text, px) <= maxW) return { text, px };
  const px = sizes[sizes.length - 1];
  let shown = text;
  while (shown.length > 1 && measure(shown + "…", px) > maxW) shown = shown.slice(0, -1);
  return { text: shown.trimEnd() + "…", px };
}

/** A placard's two lines: the name on top, the card count below, each fitted to the placard's inner width. */
export const PLACARD_NAME_SIZES = [17, 16, 15, 14, 13, 12] as const, PLACARD_COUNT_SIZES = [14, 13, 12] as const;
export function placardLines(name: string, n: number, maxW: number, measure: (t: string, px: number) => number) {
  return {
    name: fitPlacardLine(name, maxW, PLACARD_NAME_SIZES, measure),
    count: fitPlacardLine(n === 1 ? "1 card" : `${n} cards`, maxW, PLACARD_COUNT_SIZES, measure),
  };
}
