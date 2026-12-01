import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { LAUNCHER_URL, isSafeRedirect, parse, websocketUrl, type Action, type ClientMessage, type View } from "./net/protocol";
import { initial, reduce, secondsUntil, type Store } from "./game/store";
import { clock, formatChips } from "./game/layout";
import { isMuted, play, setMuted, soundsFor } from "./audio/sounds";
import { ordinal, Table } from "./ui/Table";
import { SidePanel } from "./ui/Panels";
import { ActionBar, preAction, Reactions, type Pre } from "./ui/Controls";

export default function App() {
  const [store, dispatch] = useReducer((s: Store, m: Parameters<typeof reduce>[1]) => reduce(s, m), initial);
  const ws = useRef<WebSocket | null>(null);
  const [, tick] = useState(0);
  const [pre, setPre] = useState<Pre>("none");
  const [muted, setMutedState] = useState(isMuted());
  const [showSide, setShowSide] = useState(false);
  const url = websocketUrl(window.location, new URLSearchParams(window.location.search));
  const lastTurn = useRef<string>("");

  const send = useCallback((m: ClientMessage) => {
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify(m));
  }, []);

  useEffect(() => {
    if (!url) return;
    const sock = new WebSocket(url);
    ws.current = sock;
    sock.onmessage = (ev) => {
      const m = parse(ev.data);
      if (!m) return;
      if (m.type === "redirect") {
        if (isSafeRedirect(m.url)) window.location.href = m.url;
        return;
      }
      if (m.type === "state") for (const s of soundsFor(m.events)) play(s);
      if (m.type === "tease") play(`t_${m.sound}`, { reaction: true });
      if (m.type === "emote") play(`e_${m.id}`, { reaction: true });
      if (m.type === "chat" && !m.emote) play("chat", { volume: 0.3 });
      dispatch(m);
    };
    sock.onclose = () => dispatch({ type: "closed" });
    const ping = window.setInterval(() => send({ type: "ping" }), 20000);
    return () => { window.clearInterval(ping); sock.onclose = null; sock.onmessage = null; sock.close(); };
  }, [url, send]);

  useEffect(() => {
    const t = window.setInterval(() => { tick((n) => n + 1); dispatch({ type: "expire_bubbles", now: Date.now() / 1000 }); }, 250);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (!store.error) return;
    const t = window.setTimeout(() => dispatch({ type: "clear_error" }), 3500);
    return () => window.clearTimeout(t);
  }, [store.error]);

  const view = store.view;
  const act = useCallback((action: Action, amount?: number) => {
    if (!view?.hand) return;
    send({ type: "act", hand_id: view.hand.hand_no, seq: view.hand.seq, action, amount });
    setPre("none");
  }, [view, send]);

  // Your turn: a sound, and pre-actions fire.
  useEffect(() => {
    if (!view?.hand || !view.you.legal || view.to_act?.seat !== view.you.seat) return;
    const key = `${view.hand.hand_no}:${view.hand.seq}`;
    if (lastTurn.current === key) return;
    lastTurn.current = key;
    const a = preAction(pre, view.you.legal);
    if (a) act(a);
    else play("turn", { volume: 0.5 });
  }, [view, pre, act]);
  useEffect(() => { setPre("none"); }, [view?.hand?.hand_no]);

  if (!url) return <Splash title="Texas Hold'em" text="Start or join a table from the launcher." />;
  if (store.fatal && !view) return <Splash title="Can't join" text={store.fatal} />;
  if (!view || !store.hello) return <Splash title="Texas Hold'em" text="Connecting…" />;

  const timer = view.to_act?.deadline ? (secondsUntil(view.to_act.deadline, store) ?? 0) / store.hello.settings.action_seconds : null;
  const teaseLeft = secondsUntil(view.to_act?.tease_at, store);
  const canTease = !!view.to_act && view.to_act.seat !== view.you.seat && teaseLeft != null && teaseLeft <= 0;
  return (
    <div className={`app${showSide ? " side-open" : ""}`}>
      <Header view={view} store={store} muted={muted} toggleMute={() => { setMuted(!muted); setMutedState(!muted); }}
              toggleSide={() => setShowSide(!showSide)} />
      <main className="main">
        {view.state === "waiting" ? <Waiting view={view} store={store} start={() => send({ type: "start" })} />
          : <Table view={view} timer={timer} bubbles={store.bubbles} />}
        {view.state === "ended" && <Results view={view} rematch={() => send({ type: "rematch" })} />}
        {store.error && <div className="toast">{store.error}</div>}
        {store.notice && <div className="toast info" onClick={() => dispatch({ type: "notice", message: "" })}>{store.notice}</div>}
        {store.fatal && <div className="toast">{store.fatal} <a href={LAUNCHER_URL}>Back to the launcher</a></div>}
      </main>
      <SidePanel chat={store.chat} log={store.log} view={view} me={view.you.name} onSend={(text) => send({ type: "chat", text })} />
      <footer className="bottom">
        <ActionBar view={view} act={act} pre={pre} setPre={setPre} send={send} />
        <Reactions view={view} menus={store.hello.menus} canTease={canTease}
                   tease={(sound) => send({ type: "tease", sound })} emote={(id) => send({ type: "emote", id })} />
      </footer>
    </div>
  );
}

