// Feedback d5d6408b step 2: queued actions (HQ1-HQ4). Pure rules, table-tested.
import { describe, expect, it } from "vitest";
import { canQueue, makeQueued, offTurnLegal, queuedAction, stepQueue, type Queued } from "./queue";
import { LEGAL_CALL, table } from "../testkit/fixtures";
import type { Legal } from "../net/protocol";

const L = (o: Partial<Legal> = {}): Legal => ({ ...LEGAL_CALL, ...o });
const q = (kind: Queued["kind"], o: Partial<Queued> = {}): Queued =>
  ({ kind, hand: 3, street: "preflop", price: 20, minRaise: 40, amount: kind === "raise" ? 100 : null, ...o });
const turn = { hand: 3, street: "preflop", myTurn: true };
const off = { ...turn, myTurn: false };

describe("queuedAction: each rule", () => {
  it("fold folds, or checks when checking is free", () => {
    expect(queuedAction(q("fold"), L(), turn)).toEqual({ do: "send", action: "fold" });
    expect(queuedAction(q("fold"), L({ check: true, call: 0 }), turn)).toEqual({ do: "send", action: "check" });
    expect(queuedAction(q("fold"), L(), off)).toEqual({ do: "wait" });
  });
  it("a queued check is cleared if someone bets", () => {
    expect(queuedAction(q("check", { price: 0 }), L({ check: true, call: 0 }), turn)).toEqual({ do: "send", action: "check" });
    expect(queuedAction(q("check", { price: 0 }), L({ call: 50 }), off)).toEqual({ do: "clear", reason: "Queued check cleared: someone bet" });
    expect(queuedAction(q("check", { price: 0 }), L({ call: 50 }), turn).do).toBe("clear");
  });
  it("a queued call is cleared if the price changed, a new street included", () => {
    expect(queuedAction(q("call"), L({ call: 20 }), turn)).toEqual({ do: "send", action: "call" });
    expect(queuedAction(q("call"), L({ call: 60 }), off)).toEqual({ do: "clear", reason: "Queued call cleared: the bet went up" });
    expect(queuedAction(q("call"), L({ call: 0, check: true }), { ...off, street: "flop" }))
      .toEqual({ do: "clear", reason: "Queued call cleared: new street" });
    expect(queuedAction(q("call"), L({ call: 10 }), turn)).toEqual({ do: "clear", reason: "Queued call cleared: the price changed" });
  });
  it("a queued raise fires only with a whole number inside the turn's limits", () => {
    expect(queuedAction(q("raise"), L(), turn)).toEqual({ do: "send", action: "raise", amount: 100 });
    expect(queuedAction(q("raise"), L({ bet: true }), turn)).toEqual({ do: "send", action: "bet", amount: 100 });
    expect(queuedAction(q("raise"), L({ min_raise_to: 200 }), turn)).toEqual({ do: "clear", reason: "Queued raise cleared: the minimum is now 200" });
    expect(queuedAction(q("raise"), L({ max_raise_to: 80 }), turn)).toEqual({ do: "clear", reason: "Queued raise cleared: you don't have that many chips" });
    expect(queuedAction(q("raise", { amount: 100.5 }), L(), turn).do).toBe("clear");
    expect(queuedAction(q("raise"), L({ min_raise_to: null, max_raise_to: null }), turn)).toEqual({ do: "clear", reason: "Queued raise cleared: you can't raise now" });
    expect(queuedAction(q("raise"), L({ min_raise_to: 200 }), off)).toEqual({ do: "wait" }); // only the real limits decide
  });
  it("a new hand clears anything", () => {
    for (const k of ["fold", "check", "call", "raise"] as const) expect(queuedAction(q(k), L(), { ...turn, hand: 4 }).do).toBe("clear");
  });
});

