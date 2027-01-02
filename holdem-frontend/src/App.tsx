import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { LAUNCHER_URL, isSafeRedirect, parse, websocketUrl, type Action, type ClientMessage, type View } from "./net/protocol";
import { initial, reduce, secondsUntil, type Store } from "./game/store";
import { clock, formatChips } from "./game/layout";
import { EMOTE_ICONS, isMuted, play, setMuted, soundsFor } from "./audio/sounds";
import { ordinal, Table } from "./ui/Table";
import { SidePanel } from "./ui/Panels";
import { ActionBar, Reactions, type QueueKind } from "./ui/Controls";
import { makeQueued, stepQueue, type Queued, type TurnKey } from "./game/queue";
import { Starting } from "./ui/Starting";
import { mainScreen } from "./game/screen";
import { watchPing } from "./fpsMeter";
import { MessageLine, pickMessage } from "./ui/MessageLine";
import { idleText, watchHere } from "./net/here";
import { afterNoTicket, dropTicket, nav } from "./net/rejoin";
import { installNavGuard, type NavGuard } from "./navGuard";

/** `notice`: why a load without a ticket didn't hop back into the game (main.tsx bootRejoin). */
export default function App({ notice = "" }: { notice?: string }) {
  const [store, dispatch] = useReducer((s: Store, m: Parameters<typeof reduce>[1]) => reduce(s, m), initial);
  const ws = useRef<WebSocket | null>(null);
  const [, tick] = useState(0);
  // the queued action (feedback d5d6408b, HQ4): memory only, one at a time
  const [queued, setQueuedState] = useState<Queued | null>(null);
  const queuedRef = useRef<Queued | null>(null);
  const setQueued = useCallback((q: Queued | null) => { queuedRef.current = q; setQueuedState(q); }, []);
  const [muted, setMutedState] = useState(isMuted());
  const [showSide, setShowSide] = useState(false);
  // read once: the ticket leaves the URL on hello (rejoin R3), the socket must not follow it
  const [{ url, sessionId }] = useState(() => {
    const q = new URLSearchParams(window.location.search);
    return { url: websocketUrl(window.location, q), sessionId: q.get("session_id") ?? "" };
  });
  const lastTurn = useRef<TurnKey>(null);
  // no gesture kicks (feedback ec8f6c14, navGuard.ts): the Back hint goes to the top bar's message line
  const guard = useRef<NavGuard | null>(null);
  const mainRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const g = installNavGuard({ hint: (text) => dispatch({ type: "note", text, now: Date.now() / 1000 }), exit: "the Nexin logo" });
    guard.current = g;
    return () => { g.dispose(); guard.current = null; };
  }, []);

  const send = useCallback((m: ClientMessage) => {
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify(m));
  }, []);

  useEffect(() => {
    if (!url) return;
    const sock = new WebSocket(url);
    ws.current = sock;
    let welcomed = false;
    sock.onmessage = (ev) => {
      const m = parse(ev.data);
      if (!m) return;
      if (m.type === "hello") {
        dropTicket(); // first thing: the used ticket leaves the URL before any other request (R3); session_id stays
        welcomed = true;
      }
      if (m.type === "error" && m.fatal && !welcomed) {
        // the ticket was refused (used by a reload, expired, game over): one hop to the launcher's rejoin page (R5)
        const next = afterNoTicket(sessionId, m.message, LAUNCHER_URL, sessionStorage, Date.now());
        if (next.kind === "hop") { nav.replace(next.url); return; }
        if (next.kind === "notice") { dispatch({ ...m, message: next.text }); return; }
      }
      if (m.type === "redirect") {
        if (isSafeRedirect(m.url)) { guard.current?.leave(); window.location.href = m.url; }
        return;
      }
      if (m.type === "state") for (const s of soundsFor(m.events)) play(s);
      if (m.type === "tease") play(`t_${m.sound}`, { reaction: true });
      if (m.type === "emote" && m.id in EMOTE_ICONS) play(`e_${m.id}`, { reaction: true });
      if (m.type === "chat" && !m.emote) play("chat", { volume: 0.3 });
      dispatch(m);
    };
    sock.onclose = () => dispatch({ type: "closed" });
    // pings every second (also keeps the socket alive); the round trip shows next to the framerate (fpsMeter.ts)
    const stopPing = watchPing(sock);
    return () => { stopPing(); sock.onclose = null; sock.onmessage = null; sock.close(); };
  }, [url, sessionId, send]);

  useEffect(() => {
    const t = window.setInterval(() => { tick((n) => n + 1); dispatch({ type: "expire", now: Date.now() / 1000 }); }, 250);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (!store.error) return;
    const t = window.setTimeout(() => dispatch({ type: "clear_error" }), 3500);
    return () => window.clearTimeout(t);
  }, [store.error]);

  const view = store.view;
  const tease = useCallback((sound: string) => send({ type: "tease", sound }), [send]);
  const emote = useCallback((id: string) => send({ type: "emote", id }), [send]);
  const clearNotice = useCallback(() => dispatch({ type: "notice", message: "" }), []);
  const viewRef = useRef(view);
  viewRef.current = view;
  const act = useCallback((action: Action, amount?: number) => {
    if (!view?.hand) return;
    setQueued(null);
    send({ type: "act", hand_id: view.hand.hand_no, seq: view.hand.seq, action, amount });
  }, [view, send, setQueued]);
  const queue = useCallback((k: QueueKind | null, amount?: number) => {
    setQueued(k && viewRef.current ? makeQueued(k, viewRef.current, amount ?? null) : null);
  }, [setQueued]);

  // Each view through the queue (game/queue.ts stepQueue): a queued action fires once on the first view of your turn,
  // with that view's hand_id/seq, and the queue is emptied before the send (HQ3); a cleared one says why in the top
  // bar. With nothing sent, your turn plays its sound.
  useEffect(() => {
    if (!view) return;
    const r = stepQueue(queuedRef.current, lastTurn.current, view);
    lastTurn.current = r.last;
    if (r.queued !== queuedRef.current) setQueued(r.queued);
    if (r.note) dispatch({ type: "note", text: r.note, now: Date.now() / 1000 });
    if (r.send) send({ type: "act", ...r.send });
    else if (r.turn) play("turn", { volume: 0.5 });
  }, [view, send, setQueued]);
  // HQ4: a reconnect (new hello) or a lost connection empties the queue
  useEffect(() => { setQueued(null); }, [store.hello, store.fatal, setQueued]);

  // in a match: a seated player before the table ends (the starting screen counts) and the socket is up
  const inMatch = !!view && view.you.role === "player" && view.state !== "ended" && !store.fatal;
  useEffect(() => { guard.current?.setInMatch(inMatch); }, [inMatch]);
  useEffect(() => inMatch ? watchHere(() => send({ type: "here" }), () => viewRef.current?.idle != null) : undefined, [inMatch, send]);
  // the table (<main>) is the play view
  const onTable = !!url && !!view && !!store.hello;
  useEffect(() => { guard.current?.setPlayView(onTable ? mainRef.current : null); }, [onTable]);

  if (!url) return <Splash title="Texas Hold'em" text={notice || "Start or join a table from the launcher."} />;
  if (store.fatal && !view) return <Splash title="Can't join" text={store.fatal} />;
  if (!view || !store.hello) return <Splash title="Texas Hold'em" text="Connecting…" />;

  const timer = view.to_act?.deadline ? (secondsUntil(view.to_act.deadline, store) ?? 0) / store.hello.settings.action_seconds : null;
  const teaseLeft = secondsUntil(view.to_act?.tease_at, store);
  const canTease = !!view.to_act && view.to_act.seat !== view.you.seat && teaseLeft != null && teaseLeft <= 0;
  const teaseTarget = canTease ? view.seats.find((s) => s.seat === view.to_act?.seat)?.name ?? null : null;
  return (
    <div className={`app${showSide ? " side-open" : ""}`}>
      <Header view={view} store={store} muted={muted} toggleMute={() => { setMuted(!muted); setMutedState(!muted); }}
              toggleSide={() => setShowSide(!showSide)} clearNotice={clearNotice} onLeave={() => guard.current?.leave()} />
      <main className="main" ref={mainRef}>
        {mainScreen(view) === "starting" ? <Starting /> : <Table view={view} timer={timer} />}
        {view.state === "ended" && <Results view={view} rematch={() => send({ type: "rematch" })} />}
      </main>
      <SidePanel chat={store.chat} log={store.log} view={view} me={view.you.name} onSend={(text) => send({ type: "chat", text })} />
      <footer className="bottom">
        <ActionBar view={view} act={act} queued={queued} queue={queue} send={send} />
        <Reactions menus={store.hello.menus} teaseTarget={teaseTarget} tease={tease} emote={emote} />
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

function Header({ view, store, muted, toggleMute, toggleSide, clearNotice, onLeave }: { view: View; store: Store; muted: boolean;
  toggleMute: () => void; toggleSide: () => void; clearNotice: () => void; onLeave: () => void }) {
  const g = view.game;
  // errors, the fatal line, queued-clear reasons, incoming emotes/teases and notices: the top bar's message line,
  // never over the table
  const msg = pickMessage({ ...store, idle: idleText(view.idle, view.you.role === "player") });
  const left = secondsUntil(g?.next_level_at, store);
  return (
    <header className="top">
      <a href={LAUNCHER_URL} className="brand" title="Back to the launcher" onClick={onLeave}><img src="/nexin-logo.png" alt="Nexin" /><span>Hold'em</span></a>
      {g && (
        <div className="blinds" title="Blinds">
          <span>Level {g.level}</span>
          <b>{formatChips(g.blinds[0])}/{formatChips(g.blinds[1])}{g.ante ? ` · ante ${formatChips(g.ante)}` : ""}</b>
          {left != null && g.next_blinds && view.state === "playing" &&
            <span className="next">next {formatChips(g.next_blinds[0])}/{formatChips(g.next_blinds[1])} in <b>{clock(left)}</b></span>}
          <span className="muted">Hand #{g.hand_no}</span>
        </div>
      )}
      <MessageLine text={msg.text} kind={msg.kind} link={msg.link} onDismiss={msg.dismiss ? clearNotice : undefined}
                   reactions={msg.reactions} />
      <div className="top-right">
        {view.watchers.length > 0 && <span className="watchers" title={view.watchers.join(", ")}>👁 {view.watchers.length}</span>}
        <span className="me" style={{ color: view.you.color }} title={view.you.name}>{view.you.name}{view.you.role === "watcher" ? " (watching)" : ""}</span>
        <button className="btn ghost small" onClick={toggleMute} title="Sound on/off">{muted ? "🔇" : "🔊"}</button>
        <button className="btn ghost small side-toggle" onClick={toggleSide}>💬</button>
      </div>
      <span className="fps-slot" aria-hidden="true" />
    </header>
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