function Splash({ title, text }: { title: string; text: string }) {
  return (
    <div className="splash">
      <img src="/nexin-logo.png" alt="Nexin" />
      <h1>{title}</h1>
      <p>{text}</p>
      <a className="btn primary" href={LAUNCHER_URL}>Go to the launcher</a>
    </div>
  );
}

function Header({ view, store, muted, toggleMute, toggleSide }: { view: View; store: Store; muted: boolean;
  toggleMute: () => void; toggleSide: () => void }) {
  const g = view.game;
  const left = secondsUntil(g?.next_level_at, store);
  return (
    <header className="top">
      <a href={LAUNCHER_URL} className="brand" title="Back to the launcher"><img src="/nexin-logo.png" alt="Nexin" /><span>Hold'em</span></a>
      {g && (
        <div className="blinds" title="Blinds">
          <span>Level {g.level}</span>
          <b>{formatChips(g.blinds[0])}/{formatChips(g.blinds[1])}{g.ante ? ` · ante ${formatChips(g.ante)}` : ""}</b>
          {left != null && g.next_blinds && view.state === "playing" &&
            <span className="next">next {formatChips(g.next_blinds[0])}/{formatChips(g.next_blinds[1])} in <b>{clock(left)}</b></span>}
          <span className="muted">Hand #{g.hand_no}</span>
        </div>
      )}
      <div className="top-right">
        {view.watchers.length > 0 && <span className="watchers" title={view.watchers.join(", ")}>👁 {view.watchers.length}</span>}
        <span className="me" style={{ color: view.you.color }}>{view.you.name}{view.you.role === "watcher" ? " (watching)" : ""}</span>
        <button className="btn ghost small" onClick={toggleMute} title="Sound on/off">{muted ? "🔇" : "🔊"}</button>
        <button className="btn ghost small side-toggle" onClick={toggleSide}>💬</button>
      </div>
    </header>
  );
}

function Waiting({ view, store, start }: { view: View; store: Store; start: () => void }) {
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

function Results({ view, rematch }: { view: View; rematch: () => void }) {
  const r = view.result;
  if (!r) return null;
  const mine = view.you.role === "player" && view.seats.some((s) => s.you);
  const accepted = view.rematch?.accepted_names ?? [];
  return (
    <div className="results">
      <h2>{r.reason}</h2>
      <ol>{r.places.filter((p) => p.place).map((p) => <li key={p.name}><b>{ordinal(p.place!)}</b> {p.name}</li>)}</ol>
      {mine && (accepted.includes(view.you.name)
        ? <p className="muted">Rematch: waiting for others ({accepted.join(", ")})…</p>
        : <button className="btn start" onClick={rematch}>{view.rematch ? `Join ${view.rematch.from}'s rematch` : "Rematch"}</button>)}
      <a className="btn ghost" href={LAUNCHER_URL}>Back to the launcher</a>
    </div>
  );
}
