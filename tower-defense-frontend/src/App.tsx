import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SnapshotBuffer } from "./game/interp";
import { watchPing } from "./fpsMeter";
import {
  LAUNCHER_URL, isSafeRedirect, websocketUrl,
  type ClientMessage, type GameConfig, type Hello, type MonsterRow, type ServerMessage, type Snapshot, type TowerRow,
  type Priority,
} from "./game/protocol";
import { idleText, watchHere } from "./game/here";
import { LOST_TEXT, afterNoTicket, dropTicket, nav } from "./game/rejoin";
import { boostText, buildBlocker, formatClock, formatNumber, levelPower, levelRange, levelTwins, monsterEffects, moveDirection, STREAM_ATTACKS } from "./game/rules";

/** While the character walks to build, show the tower it is going to build. */
const orderGhost = (s: Snapshot | null | undefined): Ghost =>
  s?.buildOrder ? { type: s.buildOrder[0], x: s.buildOrder[1], z: s.buildOrder[2], ok: true } : null;
import { World, type Ghost, type Selection } from "./render/world";
import { LoadGate, pendingLoads } from "./loadWatch";
import { soundCues } from "./audio/cues";
import { SummaryView } from "./ui/Summary";
import { Sound } from "./audio/sound";

const sound = new Sound();
import { Coin, TowerIcon } from "./ui/icons";
import { BottomBar, Controls, MessageLine, StatSlots, WaveBox, countdownSecond, messageNow, useToasts } from "./ui/bars";
import { installNavGuard, type NavGuard } from "./navGuard";

type Conn = "connecting" | "open" | "closed" | "no-ticket";
type BuildMenu = { sx: number; sy: number } | null;
/** Placing a tower: it follows the cursor (green = can build there, red = can't), left-click builds. */
type Placing = { type: string; sx: number; sy: number; reason: string | null } | null;

const now = () => performance.now() / 1000;
/** ?q=low: no bloom, small shadows, pixel ratio 1 (slow machines; the view also downgrades itself when slow). */
const QUALITY: "high" | "low" = new URLSearchParams(window.location.search).get("q") === "low" ? "low" : "high";

