import type { View } from "../net/protocol";
import type { Store } from "../game/store";

/** The lobby before the first hand; names are JSX text only (S8). */
export function Waiting({ view, store, start }: { view: View; store: Store; start: () => void }) {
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
      <details className="schedule"><summary>Blind schedule</summary>
        <table><tbody>{sched.slice(0, 12).map((l) => <tr key={l.level}><td>Level {l.level}</td><td>{l.sb}/{l.bb}</td><td>{l.ante ? `ante ${l.ante}` : ""}</td></tr>)}</tbody></table>
      </details>
    </div>
  );
}
