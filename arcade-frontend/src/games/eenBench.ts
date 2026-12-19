// Een's bench and motion-review scene (tech F6, plan step 6): no server. The heaviest table (your 25-card hand, three
// opponents holding 25 each, the discard and the pile) driven by a fixed script of server-shaped views and fx: the
// deal, an opponent's play, your draw, your play, a Draw Two stack answered and taken, a Wild and its colour, an Een!
// call and a Catch. Pure (tested); eenBenchPage.ts feeds it to the real client.
import { ALL_KEYS } from "./eenAtlas";
import type { EenView, Seat } from "./eenLogic";

export interface BenchStep { view: EenView; fx: any[] }

const FACES = ALL_KEYS.filter((k) => k !== "back" && !k.startsWith("w_"));

/** The script's state after `i` steps (deterministic). `big`: 25-card hands (the F2 scene), else 7 (the deal). */
export function benchSteps(big = true): BenchStep[] {
  const n0 = big ? 25 : 7;
  let hand = Array.from({ length: n0 }, (_, i) => FACES[(i * 7) % FACES.length]);
  const seats: Seat[] = [
    { id: "p1", n: "You", c: n0, een: false, bot: false }, { id: "p2", n: "Rusty", c: n0, een: false, bot: true },
    { id: "p3", n: "Mira", c: n0, een: false, bot: true }, { id: "p4", n: "Bram", c: n0, een: false, bot: true }];
  let hist = ["a3"], pile = 40, // big hands use most of the deck: as after a reshuffle, so the pile shows
    turn = "p1", color = "a", stack = 0, pick = false;
  const out: BenchStep[] = [];
  const snap = (fx: any[], can: string[] = []) => {
    seats[0].c = hand.length;
    out.push({ fx, view: {
      turn, left: turn === "p1" ? 58 : 20, dir: 1, color, stack, pick, top: hist[hist.length - 1], hist: hist.slice(-6), pile,
      seats: seats.map((s) => ({ ...s })), win: [], over: false, winner: null,
      me: { id: "p1", hand: [...hand], called: false, drawn: null, pick: pick && turn === "p1", can: turn === "p1" && !pick ? can : [],
        een_ok: false, catch_ok: false, msg: null },
    } });
  };
  const fits = (k: string) => { const top = hist[hist.length - 1]; return k === "w" || k[0] === color || (!top.startsWith("w") && k.slice(1) === top.slice(1)); };
  const canOf = () => hand.filter((k) => (stack ? k.endsWith("D2") : fits(k)));
  const opp = (who: string, card: string) => {
    const s = seats.find((x) => x.id === who)!; s.c--; hist.push(card); color = card[0] === "w" ? color : card[0];
    return { k: "play", who, card };
  };
  snap([{ k: "deal", dealer: "p4" }, { k: "turn", who: "p1" }], canOf());
  // you draw one (it does not fit): the turn passes to Rusty
  hand.push("m8"); pile--; turn = "p2"; snap([{ k: "drew", who: "p1", n: 1, why: "draw" }, { k: "got", to: "p1", cards: ["m8"] }, { k: "turn", who: "p2" }]);
  // Rusty plays an amber 9, Mira a jade 9, Bram a Draw Two: your turn with a stack of 2
  turn = "p3"; snap([opp("p2", "a9"), { k: "turn", who: "p3" }]);
  turn = "p4"; snap([opp("p3", "j9"), { k: "turn", who: "p4" }]);
  stack = 2; turn = "p1"; snap([opp("p4", "jD2"), { k: "turn", who: "p1" }], canOf());
  // you answer with a Draw Two; Rusty takes the stack of 4
  const d2 = hand.find((k) => k.endsWith("D2")) ?? hand[0];
  hand.splice(hand.indexOf(d2), 1); hist.push(d2); color = d2[0]; stack = 4; turn = "p2";
  snap([{ k: "play", who: "p1", card: d2 }, { k: "turn", who: "p2" }]);
  seats[1].c += 4; pile -= 4; stack = 0; turn = "p3";
  snap([{ k: "drew", who: "p2", n: 4, why: "stack" }, { k: "turn", who: "p3" }]);
  // Mira plays a Wild and picks amethyst; Bram plays amethyst 5; your turn
  pick = true; snap([opp("p3", "w")]);
  pick = false; hist[hist.length - 1] = "w_m"; color = "m"; turn = "p4"; snap([{ k: "color", who: "p3", color: "m" }, { k: "turn", who: "p4" }]);
  turn = "p1"; snap([opp("p4", "m5"), { k: "turn", who: "p1" }], canOf());
  // you play your first fitting card
  const mine = canOf()[0] ?? hand[0];
  hand.splice(hand.indexOf(mine), 1); hist.push(mine); color = mine[0] === "w" ? color : mine[0]; turn = "p2";
  if (mine === "w") { pick = true; turn = "p1"; }
  snap([{ k: "play", who: "p1", card: mine }, { k: "turn", who: turn }]);
  pick = false;
  // Rusty forgets Een! and is caught: +2
  seats[1].c += 2; pile -= 2; turn = "p3";
  snap([{ k: "caught", who: "p2", by: "p1", n: 2 }, { k: "drew", who: "p2", n: 2, why: "catch" }, { k: "turn", who: "p3" }]);
  return out;
}
