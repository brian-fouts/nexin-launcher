import { useEffect, useState } from "react";
import type { Action, View } from "../net/protocol";
import { clampRaise, presets, raiseLabel } from "../game/betMath";
import { formatChips } from "../game/layout";
import { EMOTE_ICONS, TEASE_ICONS } from "../audio/sounds";

export type Pre = "none" | "check_fold" | "call_any";

/** What a pre-action turns into when your turn comes (client-side only). */
export function preAction(pre: Pre, legal: { check: boolean; call: number }): Action | null {
  if (pre === "check_fold") return legal.check ? "check" : "fold";
  if (pre === "call_any") return legal.check ? "check" : "call";
  return null;
}

export function ActionBar({ view, act, pre, setPre, send }: { view: View; act: (a: Action, amount?: number) => void;
  pre: Pre; setPre: (p: Pre) => void; send: (m: { type: "sit_in" | "sit_out" | "show" }) => void }) {
  const legal = view.you.legal;
  const me = view.seats.find((s) => s.you);
  const myTurn = !!legal && view.to_act?.seat === view.you.seat;
  const [amount, setAmount] = useState(0);
  useEffect(() => { if (legal?.min_raise_to) setAmount(legal.min_raise_to); }, [legal?.min_raise_to, view.hand?.seq]);
  useEffect(() => {
    if (!myTurn) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT" || e.altKey || e.metaKey || e.ctrlKey || !legal) return;
      const k = e.key.toLowerCase();
      if (k === "f") act("fold");
      else if (k === "c") act(legal.check ? "check" : "call");
      else if (k === "r" && legal.min_raise_to != null) act(legal.bet ? "bet" : "raise", clampRaise(amount, legal));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [myTurn, legal, amount, act]);
  if (!me || view.state !== "playing") return null;
  if (view.you.sitting_out) {
    return <div className="actions"><span className="muted">Check-fold mode: you check when it's free and fold when it would cost chips.</span>
      <button className="btn primary" onClick={() => send({ type: "sit_in" })}>I'm back</button></div>;
  }
  if (me.status === "out") return <div className="actions"><span className="muted">You're out. Stay and watch, chat and react!</span></div>;
  if (view.you.can_show) {
    return <div className="actions"><button className="btn" onClick={() => send({ type: "show" })}>Show my cards</button>
      <span className="muted">{view.you.hand_name}</span></div>;
  }
  if (!myTurn || !legal) {
    const inHand = me.in_hand && !me.folded && !me.all_in && view.hand?.phase !== "done";
    return (
      <div className="actions">
        {view.you.hand_name && !me.folded && <span className="hand-name">{view.you.hand_name}</span>}
        {inHand && (<>
          <label className="pre"><input type="checkbox" checked={pre === "check_fold"} onChange={(e) => setPre(e.target.checked ? "check_fold" : "none")} />Check/Fold</label>
          <label className="pre"><input type="checkbox" checked={pre === "call_any"} onChange={(e) => setPre(e.target.checked ? "call_any" : "none")} />Call any</label>
        </>)}
        <button className="btn ghost small" onClick={() => send({ type: "sit_out" })}
          title="Stay in, checking when it's free and folding when it would cost chips">Check-fold mode</button>
      </div>
    );
  }
  const pot = view.hand?.pot ?? 0;
  const ps = presets(legal, pot, me.bet ?? 0);
  const to = clampRaise(amount, legal);
  return (
    <div className="actions mine">
      {view.you.hand_name && <span className="hand-name">{view.you.hand_name}</span>}
      <button className="btn danger" onClick={() => act("fold")} title="F">Fold</button>
      <button className="btn call" onClick={() => act(legal.check ? "check" : "call")} title="C">
        {legal.check ? "Check" : `Call ${formatChips(legal.call)}`}</button>
      {legal.min_raise_to != null && legal.max_raise_to != null && (
        <div className="raise">
          <div className="presets">{ps.map((p) => <button key={p.label} className="chip-btn" onClick={() => setAmount(p.to)}>{p.label}</button>)}</div>
          <div className="raise-row">
            <input type="range" min={legal.min_raise_to} max={legal.max_raise_to} step={1} value={to}
                   onChange={(e) => setAmount(Number(e.target.value))} />
            <input type="number" className="amount" value={to} min={legal.min_raise_to} max={legal.max_raise_to}
                   onChange={(e) => setAmount(Number(e.target.value))} onKeyDown={(e) => e.stopPropagation()} />
            <button className="btn raise-btn" onClick={() => act(legal.bet ? "bet" : "raise", to)} title="R">{raiseLabel(legal, to)}</button>
          </div>
        </div>
      )}
    </div>
  );
}

export function Reactions({ view, menus, canTease, tease, emote }: { view: View | null;
  menus: { teases: Record<string, string>; emotes: Record<string, string> }; canTease: boolean;
  tease: (sound: string) => void; emote: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState(false);
  const [sound, setSound] = useState(() => localStorage.getItem("holdem.tease") || "crickets");
  const ids = Object.keys(menus.emotes);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && /^Digit[1-9]$/.test(e.code)) {
        const id = ids[Number(e.code.slice(5)) - 1];
        if (id) { e.preventDefault(); emote(id); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ids, emote]);
  const target = view?.seats.find((s) => s.seat === view?.to_act?.seat);
  return (
    <div className="reactions">
      {canTease && target && (
        <div className="tease">
          <button className="btn tease-btn" onClick={() => tease(sound)} title={`Tease ${target.name}: ${menus.teases[sound]}`}>
            {TEASE_ICONS[sound]} Hurry up, {target.name}!</button>
          <button className="btn tease-pick" onClick={() => setPick(!pick)} aria-label="Choose tease sound">▾</button>
          {pick && <div className="menu up">{Object.entries(menus.teases).map(([id, label]) => (
            <button key={id} className={id === sound ? "on" : ""} onClick={() => { setSound(id); localStorage.setItem("holdem.tease", id); setPick(false); }}>
              {TEASE_ICONS[id]} {label}</button>))}</div>}
        </div>
      )}
      <div className="emote">
        <button className="btn emote-btn" onClick={() => setOpen(!open)} title="Emotes (Alt+1…9)">😀 Emote</button>
        {open && <div className="menu up grid">{ids.map((id, i) => (
          <button key={id} onClick={() => { emote(id); setOpen(false); }} title={`${menus.emotes[id]}${i < 9 ? ` (Alt+${i + 1})` : ""}`}>
            <span>{EMOTE_ICONS[id]}</span><small>{menus.emotes[id]}</small></button>))}</div>}
      </div>
    </div>
  );
}
