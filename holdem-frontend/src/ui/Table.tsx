import type { SeatView, View } from "../net/protocol";
import { cardUrl, chipStack, formatChips, seatPositions } from "../game/layout";
import type { Bubble } from "../game/store";
import { EMOTE_ICONS, TEASE_ICONS } from "../audio/sounds";

export function Card({ card, small }: { card?: string | null; small?: boolean }) {
  const url = cardUrl(card);
  return (
    <div className={`card${small ? " small" : ""}${url ? "" : " back"}`}>
      {url ? <img src={url} alt={card ?? ""} draggable={false} /> : <CardBack />}
    </div>
  );
}

/** Our card back: plum with the joystick-and-arch emblem and a cyan/orange border (Nexin brand). */
function CardBack() {
  return (
    <svg viewBox="0 0 70 95" className="card-back-svg" aria-hidden>
      <rect x="1.5" y="1.5" width="67" height="92" rx="7" fill="#621245" stroke="#0F0F0F" strokeWidth="3" />
      <rect x="6" y="6" width="58" height="83" rx="4" fill="none" stroke="#01B9EF" strokeWidth="2.5" />
      <rect x="9.5" y="9.5" width="51" height="76" rx="3" fill="none" stroke="#F3990F" strokeWidth="1.5" />
      <path d="M17 62 A18 18 0 0 1 53 62" fill="none" stroke="#01B9EF" strokeWidth="5" />
      <path d="M22 62 A13 13 0 0 1 48 62" fill="none" stroke="#F3990F" strokeWidth="4" />
      <rect x="33.5" y="38" width="3" height="22" fill="#0F0F0F" />
      <circle cx="35" cy="36" r="7" fill="#E52029" stroke="#0F0F0F" strokeWidth="2" />
      <rect x="25" y="60" width="20" height="6" rx="3" fill="#0F0F0F" />
    </svg>
  );
}

export function Chips({ amount }: { amount: number }) {
  if (!amount) return null;
  return (
    <div className="chips" title={String(amount)}>
      <div className="chip-stack">
        {chipStack(amount).map((c, i) => <img key={i} src={`/chips/${c}.png`} style={{ bottom: i * 3 }} alt="" draggable={false} />)}
      </div>
      <span>{formatChips(amount)}</span>
    </div>
  );
}

function bubbleIcon(text: string) {
  const id = text.split(": ").pop() ?? "";
  return EMOTE_ICONS[id] ?? TEASE_ICONS[id] ?? "💬";
}

function Seat({ s, view, pos, timer, bubbles }: { s: SeatView; view: View; pos: { x: number; y: number };
  timer: number | null; bubbles: Bubble[] }) {
  const acting = view.to_act?.seat === s.seat;
  const button = view.game?.button === s.seat && view.state === "playing";
  const winner = view.hand?.winners.find((w) => w.seat === s.seat);
  const ring = acting && timer != null ? Math.max(0, Math.min(1, timer)) : null;
  return (
    <div className={`seat${s.you ? " you" : ""}${s.folded ? " folded" : ""}${s.status === "out" ? " out" : ""}${acting ? " acting" : ""}${winner ? " winner" : ""}`}
         style={{ left: `${pos.x}%`, top: `${pos.y}%`, ["--pc" as string]: s.color }}>
      <div className="seat-cards">
        {s.in_hand && !s.folded && (s.cards ? s.cards.map((c) => <Card key={c} card={c} small />) : [0, 1].map((i) => <Card key={i} small />))}
        {s.in_hand && s.folded && s.you && s.cards && s.cards.map((c) => <Card key={c} card={c} small />)}
      </div>
      <div className="seat-plate">
        {ring != null && (
          <svg className="timer" viewBox="0 0 100 100" preserveAspectRatio="none">
            <rect x="2" y="2" width="96" height="96" rx="18" pathLength={100} strokeDasharray={`${ring * 100} 100`} />
          </svg>
        )}
        <div className="seat-name" style={{ color: s.color }}>
          {!s.connected && view.state !== "waiting" && <span className="dc" title="disconnected">⚠</span>}
          {s.name}{s.host && view.state === "waiting" ? " ★" : ""}
        </div>
        <div className="seat-stack">
          {s.status === "out" ? `out · ${s.place ? ordinal(s.place) : ""}` : formatChips(s.stack)}
          {s.all_in && <b className="tag allin">ALL IN</b>}
          {s.status === "sitting_out" && <b className="tag">away</b>}
        </div>
        {winner && <div className="seat-win">+{formatChips(winner.amount)}{winner.hand ? ` · ${winner.hand}` : ""}</div>}
      </div>
      {button && <div className="dealer" title="Dealer button">D</div>}
      {bubbles.map((b) => <div key={b.id} className="bubble" style={{ borderColor: b.color }}>{bubbleIcon(b.text)}<small>{b.text.split(": ")[0]}</small></div>)}
    </div>
  );
}

export function ordinal(n: number) {
  return n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`;
}

export function Table({ view, timer, bubbles }: { view: View; timer: number | null; bubbles: Bubble[] }) {
  const pos = seatPositions(view.max_players, view.you.seat);
  const h = view.hand;
  const winning = h?.phase === "done" && h.winners.length > 0;
  return (
    <div className={`table-wrap${winning ? " glow" : ""}`}>
      <div className="table">
        <div className="rail-outer" />
        <div className="rail-inner" />
        <div className="felt">
          <img className="felt-logo" src="/nexin-logo.png" alt="" draggable={false} />
          <div className="board">
            {[0, 1, 2, 3, 4].map((i) => <div key={i} className="slot">{h?.board[i] && <Card card={h.board[i]} />}</div>)}
          </div>
          {h && h.pot > 0 && (
            <div className="pot">
              <Chips amount={h.pot} />
              {h.pots.length > 1 && <div className="side-pots">{h.pots.map((p, i) => <span key={i}>{i === 0 ? "Main" : `Side ${i}`}: {formatChips(p.amount)}</span>)}</div>}
            </div>
          )}
          {view.state === "playing" && !h && view.draw && <div className="felt-note">Drawing for the button…</div>}
        </div>
      </div>
      {view.seats.filter((s) => s.bet).map((s) => (
        <div key={`b${s.seat}`} className="seat-bet" style={{ left: `${pos[s.seat].x + (50 - pos[s.seat].x) * 0.36}%`, top: `${pos[s.seat].y + (50 - pos[s.seat].y) * 0.42}%` }}>
          <Chips amount={s.bet!} /></div>))}
      {view.seats.map((s) => <Seat key={s.seat} s={s} view={view} pos={pos[s.seat]} timer={timer} bubbles={bubbles.filter((b) => b.seat === s.seat)} />)}
      <div className="watcher-bubbles">{bubbles.filter((b) => b.seat == null).map((b) => <div key={b.id} className="bubble float" style={{ borderColor: b.color }}>{bubbleIcon(b.text)}<small>{b.text.split(": ")[0]}</small></div>)}</div>
    </div>
  );
}