/** `notice`: why a load without a ticket didn't hop back into the game (main.tsx bootRejoin). */
export default function App({ notice = "" }: { notice?: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<World | null>(null);
  const sendRef = useRef<(m: ClientMessage) => void>(() => {});
  const wsRef = useRef<WebSocket | null>(null);
  const bufferRef = useRef(new SnapshotBuffer());
  const keysRef = useRef(new Set<string>());
  const predictedRef = useRef<[number, number] | null>(null);
  const sentDirRef = useRef<[number, number]>([0, 0]);
  const selectionRef = useRef<Selection>(null);
  const ghostRef = useRef<Ghost>(null);
  const menuRef = useRef<BuildMenu>(null);
  const placingRef = useRef<Placing>(null);
  const [placing, setPlacingState] = useState<Placing>(null);

  const [conn, setConn] = useState<Conn>("connecting");
  const [closeReason, setCloseReason] = useState<string | null>(null);
  const [hello, setHello] = useState<Hello | null>(null);
  const prevSnapRef = useRef<Snapshot | null>(null);
  useEffect(() => {
    const unlock = () => sound.unlock();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [selection, setSelectionState] = useState<Selection>(null);
  const [menu, setMenuState] = useState<BuildMenu>(null);
  const [hoverType, setHoverType] = useState<string | null>(null);
  const [toastNow, toast] = useToasts(); // the message line's toasts (one setTimeout each, cleared on unmount)
  const [banner, setBanner] = useState<{ id: number; title: string; sub: string; boss?: boolean; good?: boolean } | null>(null);
  const [leakFlash, setLeakFlash] = useState(0);
  const [showHelp, setShowHelp] = useState(true);

  const isPlayer = hello?.role === "player";
  // no gesture kicks (feedback ec8f6c14, navGuard.ts): the map viewport is the play view, the Back hint goes to the
  // top bar's message line (a toast), never over the map
  const guardRef = useRef<NavGuard | null>(null);
  const pointerRef = useRef<[number, number] | null>(null); // where B opens the build menu
  const toastRef = useRef(toast);
  toastRef.current = toast;
  useEffect(() => {
    const g = installNavGuard({ hint: (t) => toastRef.current(t), exit: "Quit button" });
    guardRef.current = g;
    return () => { g.dispose(); guardRef.current = null; };
  }, []);
  // in a match: the player, connected, before game over (the first countdown counts)
  const inMatch = isPlayer && conn !== "closed" && snap?.phase !== "over";
  useEffect(() => { guardRef.current?.setInMatch(inMatch); }, [inMatch]);
  const idleRef = useRef(false);
  idleRef.current = snap?.idle != null;
  useEffect(() => inMatch ? watchHere(() => sendRef.current({ type: "here" }), () => idleRef.current) : undefined, [inMatch]);
  useEffect(() => { guardRef.current?.setPlayView(hello ? hostRef.current : null); }, [hello]);
  const setSelection = (s: Selection) => {
    selectionRef.current = s;
    setSelectionState(s);
  };
  const setPlacing = (p: Placing) => {
    placingRef.current = p;
    setPlacingState(p);
    if (!p) ghostRef.current = null;
  };
  /** Move the placing ghost to the cursor and check the spot (same rules as the server, walking allowed). */
  const aimGhost = (sx: number, sy: number) => {
    const p = placingRef.current;
    const world = worldRef.current;
    const s = bufferRef.current.latest();
    if (!p || !world || !s || !hello) return;
    const g = world.groundAt(sx, sy);
    const reason = g
      ? buildBlocker(hello.map, hello.config, s.towers, predictedRef.current ?? s.player, s.gold, p.type, g[0], g[1])
      : "That's off the map.";
    ghostRef.current = g ? { type: p.type, x: g[0], z: g[1], ok: !reason } : null;
    if (reason !== p.reason || Math.abs(sx - p.sx) + Math.abs(sy - p.sy) > 2) setPlacing({ ...p, sx, sy, reason });
  };
  const setMenu = (m: BuildMenu) => {
    menuRef.current = m;
    setMenuState(m);
    if (!m) {
      ghostRef.current = null;
      setHoverType(null);
    }
  };

  const [starting, setStarting] = useState(false);
  const relaunchSoon = () => window.setTimeout(() => { guardRef.current?.leave(); window.location.href = LAUNCHER_URL; }, 1800);
  const playAgain = () => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      toast("The connection closed. Starting a new game from the launcher…");
      relaunchSoon();
      return;
    }
    setStarting(true);
    ws.send(JSON.stringify({ type: "play_again" }));
    window.setTimeout(() => {  // no redirect came: don't leave the button dead
      setStarting(false);
      toast("Play again didn't answer. Taking you to the launcher…");
      relaunchSoon();
    }, 10000);
  };
  const send = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  }, []);
  sendRef.current = send;

  // ------------------------------------------------------------------------------- connection
  useEffect(() => {
    const search = new URLSearchParams(window.location.search);
    const url = websocketUrl(window.location, search);
    const sessionId = search.get("session_id") ?? "";
    if (!url) {
      setConn("no-ticket");
      return;
    }
    const ws = new WebSocket(url);
    wsRef.current = ws;
    ws.onopen = () => setConn("open");
    ws.onclose = () => setConn("closed");
    // Pings every second: the round trip shows next to the framerate (fpsMeter.ts), and the socket stays busy (after
    // game over the server goes quiet and proxies drop idle connections).
    ws.addEventListener("close", watchPing(ws));
    let welcomed = false;
    ws.onmessage = (e) => {
      let msg: ServerMessage;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      if (msg.type === "hello") {
        dropTicket(); // first thing: the used ticket leaves the URL (R3); session_id and ?q=low stay for a reload
        welcomed = true;
        setHello(msg);
      } else if (msg.type === "snap") {
        bufferRef.current.push(msg, now());
        worldRef.current?.onSnapshot(msg);
        playSounds(prevSnapRef.current, msg, worldRef.current);
        prevSnapRef.current = msg;
        if (!predictedRef.current) predictedRef.current = [msg.player[0], msg.player[1]];
        for (const ev of msg.events) {
          if (ev[0] === "wave") {
            const n = ev[1] as number;
            const title = ev[2] as string | null | undefined;
            const hint = ev[3] as string | null | undefined;
            setBanner({
              id: Math.random(),
              title: msg.endless ? "The endless wave" : title ? `Wave ${n}: ${title}` : `Wave ${n}`,
              sub: hint ?? (msg.endless ? "It never stops. Hold the line." : `${formatNumber(msg.remaining ?? 0)} monsters incoming`),
              boss: !!title,
            });
          } else if (ev[0] === "cleared") {
            const bonus = (ev[2] as number | undefined) ?? 0;
            setBanner({ id: Math.random(), title: `Wave ${ev[1]} cleared`, good: true,
              sub: bonus ? `+${formatNumber(bonus)} gold for surviving · next wave in 10 seconds` : "Next wave in 10 seconds" });
          } else if (ev[0] === "refused" && hello?.role === "player") {
            toast(`Couldn't build: ${ev[1] as string}`);
          } else if (ev[0] === "leak") {
            setLeakFlash(Math.random());
          }
        }
        setSnap(msg);
      } else if (msg.type === "error" && !welcomed) {
        // the ticket was refused (used by a reload, expired, game over): one hop to the launcher's rejoin page (R5)
        const next = afterNoTicket(sessionId, msg.message, LAUNCHER_URL, sessionStorage, Date.now());
        if (next.kind === "hop") nav.replace(next.url);
        else setCloseReason(next.kind === "notice" ? next.text : msg.message);
      } else if (msg.type === "error") {
        toast(msg.message);
        if (msg.relaunch) relaunchSoon();
        setStarting(false);
      } else if (msg.type === "redirect") {
        if (isSafeRedirect(msg.url)) { guardRef.current?.leave(); window.location.href = msg.url; }
      }
    };
    return () => ws.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ------------------------------------------------------------------------------------ world
  useEffect(() => {
    if (!hello || !hostRef.current || !overlayRef.current) return;
    const world = new World(hostRef.current, overlayRef.current, QUALITY);
    world.setup(hello.map, hello.config, true, hello.player);
    worldRef.current = world;
    const latest = bufferRef.current.latest();
    if (latest) world.onSnapshot(latest);
    let last = now();
    const gate = new LoadGate(); // a new game's clock waits until this page has loaded it (owner 2026-12-20)
    world.start(() => {
      const t = now();
      const dt = Math.min(0.1, t - last);
      last = t;
      const latestSnap = bufferRef.current.latest();
      if (hello.role === "player" && latestSnap?.pausedBy === "loading" && gate.frame(t * 1000, pendingLoads(), false)) {
        const ws = wsRef.current;
        if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "loaded" }));
      }
      const dir = moveDirection(keysRef.current);
      let local: [number, number] | null = null;
      if (hello.role === "player" && latestSnap && predictedRef.current) {
        const p = predictedRef.current;
        const running = !latestSnap.paused && latestSnap.phase !== "over";
        const speed = hello.config.character.speed;
        const r = hello.config.character.radius;
        const b = hello.map.bounds;
        if (running && (dir[0] || dir[1])) {
          p[0] = Math.max(b.minX + r, Math.min(b.maxX - r, p[0] + dir[0] * speed * dt));
          p[1] = Math.max(b.minZ + r, Math.min(b.maxZ - r, p[1] + dir[1] * speed * dt));
        }
        const ex = latestSnap.player[0] - p[0];
        const ez = latestSnap.player[1] - p[1];
        const err = Math.hypot(ex, ez);
        const moving = dir[0] !== 0 || dir[1] !== 0;
        if (err > 25) {
          p[0] = latestSnap.player[0];
          p[1] = latestSnap.player[1];
        } else if (!moving || !running) {
          const k = Math.min(1, dt * 6);
          p[0] += ex * k;
          p[1] += ez * k;
        }
        local = [p[0], p[1]];
      }
      return {
        sample: bufferRef.current.sample(t),
        localPlayer: local,
        moving: dir[0] !== 0 || dir[1] !== 0,
        selection: selectionRef.current,
        ghost: ghostRef.current ?? orderGhost(bufferRef.current.latest()),
        buildSite: null,
      };
    });
    return () => {
      world.dispose();
      worldRef.current = null;
    };
  }, [hello]);

  // -------------------------------------------------------------------------------- keyboard
  useEffect(() => {
    const sendDir = () => {
      const d = moveDirection(keysRef.current);
      const s = sentDirRef.current;
      if (d[0] !== s[0] || d[1] !== s[1]) {
        sentDirRef.current = d;
        send({ type: "input", dx: d[0], dz: d[1] });
      }
    };
    const down = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.code.startsWith("Arrow")) e.preventDefault();
      if (e.code === "Escape") {
        setMenu(null);
        setPlacing(null);
        setSelection(null);
      }
      if (e.code === "KeyB" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (menuRef.current) setMenu(null);
        else openMenu(pointerRef.current?.[0] ?? window.innerWidth / 2, pointerRef.current?.[1] ?? window.innerHeight / 2);
      }
      if (e.code === "KeyP" && !e.repeat && hello?.role === "player") {
        const s = bufferRef.current.latest();
        if (s && s.phase !== "over") send({ type: "pause", paused: !(s.pausedBy === "player") });
      }
      keysRef.current.add(e.code);
      if (hello?.role === "player") sendDir();
      if (["KeyW", "KeyA", "KeyS", "KeyD"].includes(e.code)) setShowHelp(false);
    };
    const up = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
      if (hello?.role === "player") sendDir();
    };
    const blur = () => {
      keysRef.current.clear();
      if (hello?.role === "player") sendDir();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [hello, send]);

  // ----------------------------------------------------------------------------------- mouse
  /** The build menu, by right-click or B at the pointer (browser mouse gestures take the right button). */
  const openMenu = (sx: number, sy: number) => {
    const world = worldRef.current;
    const s = bufferRef.current.latest();
    if (!world || !isPlayer || !s || s.phase === "over") return;
    if (s.paused) {
      toastRef.current("The game is paused.");
      return;
    }
    setSelection(null);
    setPlacing(null);
    setMenu({ sx, sy });
  };
  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    openMenu(e.clientX, e.clientY);
  };
  const onMouseMove = (e: React.MouseEvent) => {
    pointerRef.current = [e.clientX, e.clientY];
    if (placingRef.current) aimGhost(e.clientX, e.clientY);
  };
  const onClick = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    const world = worldRef.current;
    if (!world) return;
    if (menuRef.current) {
      setMenu(null);
      return;
    }
    const p = placingRef.current;
    if (p) {
      aimGhost(e.clientX, e.clientY);
      const g = ghostRef.current;
      const reason = placingRef.current?.reason;
      if (g && g.ok) {
        send({ type: "place", tower: p.type, x: g.x, z: g.z });
        setPlacing(null);
      } else {
        toast(reason ?? "Can't build there.");
      }
      return;
    }
    setSelection(world.pick(e.clientX, e.clientY));
  };

  // Drop selections that no longer exist.
  useEffect(() => {
    if (!snap || !selection) return;
    const exists = selection.kind === "tower"
      ? snap.towers.some((r) => r[0] === selection.id)
      : snap.monsters.some((r) => r[0] === selection.id);
    if (!exists) setSelection(null);
  }, [snap, selection]);

  // Banner auto-hide.
  useEffect(() => {
    if (!banner) return;
    const t = setTimeout(() => setBanner(null), 2600);
    return () => clearTimeout(t);
  }, [banner]);

  // the bars' callbacks are stable (T1: memo'd parts only re-render on their own props)
  const pausedByPlayer = snap?.pausedBy === "player";
  const pausedRef = useRef(false);
  pausedRef.current = pausedByPlayer;
  const onPause = useCallback(() => send({ type: "pause", paused: !pausedRef.current }), [send]);
  const onStartNow = useCallback(() => send({ type: "start_now" }), [send]);
  const onConcede = useCallback(() => send({ type: "concede" }), [send]);
  const onSpeed = useCallback((speed: number) => send({ type: "speed", speed }), [send]);
  // the message line: a toast, else the 3-2-1 (whole seconds, T2), else the wave banner
  const count = snap ? countdownSecond(snap.phase, !!snap.paused, snap.countdown) : null;
  // a lost connection is a line in the message slot with a launcher link, never a screen over the map (spec §15)
  const lost = conn === "closed" && snap?.phase !== "over";
  const msgNow = messageNow({ toast: toastNow, count, countWave: snap?.endless ? "Endless wave" : `Wave ${snap?.level ?? 1}`,
    banner: banner && snap?.phase !== "over" ? banner : null, lost: lost ? LOST_TEXT : null,
    idle: conn === "closed" ? null : idleText(snap?.idle, isPlayer) });

  // ------------------------------------------------------------------------------------ render
  if (conn === "no-ticket") {
    return (
      <Splash title="Tower Defense" text={notice || "Start a game from the launcher to play or watch."}>
        <a className="btn primary" href={LAUNCHER_URL}>Open the launcher</a>
      </Splash>
    );
  }
  if (!hello) {
    if (conn === "closed") {
      return (
        <Splash title="Couldn't join" text={closeReason ?? "The connection closed."}>
          <a className="btn primary" href={LAUNCHER_URL}>Back to the launcher</a>
        </Splash>
      );
    }
    return <Splash title="Tower Defense" text="Connecting…" spinner />;
  }

  return (
    <div className={`game ${placing ? "placing" : ""}`} onContextMenu={onContextMenu} onMouseDown={onClick} onMouseMove={onMouseMove}>
      <div className="viewport" ref={hostRef} />
      <div className="overlay" ref={overlayRef} />
      <div key={leakFlash} className={leakFlash ? "leak-flash" : ""} />
      {/* the top bar (owner 2026-12-13: nothing over the map): stats, the wave box, the message line (wave banner,
          3-2-1 countdown, toasts), the controls; every part memo'd with primitive props (T1) */}
      <div className="topbar" onMouseDown={(e) => e.stopPropagation()}>
        {snap && <StatSlots lives={snap.lives} lowLives={snap.lives <= Math.ceil(hello.config.rules.startingLives * 0.25)}
          gold={snap.gold} wave={snap.endless ? "∞" : String(snap.level)} />}
        {snap && <WaveBox phase={snap.phase} name={snap.endless ? "Endless wave" : `Wave ${snap.level}`}
          seconds={Math.ceil(snap.countdown ?? 0)} total={snap.level === 1 ? 30 : 10} size={snap.nextWaveSize ?? 0}
          title={hello.config.levels?.[snap.level - 1]?.title ?? ""} remaining={snap.remaining ?? 0} endless={snap.endless}
          canStart={isPlayer && !snap.paused && (snap.countdown ?? 0) > 1} onStartNow={onStartNow} />}
        <MessageLine text={msgNow.text} kind={msgNow.kind} link={lost ? LAUNCHER_URL : undefined} />
        {snap && <Controls time={Math.floor(snap.t)} spectators={snap.spectators.join("\n")} speed={snap.speed ?? 1}
          isPlayer={isPlayer} over={snap.phase === "over"} pausedByPlayer={snap.pausedBy === "player"} launcherUrl={LAUNCHER_URL}
          sound={sound} onSpeed={onSpeed} onConcede={onConcede} onPause={onPause} />}
      </div>
      <BottomBar legend={showHelp && isPlayer && snap?.phase !== "over"} watching={isPlayer ? "" : hello.player ?? "the player"}
        placeLabel={placing && isPlayer ? hello.config.towers[placing.type]?.label ?? placing.type : ""}
        placeReason={placing && isPlayer ? placing.reason ?? "" : ""} spectators={snap?.spectators.join("\n") ?? ""} />
      {snap && menu && isPlayer && (
        <BuildMenuView
          menu={menu}
          snap={snap}
          cfg={hello.config}
          hoverType={hoverType}
          onHover={setHoverType}
          onBuild={(type) => {
            setMenu(null);
            setPlacing({ type, sx: menu.sx, sy: menu.sy, reason: null });
            aimGhost(menu.sx, menu.sy);
          }}
        />
      )}
      {snap && selection && (
        <SelectionPanel
          selection={selection}
          snap={snap}
          cfg={hello.config}
          canAct={isPlayer && snap.phase !== "over" && !snap.paused}
          onUpgrade={(id) => send({ type: "upgrade", id })}
          onPriority={(id, priority) => send({ type: "priority", id, priority })}
          onSell={(id) => {
            send({ type: "sell", id });
            setSelection(null);
          }}
          onClose={() => setSelection(null)}
        />
      )}
      {snap?.paused && snap.phase !== "over" && (
        <div className="scrim">
          <div className="card center">
            <div className="card-title">{snap.pausedBy === "loading" ? "Loading..." : "Paused"}</div>
            <p className="muted">
              {snap.pausedBy === "loading"
                ? (isPlayer ? "The game starts as soon as it has loaded." : `Waiting for ${hello.player ?? "the player"} to finish loading.`)
                : snap.pausedBy === "disconnect"
                ? `${hello.player ?? "The player"} disconnected. The game waits for them to come back.`
                : isPlayer ? "Take a breather." : `${hello.player ?? "The player"} paused the game.`}
            </p>
            {isPlayer && snap.pausedBy === "player" && (
              <button className="btn primary" onClick={() => send({ type: "pause", paused: false })}>Resume</button>
            )}
          </div>
        </div>
      )}
      {snap?.phase === "over" && (
        <div className="scrim">
          <div className={`card center gameover ${snap.summary ? "wide" : ""}`}>
            <div className="eyebrow">Game over</div>
            <div className="card-title">{snap.result}</div>
            <div className="stats-row">
              <div><span>Survived</span><b>{formatClock(snap.t)}</b></div>
              <div><span>Damage</span><b>{formatNumber(snap.summary?.damage ?? 0)}</b></div>
              <div><span>Gold earned</span><b>{formatNumber(snap.summary?.goldEarned ?? 0)}</b></div>
              <div><span>Gold left</span><b>{formatNumber(snap.gold)}</b></div>
            </div>
            {snap.summary && <SummaryView summary={snap.summary} cfg={hello.config} goldLeft={snap.gold} />}
            <div className="actions">
              {isPlayer && <button className="btn primary" disabled={starting} onClick={playAgain}>{starting ? "Starting…" : "Play again"}</button>}
              <a className="btn" href={LAUNCHER_URL}>Back to the launcher</a>
            </div>
            {!isPlayer && <p className="muted small">If {hello.player ?? "the player"} plays again, you'll follow along.</p>}
          </div>
        </div>
      )}
    </div>
  );
}

