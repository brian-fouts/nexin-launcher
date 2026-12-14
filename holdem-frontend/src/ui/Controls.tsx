import { memo, useEffect, useState } from "react";
import type { Action, View } from "../net/protocol";
import { clampRaise, presets, raiseLabel } from "../game/betMath";
import { formatChips } from "../game/layout";
import { EMOTE_ICONS, TEASE_ICONS } from "../audio/sounds";
import { actionKey, emoteKey } from "../game/keys";
import { loadTease, nextTease, saveTease, type Menus } from "../game/reactions";

export type Pre = "none" | "check_fold" | "call_any";

/** What a pre-action turns into when your turn comes (client-side only). */
export function preAction(pre: Pre, legal: { check: boolean; call: number }): Action | null {
  if (pre === "check_fold") return legal.check ? "check" : "fold";
  if (pre === "call_any") return legal.check ? "check" : "call";
  return null;
}

export const renders = { actionBar: 0, emotes: 0, tease: 0 }; // HQ8 render-counter tests

// The bottom bar (H1): a fixed height and fixed-width groups, nothing wraps. The action group always has the same
// three slots on the left (hand name + check-fold, the off-turn hint, Fold/Call) and the raise block on the right;
// a slot with nothing to show stays, empty.
export const ActionBar = memo(function ActionBar({ view, act, pre, setPre, send }: { view: View; act: (a: Action, amount?: number) => void;
  pre: Pre; setPre: (p: Pre) => void; send: (m: { type: "sit_in" | "sit_out" | "show" }) => void }) {
  renders.actionBar++;
  const legal = view.you.legal;
  const me = view.seats.find((s) => s.you);
  const myTurn = !!legal && view.to_act?.seat === view.you.seat;
  const [amount, setAmount] = useState(0);
  useEffect(() => { if (legal?.min_raise_to) setAmount(legal.min_raise_to); }, [legal?.min_raise_to, view.hand?.seq]);
  useEffect(() => {
    if (!myTurn) return;
    const onKey = (e: KeyboardEvent) => {
      const k = actionKey(e);
      if (!k || !legal) return;
      if (k === "f") act("fold");
      else if (k === "c") act(legal.check ? "check" : "call");
      else if (k === "r" && legal.min_raise_to != null) act(legal.bet ? "bet" : "raise", clampRaise(amount, legal));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [myTurn, legal, amount, act]);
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
  if (!myTurn || !legal) {
    const inHand = me.in_hand && !me.folded && !me.all_in && view.hand?.phase !== "done";
    return (
      <div className="actions">
        <div className="act-left">
          <div className="act-info"><span className="hand-name" title={handName}>{handName}</span>
            <button className="btn ghost tiny" onClick={() => send({ type: "sit_out" })}
              title="Stay in, checking when it's free and folding when it would cost chips">Check-fold mode</button></div>
          <div className="act-hint" />
          <div className="act-btns">
            {inHand && (<>
              <label className="pre"><input type="checkbox" checked={pre === "check_fold"} onChange={(e) => setPre(e.target.checked ? "check_fold" : "none")} />Check/Fold</label>
              <label className="pre"><input type="checkbox" checked={pre === "call_any"} onChange={(e) => setPre(e.target.checked ? "call_any" : "none")} />Call any</label>
            </>)}
          </div>
        </div>
        <div className="act-raise" />
      </div>
    );
  }
  const pot = view.hand?.pot ?? 0;
  const ps = presets(legal, pot, me.bet ?? 0);
  const to = clampRaise(amount, legal);
  return (
    <div className="actions mine">
      <div className="act-left">
        <div className="act-info"><span className="hand-name" title={handName}>{handName}</span></div>
        <div className="act-hint" />
        <div className="act-btns">
          <button className="btn danger" onClick={() => act("fold")} title="F">Fold</button>
          <button className="btn call" onClick={() => act(legal.check ? "check" : "call")} title="C">
            {legal.check ? "Check" : `Call ${formatChips(legal.call)}`}</button>
        </div>
      </div>
      <div className="act-raise">
        {legal.min_raise_to != null && legal.max_raise_to != null && (<>
          <div className="presets">{ps.map((p) => <button key={p.label} className="chip-btn" onClick={() => setAmount(p.to)}>{p.label}</button>)}</div>
          <div className="raise-row">
            <input type="range" min={legal.min_raise_to} max={legal.max_raise_to} step={1} value={to}
                   onChange={(e) => setAmount(Number(e.target.value))} />
            <input type="number" className="amount" value={to} min={legal.min_raise_to} max={legal.max_raise_to}
                   onChange={(e) => setAmount(Number(e.target.value))} onKeyDown={(e) => e.stopPropagation()} />
            <button className="btn raise-btn" onClick={() => act(legal.bet ? "bet" : "raise", to)} title="R">{raiseLabel(legal, to)}</button>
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