describe("off-turn estimate and queue context (HQ2)", () => {
  it("the price and limits come from the seats' bets", () => {
    const v = table({ toAct: 2, bets: { 1: 10, 2: 20 } });
    expect(offTurnLegal(v)).toEqual({ fold: true, check: false, call: 20, bet: false, min_raise_to: 40, max_raise_to: 1480 });
    expect(offTurnLegal(table({ toAct: 2, bets: { 1: 10, 2: 20, 3: 60 } }))).toMatchObject({ call: 60, min_raise_to: 100 });
    expect(offTurnLegal(table({ toAct: 2, street: "flop" }))).toMatchObject({ check: true, call: 0, bet: true, min_raise_to: 20 });
    expect(offTurnLegal(table({ toAct: 2, bets: { 1: 2000 }, stacks: { 0: 300 } }))).toMatchObject({ call: 300, min_raise_to: null });
  });
  it("queue time records hand, street, price and min raise; Check/Call picks check when free", () => {
    expect(makeQueued("checkcall", table({ toAct: 2, bets: { 2: 20 } })))
      .toEqual({ kind: "call", hand: 3, street: "preflop", price: 20, minRaise: 40, amount: null });
    expect(makeQueued("checkcall", table({ toAct: 2, street: "flop" }))!.kind).toBe("check");
    expect(makeQueued("raise", table({ toAct: 2, bets: { 2: 20 } }), 120)!.amount).toBe(120);
    expect(canQueue(table({ toAct: 2 }))).toBe(true);
    expect(canQueue(table({ toAct: 2, folded: [0] }))).toBe(false);
  });
});

describe("stepQueue: fires once, with the turn's own hand_id/seq (HQ2, HQ3)", () => {
  const mine = (seq: number, legal: Legal = LEGAL_CALL, hand = 3) => table({ toAct: 0, legal, seq, hand, bets: { 2: 20 } });

  it("5 identical turn views send once, then the queue is empty", () => {
    let st = { queued: q("call") as Queued | null, last: null as { hand: number; seq: number } | null };
    const sends = [];
    for (let i = 0; i < 5; i++) {
      const r = stepQueue(st.queued, st.last, mine(7));
      if (r.send) sends.push(r.send);
      st = r;
    }
    expect(sends).toEqual([{ hand_id: 3, seq: 7, action: "call" }]);
    expect(st.queued).toBeNull();
  });

  it("a view for an older seq after a newer one sends nothing", () => {
    const r1 = stepQueue(null, null, mine(9));
    expect(r1.turn).toBe(true); // the your-turn sound, nothing queued
    const r2 = stepQueue(q("call"), r1.last, mine(8));
    expect(r2.send).toBeUndefined();
    expect(r2.queued).not.toBeNull();
    expect(stepQueue(q("call"), r1.last, mine(9)).send).toBeUndefined(); // same turn again: already handled
    expect(stepQueue(q("call"), r1.last, mine(2, LEGAL_CALL, 4)).send).toBeUndefined(); // stale: hand 4 queue is hand 3 anyway
  });

  it("cleared with a reason on hand end, fold and sit-out; kept while waiting", () => {
    const v = table({ toAct: 2, bets: { 2: 20 } });
    expect(stepQueue(q("call"), null, v)).toMatchObject({ queued: q("call"), turn: false });
    expect(stepQueue(q("call"), null, table({ toAct: 2, hand: 4, bets: { 2: 20 } }))).toMatchObject({ queued: null, note: "Queued call cleared: the hand ended" });
    const done = table({ toAct: 2, bets: { 2: 20 } });
    done.hand!.phase = "done";
    expect(stepQueue(q("fold"), null, done).queued).toBeNull();
    expect(stepQueue(q("raise"), null, table({ toAct: 2, folded: [0] }))).toMatchObject({ queued: null, note: "Queued raise cleared: you folded" });
    const away = table({ toAct: 2 });
    away.you.sitting_out = true;
    expect(stepQueue(q("fold"), null, away)).toMatchObject({ queued: null, note: "Queued fold cleared: check-fold mode is on" });
  });

  it("a cleared action on your turn plays the turn cue and says why", () => {
    const r = stepQueue(q("call"), null, mine(7, { ...LEGAL_CALL, call: 80 }));
    expect(r).toMatchObject({ queued: null, note: "Queued call cleared: the bet went up", turn: true });
    expect(r.send).toBeUndefined();
  });
});
