import { useEffect, useState } from "react";
import type { View } from "../net/protocol";
import type { Store } from "../game/store";
import { shareLink, type ShareResult } from "../share";

/** "Invite" in the lobby: share sheet, clipboard ("Link copied" for 2 s) or a read-only link box. */
export function InviteButton({ url, title }: { url: string; title: string }) {
  const [result, setResult] = useState<ShareResult | null>(null);
  useEffect(() => {
    if (result !== "copied") return;
    const t = setTimeout(() => setResult(null), 2000);
    return () => clearTimeout(t);
  }, [result]);
  return (
    <div className="invite">
      <button type="button" className="btn ghost" onClick={() => void shareLink(url, title).then(setResult)}>Invite friends</button>
      {result === "copied" && <span role="status" className="muted"> Link copied</span>}
      {result === "manual" && <input readOnly aria-label="Invite link" value={url} size={Math.min(url.length, 40)} autoFocus
        onFocus={(e) => e.currentTarget.select()} />}
    </div>
  );
}

/** The lobby before the first hand; names are JSX text only (S8). */
export function Waiting({ view, store, start, invite }: { view: View; store: Store; start: () => void; invite: string | null }) {
  const s = store.hello!.settings;
  const sched = store.hello!.schedule;
  const canStart = view.you.host && view.seats.length >= 2;
  return (
    <div className="waiting">
      <img className="waiting-logo" src="/nexin-logo.png" alt="Nexin" />
      <h1>Texas Hold'em</h1>
      <p className="muted">No-limit · {s.starting_chips} chips each · blinds up {s.blind_minutes ? `every ${s.blind_minutes} min` : "never"} ·
        {" "}{s.action_seconds}s to act{s.antes ? " · antes" : ""}</p>
      <div className="seated">
        {view.seats.map((p) => <div key={p.seat} className="seated-p" style={{ borderColor: p.color }}>
          <b style={{ color: p.color }}>{p.name}</b>{p.host && <small> host</small>}</div>)}
        {Array.from({ length: Math.max(0, view.max_players - view.seats.length) }).map((_, i) => <div key={`e${i}`} className="seated-p empty">open seat</div>)}
      </div>
      {canStart ? <button className="btn start" onClick={start}>Start the game</button>
        : <p className="muted">{view.you.host ? "Waiting for at least one more player…" : "Waiting for the host to start…"} The game also starts when every seat is taken.</p>}
      {invite && <InviteButton url={invite} title="Play Texas Hold'em with me" />}
      <details className="schedule"><summary>Blind schedule</summary>
        <table><tbody>{sched.slice(0, 12).map((l) => <tr key={l.level}><td>Level {l.level}</td><td>{l.sb}/{l.bb}</td><td>{l.ante ? `ante ${l.ante}` : ""}</td></tr>)}</tbody></table>
      </details>
    </div>
  );
}