function Splash({ title, text, spinner, children }: { title: string; text: string; spinner?: boolean; children?: React.ReactNode }) {
  return (
    <div className="splash">
      <div className="card center">
        <div className="card-title">{title}</div>
        {spinner && <div className="spinner" />}
        <p className="muted">{text}</p>
        {children}
      </div>
    </div>
  );
}


// ----------------------------------------------------------------------------------- build menu
function BuildMenuView({ menu, snap, cfg, hoverType, onHover, onBuild }: {
  menu: NonNullable<BuildMenu>; snap: Snapshot; cfg: GameConfig;
  hoverType: string | null; onHover: (t: string | null) => void; onBuild: (t: string) => void;
}) {
  const types = useMemo(() => Object.entries(cfg.towers).sort((a, b) => a[1].cost - b[1].cost), [cfg]);
  const w = 432;
  const h = 336;
  const right = menu.sx + 16 + w < window.innerWidth - 12;
  const left = right ? menu.sx + 16 : Math.max(12, menu.sx - 16 - w);
  const top = Math.min(Math.max(12, menu.sy - 40), window.innerHeight - h - 12);
  const hovered = hoverType ? cfg.towers[hoverType] : null;
  return (
    <div className="build-menu" style={{ left, top, width: w }} onMouseDown={(e) => e.stopPropagation()} onContextMenu={(e) => e.preventDefault()}>
      <div className="build-head">
        <div className="build-title">Build</div>
        <div className="build-site good">Pick one, then left-click where it goes</div>
      </div>
      <div className="build-grid">
        {types.map(([type, t]) => {
          const short = snap.gold < t.cost;
          return (
            <button
              key={type}
              className={`build-item ${short ? "disabled" : ""}`}
              onMouseEnter={() => onHover(type)}
              onMouseLeave={() => onHover(null)}
              onClick={() => !short && onBuild(type)}
              title={short ? "Not enough gold." : t.description}
            >
              <TowerIcon type={type} color={t.color} />
              <span className="build-name">{t.label}</span>
              <span className={`build-cost ${short ? "short" : ""}`}><Coin />{formatNumber(t.cost)}</span>
            </button>
          );
        })}
      </div>
      <div className="build-foot">
        {hovered ? <><b>{hovered.label}.</b> {hovered.description}</> : "Your character walks to the spot and builds. Esc cancels."}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------- selection panel
function towerStats(row: TowerRow, cfg: GameConfig): [string, string][] {
  const t = cfg.towers[row[1]];
  if (!t) return [];
  const lvl = row[4];
  const boost = row[9] ?? [0, 0];
  const dmg = levelPower(cfg, lvl) * (1 + boost[0]);
  const rng = levelRange(cfg, lvl) * (1 + boost[1]);
  const out: [string, string][] = [["Range", `${Math.round(t.range * rng)}`]];
  const n = (v: unknown) => (typeof v === "number" ? v : 0);
  const twins = levelTwins(cfg, lvl);
  const stream = STREAM_ATTACKS.includes(String(t.attack));
  if (twins > 1 && t.attack === "beam") out.unshift(["Pierces", twins >= 4 ? "every enemy" : "1 enemy"]);
  else if (twins > 1 && (t.attack === "beacon" || t.attack === "marker")) out.unshift([t.attack === "beacon" ? "Boost" : "Marks", `×${twins}`]);
  else if (twins > 1) {
    out.unshift(["Weapons", String(twins)]); // a number: the aiming text overflowed the cell (owner)
  }
  if (t.damage !== undefined) out.push(["Damage", `${(n(t.damage) * dmg).toFixed(n(t.damage) * dmg < 10 ? 1 : 0)}`]);
  if (t.dps !== undefined) out.push(["Damage/s", `${Math.round(n(t.dps) * dmg * (stream ? twins : 1))}`]);
  if (t.interval !== undefined && t.attack !== "marker") {
    const every = n(t.interval) / (stream ? 1 : twins);
    out.push(["Fires every", `${every < 0.1 ? every.toFixed(3) : every < 1 ? every.toFixed(2) : every.toFixed(1)}s`]);
  }
  if (t.attack === "ice" && lvl >= n(t.shatterAtLevel ?? 10)) {
    const share = n(t.shatterShare) + n(t.shatterSharePerLevel) * (lvl - n(t.shatterAtLevel ?? 10));
    out.push(["Shatter", `frozen kills explode for ${Math.round(share * 100)}% of their health`]);
  }
  if (t.attack === "marker") out.push(["Extra damage", `+${Math.round((n(t.bonus) + n(t.bonusPerLevel) * (lvl - 1)) * 100)}% on ${n(t.marks) * twins}`]);
  if (t.attack === "beacon") out.push(["Tower boost", `+${Math.round((n(t.damageBonus) + n(t.bonusPerLevel) * (lvl - 1)) * twins * 100)}% dmg`]);
  return out;
}

/** Target priorities the player can pick per tower; "default" is the original behaviour (owner). */
export const PRIORITY_CHOICES: [Priority | "default", string][] = [
  ["default", "Default"], ["first", "First"], ["last", "Last"], ["closest", "Closest"], ["furthest", "Furthest"],
  ["strongest", "Strongest"], ["weakest", "Weakest"],
];
/** Towers that pick a target (the beacon only boosts; the marker marks the monsters furthest along). */
export const hasPriority = (type: string) => type !== "beacon" && type !== "marker";

function SelectionPanel({ selection, snap, cfg, canAct, onUpgrade, onPriority, onSell, onClose }: {
  selection: NonNullable<Selection>; snap: Snapshot; cfg: GameConfig; canAct: boolean;
  onUpgrade: (id: number) => void; onPriority: (id: number, p: Priority | "default") => void;
  onSell: (id: number) => void; onClose: () => void;
}) {
  if (selection.kind === "tower") {
    const row = snap.towers.find((r) => r[0] === selection.id);
    if (!row) return null;
    const t = cfg.towers[row[1]];
    const cost = row[7];
    return (
      <div className="panel" onMouseDown={(e) => e.stopPropagation()}>
        <button className="panel-close" onClick={onClose} aria-label="Close">×</button>
        <div className="panel-head">
          <TowerIcon type={row[1]} color={t?.color ?? "#888"} size={44} />
          <div>
            <div className="panel-title">{t?.label ?? row[1]}</div>
            <div className="panel-sub">Level {row[4]}</div>
          </div>
        </div>
        <div className="panel-desc">{t?.description}</div>
        {boostText(row) && (
          <div className="panel-boost" title="A Beacon in range is boosting this tower (the numbers below include it)">
            <span className="boost-dot" style={{ background: cfg.towers.beacon?.color ?? "#ffd34d" }} />Beacon boost: {boostText(row)}
          </div>
        )}
        <div className="panel-stats">{towerStats(row, cfg).map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}</div>
        {hasPriority(row[1]) && (
          <label className="panel-priority" title={canAct ? "What this tower shoots first" : "Only the player can change this"}>
            <span>Target</span>
            <select value={row[11] ?? "default"} disabled={!canAct}
              onChange={(e) => onPriority(row[0], e.target.value as Priority | "default")}>
              {PRIORITY_CHOICES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
            </select>
          </label>
        )}
        <div className="panel-actions" title={canAct ? undefined : "Only the player can upgrade or sell"}>
          {cost !== null ? (
            <button className="btn primary" disabled={!canAct || snap.gold < cost} onClick={() => onUpgrade(row[0])}>
              Upgrade to {row[4] + 1}<span className="btn-cost"><Coin />{formatNumber(cost)}</span>
            </button>
          ) : <div className="muted small">Max level</div>}
          <button className="btn danger" disabled={!canAct} onClick={() => onSell(row[0])}>
            Sell<span className="btn-cost"><Coin />+{formatNumber(row[8])}</span>
          </button>
        </div>
      </div>
    );
  }
  const row: MonsterRow | undefined = snap.monsters.find((r) => r[0] === selection.id);
  if (!row) return null;
  const m = cfg.monsters[row[7]] ?? Object.values(cfg.monsters)[0];
  const f = Math.max(0, row[3] / row[4]);
  return (
    <div className="panel" onMouseDown={(e) => e.stopPropagation()}>
      <button className="panel-close" onClick={onClose} aria-label="Close">×</button>
      <div className="panel-head">
        <span className="monster-dot" style={{ background: m?.color ?? "#7d4fd0" }} />
        <div>
          <div className="panel-title">{m?.label ?? "Monster"}</div>
          <div className="panel-sub">Worth <Coin /> {formatNumber(row[6])} gold</div>
        </div>
      </div>
      {m?.description && <p className="panel-desc">{m.description}</p>}
      <div className="hp">
        <div className="hp-bar"><div style={{ width: `${f * 100}%`, background: `hsl(${120 * f}, 75%, 48%)` }} /></div>
        <div className="hp-text">{formatNumber(Math.ceil(row[3]))} / {formatNumber(row[4])} health</div>
      </div>
      <div className="panel-effects">
        {monsterEffects(row, cfg).map(([k, v]) => <div key={k}><b>{k}</b><span>{v}</span></div>)}
      </div>
    </div>
  );
}

function playSounds(prev: Snapshot | null, snap: Snapshot, world: World | null) {
  const c = soundCues(prev, snap);
  const pan = (x: number, z: number) => world?.screenPan(x, z) ?? 0;
  for (const q of c.cues) {
    if (q.sound === "scream") sound.scream(world ? world.castlePan() : 0);
    else sound.play(q.sound, pan(q.x, q.z));
  }
  if (c.tick !== null) sound.tick(c.tick);
  if (c.trumpet) sound.trumpet();
  sound.loops(c.laser, c.flame);
}
