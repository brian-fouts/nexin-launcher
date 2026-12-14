// Queued actions (feedback d5d6408b step 2, HQ1-HQ4): pick Fold, Check/Call or Raise any time during a hand; it fires
// once, the moment it is your turn, if the rules still allow it, otherwise it is cleared with a reason. Client only:
// the server is unchanged and still checks every action (hand_id + seq), so the queue is a convenience, never trusted.
import type { Action, Legal, View } from "../net/protocol";

export type QueuedKind = "fold" | "check" | "call" | "raise";
/** HQ2: the context at queue time. */
export type Queued = { kind: QueuedKind; hand: number; street: string; price: number; minRaise: number | null; amount: number | null };
export type QueueStep = { do: "wait" } | { do: "send"; action: Action; amount?: number } | { do: "clear"; reason: string };
/** The last turn handled, so a turn fires at most once (HQ3). */
export type TurnKey = { hand: number; seq: number } | null;

const NAMES: Record<QueuedKind, string> = { fold: "fold", check: "check", call: "call", raise: "raise" };
export const clearText = (kind: QueuedKind, why: string) => `Queued ${NAMES[kind]} cleared: ${why}`;

/** You, still able to act in this hand (not folded, not all in, not sitting out). */
export function canQueue(view: View): boolean {
  const me = view.seats.find((s) => s.you);
  return !!me && !!view.hand && view.state === "playing" && view.hand.phase === "betting" && !!me.in_hand && !me.folded
    && !me.all_in && !view.you.sitting_out && me.status === "active";
}

/** Off-turn the server sends no `legal`, so the bar shows an estimate from the seats' bets (the server's own formula;
 *  the last raise size is guessed from the two biggest bets). Only for display and early clears: on your turn the real
 *  `legal` decides. */
export function offTurnLegal(view: View): Legal | null {
  const me = view.seats.find((s) => s.you);
  if (!me || !view.hand) return null;
  const bets = view.seats.filter((s) => s.in_hand).map((s) => s.bet ?? 0);
  const top = Math.max(0, ...bets);
  const second = [...new Set(bets)].sort((a, b) => b - a)[1] ?? 0;
  const bb = view.game?.blinds[1] ?? 0;
  const myBet = me.bet ?? 0;
  const call = Math.min(Math.max(0, top - myBet), me.stack);
  const can = me.stack > call;
  const maxTo = myBet + me.stack;
  return { fold: true, check: call === 0, call, bet: top === 0,
    min_raise_to: can ? Math.min(top + Math.max(bb, top - second), maxTo) : null, max_raise_to: can ? maxTo : null };
}

/** Queue `kind` now (the Check/Call button queues a check when it is free, a call otherwise). */
export function makeQueued(kind: "fold" | "checkcall" | "raise", view: View, amount: number | null = null): Queued | null {
  const est = offTurnLegal(view);
  if (!est || !view.hand) return null;
  const k: QueuedKind = kind === "checkcall" ? (est.check ? "check" : "call") : kind;
  return { kind: k, hand: view.hand.hand_no, street: view.hand.street, price: est.call, minRaise: est.min_raise_to,
    amount: k === "raise" ? amount : null };
}

/** What a queued action does with this view's rules: `legal` on your turn, the estimate before it. */
export function queuedAction(q: Queued | null, legal: Legal | null, now: { hand: number; street: string; myTurn: boolean }): QueueStep {
  if (!q) return { do: "wait" };
  if (now.hand !== q.hand) return { do: "clear", reason: clearText(q.kind, "the hand ended") };
  if (!legal) return { do: "wait" };
  switch (q.kind) {
    case "fold":
      return now.myTurn ? { do: "send", action: legal.check ? "check" : "fold" } : { do: "wait" };
    case "check":
      if (legal.call > 0) return { do: "clear", reason: clearText("check", "someone bet") };
      return now.myTurn ? { do: "send", action: "check" } : { do: "wait" };
    case "call":
      if (legal.call !== q.price) {
        const why = legal.call > q.price ? "the bet went up" : now.street !== q.street ? "new street" : "the price changed";
        return { do: "clear", reason: clearText("call", why) };
      }
      return now.myTurn ? { do: "send", action: "call" } : { do: "wait" };
    case "raise": {
      if (!now.myTurn) return { do: "wait" };
      const a = q.amount;
      if (legal.min_raise_to == null || legal.max_raise_to == null) return { do: "clear", reason: clearText("raise", "you can't raise now") };
      if (a == null || !Number.isInteger(a) || a < legal.min_raise_to) return { do: "clear", reason: clearText("raise", `the minimum is now ${legal.min_raise_to}`) };
      if (a > legal.max_raise_to) return { do: "clear", reason: clearText("raise", "you don't have that many chips") };
      return { do: "send", action: legal.bet ? "bet" : "raise", amount: a };
    }
  }
}

export type QueueTick = { queued: Queued | null; last: TurnKey; send?: { hand_id: number; seq: number; action: Action; amount?: number };
  note?: string; turn: boolean };

/** One view through the queue: fires once on the first view of a new turn (with that view's hand_id/seq), clears on
 *  hand end, fold, all in or sit-out, and clears early off-turn when a check or call no longer holds. `turn` is true when
 *  a new turn starts with nothing sent (play the your-turn sound). */
export function stepQueue(q: Queued | null, last: TurnKey, view: View): QueueTick {
  const h = view.hand;
  const myTurn = !!h && !!view.you.legal && view.to_act?.seat === view.you.seat && h.phase === "betting";
  if (q && (!h || h.hand_no !== q.hand || h.phase !== "betting")) return { queued: null, last, note: clearText(q.kind, "the hand ended"), turn: false };
  if (q && !canQueue(view) && !myTurn) {
    const me = view.seats.find((s) => s.you);
    const why = view.you.sitting_out ? "check-fold mode is on" : me?.folded ? "you folded" : me?.all_in ? "you're all in" : "you're not in the hand";
    return { queued: null, last, note: clearText(q.kind, why), turn: false };
  }
  if (!myTurn || !h) {
    const st = queuedAction(q, offTurnLegal(view), { hand: h?.hand_no ?? -1, street: h?.street ?? "", myTurn: false });
    return st.do === "clear" ? { queued: null, last, note: st.reason, turn: false } : { queued: q, last, turn: false };
  }
  if (last && (h.hand_no < last.hand || (h.hand_no === last.hand && h.seq <= last.seq))) return { queued: q, last, turn: false };
  const key = { hand: h.hand_no, seq: h.seq };
  const st = queuedAction(q, view.you.legal!, { hand: h.hand_no, street: h.street, myTurn: true });
  if (st.do === "send") return { queued: null, last: key, turn: false,
    send: { hand_id: h.hand_no, seq: h.seq, action: st.action, ...(st.amount != null ? { amount: st.amount } : {}) } };
  if (st.do === "clear") return { queued: null, last: key, note: st.reason, turn: true };
  return { queued: q, last: key, turn: true };
}
