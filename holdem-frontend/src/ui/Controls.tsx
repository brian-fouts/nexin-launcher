import { memo, useEffect, useState } from "react";
import type { Action, View } from "../net/protocol";
import { clampRaise, presets, raiseLabel } from "../game/betMath";
import { formatChips } from "../game/layout";
import { EMOTE_ICONS, TEASE_ICONS } from "../audio/sounds";
import { actionKey, emoteKey } from "../game/keys";
import { canQueue, offTurnLegal, type Queued } from "../game/queue";
import { loadTease, nextTease, saveTease, type Menus } from "../game/reactions";

export const renders = { actionBar: 0, emotes: 0, tease: 0 }; // HQ8 render-counter tests

// The bottom bar (H1): a fixed height and fixed-width groups, nothing wraps. The action group always has the same
// three slots on the left (hand name + check-fold, the off-turn hint, Fold/Call) and the raise block on the right;
// a slot with nothing to show stays, empty.
export type QueueKind = "fold" | "checkcall" | "raise";
export const OFF_TURN_HINT = "Not your turn: click to queue";

/** On your turn the buttons act. Off-turn, in a hand, the same buttons queue (H3: the queued one is shown pressed,
 *  clicking it again clears it), with the raise controls in place on the estimated limits (H4). */
export const ActionBar = memo(function ActionBar({ view, act, queued, queue, send }: { view: View;
  act: (a: Action, amount?: number) => void; queued: Queued | null; queue: (k: QueueKind | null, amount?: number) => void;
  send: (m: { type: "sit_in" | "sit_out" | "show" }) => void }) {
  renders.actionBar++;
  const me = view.seats.find((s) => s.you);
  const myTurn = !!view.you.legal && view.to_act?.seat === view.you.seat;
  const queueing = !myTurn && canQueue(view);
  const legal = myTurn ? view.you.legal! : queueing ? offTurnLegal(view) : null;
  const [amount, setAmount] = useState(0);
  const handNo = view.hand?.hand_no;
  // a fresh amount for each hand and each turn (a queued raise keeps its own amount)
  useEffect(() => { if (legal?.min_raise_to) setAmount(legal.min_raise_to); }, [handNo, myTurn]); // eslint-disable-line react-hooks/exhaustive-deps
  const to = legal ? clampRaise(queued?.kind === "raise" && queued.amount != null ? queued.amount : amount, legal) : 0;
  const isQ = (k: QueueKind) => !!queued && (k === "checkcall" ? queued.kind === "check" || queued.kind === "call" : queued.kind === k);
  const press = (k: QueueKind, amt?: number) => queue(isQ(k) ? null : k, amt);
  const setTo = (a: number) => { setAmount(a); if (queued?.kind === "raise" && legal) queue("raise", clampRaise(a, legal)); };
  const fold = () => (myTurn ? act("fold") : press("fold"));
  const checkCall = () => (myTurn ? act(legal!.check ? "check" : "call") : press("checkcall"));
  const raise = () => (myTurn ? act(legal!.bet ? "bet" : "raise", to) : press("raise", to));
  useEffect(() => {
    if (!legal || (!myTurn && !queueing)) return;
    const onKey = (e: KeyboardEvent) => {
      const k = actionKey(e);
      if (k === "f") fold();
      else if (k === "c") checkCall();
      else if (k === "r" && legal.min_raise_to != null) raise();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  if (!me || view.state !== "playing") return <div className="actions" />;
  if (view.you.sitting_out) {
    return <div className="actions"><span className="act-msg muted">Check-fold mode: you check when it's free and fold when it would cost chips.</span>
      <button className="btn primary" onClick={() => send({ type: "sit_in" })}>I'm back</button></div>;
  }
  if (me.status === "out") return <div className="actions"><span className="act-msg muted">You're out. Stay and watch, chat and react!</span></div>;
  if (view.you.can_show) {
    return <div className="actions"><button className="btn" onClick={() => send({ type: "show" })}>Show my cards</button>
      <span className="act-msg hand-name">{view.you.hand_name}</span></div>;
  }
  const handName = view.you.hand_name && !me.folded ? view.you.hand_name : "";
  const ps = legal ? presets(legal, view.hand?.pot ?? 0, me.bet ?? 0) : [];
  const on = (k: QueueKind) => (isQ(k) ? " on" : "");
  return (
    <div className={`actions${myTurn ? " mine" : ""}`}>
      <div className="act-left">
        <div className="act-info"><span className="hand-name" title={handName}>{handName}</span>
          {!myTurn && <button className="btn ghost tiny" onClick={() => send({ type: "sit_out" })}
            title="Stay in, checking when it's free and folding when it would cost chips">Check-fold mode</button>}</div>
        <div className="act-hint">{queueing ? OFF_TURN_HINT : ""}</div>
        <div className="act-btns">
          {legal && (<>
            <button className={`btn danger${on("fold")}`} aria-pressed={!myTurn && isQ("fold")} onClick={fold} title="F">Fold</button>
            <button className={`btn call${on("checkcall")}`} aria-pressed={!myTurn && isQ("checkcall")} onClick={checkCall} title="C">
              {legal.check ? "Check" : `Call ${formatChips(legal.call)}`}</button>
          </>)}
        </div>
      </div>
      <div className="act-raise">
        {legal && legal.min_raise_to != null && legal.max_raise_to != null && (<>
          <div className="presets">{ps.map((p) => <button key={p.label} className="chip-btn" onClick={() => setTo(p.to)}>{p.label}</button>)}</div>
          <div className="raise-row">
            <input type="range" min={legal.min_raise_to} max={legal.max_raise_to} step={1} value={to}
                   onChange={(e) => setTo(Number(e.target.value))} />
            <input type="number" className="amount" value={to} min={legal.min_raise_to} max={legal.max_raise_to}
                   onChange={(e) => setTo(Number(e.target.value))} onKeyDown={(e) => e.stopPropagation()} />
            <button className={`btn raise-btn${on("raise")}`} aria-pressed={!myTurn && isQ("raise")} onClick={raise} title="R">{raiseLabel(legal, to)}</button>
          </div>
        </>)}
      </div>
    </div>
  );
});

/** The reactions group: a fixed 2 x 6 emote tile grid and the tease tiles. Nothing pops up over the table. */
export function Reactions({ menus, teaseTarget, tease, emote }: { menus: Menus; teaseTarget: string | null;
  tease: (sound: string) => void; emote: (id: string) => void }) {
  return (
    <div className="reactions">
      <EmoteGrid emotes={menus.emotes} emote={emote} />
      <TeaseTiles teases={menus.teases} target={teaseTarget} tease={tease} />
    </div>
  );
}

export const EmoteGrid = memo(function EmoteGrid({ emotes, emote }: { emotes: Record<string, string>; emote: (id: string) => void }) {
  renders.emotes++;
  const ids = Object.keys(emotes).filter((id) => id in EMOTE_ICONS).slice(0, 12);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const n = emoteKey(e);
      const id = n ? ids[n - 1] : undefined;
      if (id) { e.preventDefault(); emote(id); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ids.join(), emote]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="emotes" role="group" aria-label="Emotes (Alt+1…9)">
      {ids.map((id, i) => (
        <button key={id} className="tile" data-emote={id} onClick={() => emote(id)} aria-label={emotes[id]}
                title={`${emotes[id]}${i < 9 ? ` (Alt+${i + 1})` : ""}`}>{EMOTE_ICONS[id]}</button>))}
    </div>
  );
});

/** Tease: the button teases whoever is taking too long (dimmed until then); the tile under it picks the sound by
 *  cycling to the next one on each click (HQ7: saved in one versioned key). */
export const TeaseTiles = memo(function TeaseTiles({ teases, target, tease }: { teases: Record<string, string>;
  target: string | null; tease: (sound: string) => void }) {
  renders.tease++;
  const [sound, setSound] = useState(() => loadTease(teases));
  const cycle = () => { const n = nextTease(sound, teases); setSound(n); saveTease(n); };
  return (
    <div className="tease">
      <button className={`btn tease-btn${target ? " ready" : ""}`} disabled={!target} onClick={() => target && tease(sound)}
              title={target ? `Tease ${target}: ${teases[sound]}` : "Tease whoever takes too long to act"}>
        <span className="tease-who">{target ? `Hurry up, ${target}!` : "Hurry up!"}</span></button>
      <button className="tile tease-pick" onClick={cycle} data-sound={sound} title={`Tease sound: ${teases[sound]} (click for the next)`}
              aria-label={`Tease sound: ${teases[sound]}`}>
        <span>{TEASE_ICONS[sound]}</span><small>{teases[sound]}</small></button>
    </div>
  );
});
