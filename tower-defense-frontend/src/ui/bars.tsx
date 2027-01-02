// Tower Defense's HUD bars (owner 2026-12-13: "nothing will obscure the play area unless it can't fit on the hud").
// A fixed stone top bar (stats, the wave box, the message line, the controls) and a fixed bottom bar (the help legend,
// the watch badge, build/place hints, who is watching). The map viewport sits between them; the bars never change
// size (TOP_H / BOTTOM_H). Only the pause and game-over screens, the build menu and the selection panel (actions that
// can't fit) cover the map; a lost connection is a line in the message slot with a launcher link (rejoin, spec §15).
// Tech (docs/tech/hud-messages.md): every bar part is React.memo with primitive props (T1); the countdown changes once
// per whole second (T2); toasts expire with one setTimeout each, cleared on unmount (T2); text only as React children
// (escaped, S1); no colour from data reaches a style (S2: message kinds are three class names).
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { formatClock, formatNumber } from "../game/rules";
import { Clock, Coin, Eye, Heart, PauseGlyph, Waves } from "./icons";
import { LAUNCHER_LINK } from "../game/rejoin";

/** The bars' fixed heights, px (index.css --td-top-h / --td-bottom-h). */
export const TOP_H = 52;
export const BOTTOM_H = 36;

/** How often each bar part rendered (tests T1: a snapshot that doesn't change a part's props doesn't render it). */
export const renderCount: Record<string, number> = {};
const counted = (k: string) => { renderCount[k] = (renderCount[k] ?? 0) + 1; };

export type MsgKind = "normal" | "warn" | "good";
/** S2: only the three palette kinds reach the DOM (as a class); anything else is "normal". */
export const msgKind = (k: unknown): MsgKind => (k === "warn" || k === "good" ? k : "normal");
/** S2: a colour for a style, if it is a plain hex colour; else null (the default look). */
export const safeColor = (c: unknown): string | null => (typeof c === "string" && /^#[0-9a-fA-F]{3,8}$/.test(c) ? c : null);

/** What the message line shows now: a lost connection first (it stays), then a fresh toast, then the 3-2-1 countdown,
 *  then the wave banner. */
export function messageNow(o: { toast: string | null; count: number | null; countWave: string; banner: { title: string; sub: string; boss?: boolean; good?: boolean } | null;
  lost?: string | null; idle?: string | null }): { text: string; kind: MsgKind } {
  if (o.lost) return { text: o.lost, kind: "warn" };
  if (o.idle) return { text: o.idle, kind: "warn" };
  if (o.toast) return { text: o.toast, kind: "warn" };
  if (o.count != null) return { text: `${o.countWave} in ${o.count}…`, kind: "normal" };
  if (o.banner) return { text: o.banner.sub ? `${o.banner.title} · ${o.banner.sub}` : o.banner.title, kind: o.banner.boss ? "warn" : o.banner.good ? "good" : "normal" };
  return { text: "", kind: "normal" };
}

/** The 3-2-1 before a wave: the whole second shown (once per change, T2), or null outside the last 3.2 s. */
export function countdownSecond(phase: string, paused: boolean, countdown: number | null | undefined): number | null {
  if (phase !== "countdown" || paused || (countdown ?? 99) > 3.2) return null;
  return Math.max(1, Math.ceil(countdown ?? 0));
}

/** Toasts for the message line (T2): one setTimeout per toast, all cleared on unmount; the newest shows. */
export function useToasts(ttl = 2600): [string | null, (text: string) => void] {
  const [list, setList] = useState<{ id: number; text: string }[]>([]);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const seq = useRef(0);
  useEffect(() => () => { for (const t of timers.current) clearTimeout(t); timers.current.clear(); }, []);
  const post = useCallback((text: string) => {
    const id = ++seq.current;
    setList((l) => [...l.slice(-2), { id, text }]);
    const t = setTimeout(() => { timers.current.delete(t); setList((l) => l.filter((x) => x.id !== id)); }, ttl);
    timers.current.add(t);
  }, [ttl]);
  return [list.length ? list[list.length - 1].text : null, post];
}

// ------------------------------------------------------------------------------------------------- top bar parts
export const StatSlots = memo(function StatSlots({ lives, lowLives, gold, wave }: { lives: number; lowLives: boolean; gold: number; wave: string }) {
  counted("stats");
  return (
    <div className="td-stats">
      <div className={`stat ${lowLives ? "danger" : ""}`} title="Lives"><Heart /><b>{lives}</b><span>lives</span></div>
      <div className="stat" title="Gold"><Coin /><b>{formatNumber(gold)}</b><span>gold</span></div>
      <div className="stat" title="Wave"><Waves /><b>{wave}</b><span>wave</span></div>
    </div>
  );
});

/** The wave box: the next wave's countdown (whole seconds) with its size and title, or the wave in progress. */
export const WaveBox = memo(function WaveBox({ phase, name, seconds, total, size, title, remaining, endless, canStart, onStartNow }: {
  phase: string; name: string; seconds: number; total: number; size: number; title: string; remaining: number; endless: boolean;
  canStart: boolean; onStartNow: () => void;
}) {
  counted("wave");
  if (phase === "countdown") {
    const pct = Math.max(0, Math.min(1, seconds / total));
    return (
      <div className="wave-pill">
        <div className="wave-pill-text">
          <b>{name}</b> in {formatClock(seconds)}<span className="dot">·</span>{formatNumber(size)}
          {title && !endless && <><span className="dot">·</span><span className="boss-tag">{title}</span></>}
        </div>
        <div className="wave-bar"><div style={{ width: `${Math.round((1 - pct) * 100)}%` }} /></div>
        {canStart && (
          <button className="btn primary start-now" onMouseDown={(e) => { e.stopPropagation(); onStartNow(); }} title="Skip the countdown">Start</button>
        )}
      </div>
    );
  }
  if (phase === "wave") {
    return (
      <div className="wave-pill active">
        <div className="wave-pill-text"><b>{name}</b><span className="dot">·</span>{formatNumber(remaining)} {endless ? "on the field" : "left"}</div>
      </div>
    );
  }
  return <div className="wave-pill" />;
});

/** The one message line: the wave banner, the 3-2-1 countdown and toasts, as text (S1), kind as a class (S2).
 *  `link`: a launcher link after the text (a lost connection, rejoin spec §15). */
export const MessageLine = memo(function MessageLine({ text, kind, link }: { text: string; kind: string; link?: string }) {
  counted("msg");
  return (
    <div className={`td-msg ${msgKind(kind)}`} title={text}>
      <span>{text}</span>
      {link && <a className="td-msg-link" href={link} onMouseDown={(e) => e.stopPropagation()}>{LAUNCHER_LINK}</a>}
    </div>
  );
});

function MuteButton({ sound }: { sound: SoundLike }) {
  const [muted, setMuted] = useState(sound.muted);
  const [blocked, setBlocked] = useState(sound.blocked);
  useEffect(() => {
    sound.unlock(); // try at once: works when the browser allows it (e.g. after a click on an earlier page)
    const id = window.setInterval(() => setBlocked(sound.blocked), 500);
    return () => window.clearInterval(id);
  }, [sound]);
  if (blocked && !muted) {
    // Browsers keep a page silent until it's clicked: e.g. a watcher moved here by the player's Play again.
    return (
      <button className="icon-btn sound-blocked" title="Your browser is holding sound back until you click"
        onMouseDown={(e) => { e.stopPropagation(); sound.unlock(); setBlocked(sound.blocked); }}>
        <span style={{ fontSize: 13, lineHeight: 1 }}>🔇 Click for sound</span>
      </button>
    );
  }
  return (
    <button className="icon-btn" title={muted ? "Sound off" : "Sound on"}
      onMouseDown={(e) => { e.stopPropagation(); sound.unlock(); sound.setMuted(!muted); setMuted(!muted); }}>
      <span style={{ fontSize: 16, lineHeight: 1 }}>{muted ? "🔇" : "🔊"}</span>
    </button>
  );
}

export interface SoundLike { muted: boolean; blocked: boolean; unlock(): void; setMuted(m: boolean): void }

export const SPEEDS = [1, 2, 4];

/** The controls at the top bar's right end. `spectators` is the names joined by "\n" (a primitive, T1). */
export const Controls = memo(function Controls({ time, spectators, speed, isPlayer, over, pausedByPlayer, launcherUrl, sound,
  onSpeed, onConcede, onPause }: {
  time: number; spectators: string; speed: number; isPlayer: boolean; over: boolean; pausedByPlayer: boolean; launcherUrl: string;
  sound: SoundLike; onSpeed: (s: number) => void; onConcede: () => void; onPause: () => void;
}) {
  counted("controls");
  const [confirmQuit, setConfirmQuit] = useState(false);
  const [specOpen, setSpecOpen] = useState(false);
  const names = spectators ? spectators.split("\n") : [];
  return (
    <div className="td-controls">
      <div className="stat compact" title="Time survived (not counting pauses)"><Clock /><b>{formatClock(time)}</b></div>
      <div className="stat compact clickable" onMouseDown={(e) => { e.stopPropagation(); setSpecOpen((o) => !o); }} title="Who is watching">
        <Eye /><b>{names.length}</b>
        {specOpen && (
          <div className="popover">
            <div className="popover-title">Spectating</div>
            {names.length ? names.map((n, i) => <div key={i} className="popover-row">{n}</div>)
              : <div className="popover-row muted">Nobody yet</div>}
          </div>
        )}
      </div>
      {!over && (
        <div className="speed" title="Fast forward: the same game, played faster" onMouseDown={(e) => e.stopPropagation()}>
          {SPEEDS.map((s) => (
            <button key={s} className={`speed-btn ${speed === s ? "on" : ""}`} disabled={!isPlayer} onClick={() => onSpeed(s)}>{s}×</button>
          ))}
        </div>
      )}
      <MuteButton sound={sound} />
      {isPlayer && !over && (
        confirmQuit ? (
          <div className="quit-confirm" onMouseDown={(e) => e.stopPropagation()}>
            <span>End the game?</span>
            <button className="btn danger" onClick={() => { setConfirmQuit(false); onConcede(); }}>Quit</button>
            <button className="btn" onClick={() => setConfirmQuit(false)}>Keep playing</button>
          </div>
        ) : (
          <button className="icon-btn quit-btn" title="Quit: end the game now" onMouseDown={(e) => { e.stopPropagation(); setConfirmQuit(true); }}>
            <span style={{ fontSize: 13, fontWeight: 700 }}>Quit</span>
          </button>
        )
      )}
      {!isPlayer && ( // owner: "there doesnt seem to be a way to exit when im spectating tower defense"
        <a className="icon-btn quit-btn" href={launcherUrl} title="Stop watching: back to the launcher"
          onMouseDown={(e) => e.stopPropagation()} style={{ textDecoration: "none" }}>
          <span style={{ fontSize: 13, fontWeight: 700 }}>Leave</span>
        </a>
      )}
      {isPlayer && !over && (
        <button className="icon-btn" onMouseDown={(e) => { e.stopPropagation(); onPause(); }} title="Pause (P)">
          <PauseGlyph paused={pausedByPlayer} />
        </button>
      )}
    </div>
  );
});

// ------------------------------------------------------------------------------------------------ bottom bar parts
/** The help legend (was a box over the map's bottom-left corner). */
export const Legend = memo(function Legend() {
  counted("legend");
  return (
    <div className="help">
      <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> walk</span>
      <span><b>Right-click</b> or <kbd>B</kbd> build</span>
      <span><b>Left-click</b> select</span>
      <span><kbd>P</kbd> pause</span>
    </div>
  );
});

/** The bottom bar: legend (players, until they first walk), the watch badge (spectators), the place hint while
 *  placing a tower (it followed the cursor over the map), and who else is watching. */
export const BottomBar = memo(function BottomBar({ legend, watching, placeLabel, placeReason, spectators }: {
  legend: boolean; watching: string; placeLabel: string; placeReason: string; spectators: string;
}) {
  counted("bottom");
  const names = spectators ? spectators.split("\n") : [];
  return (
    <div className="bottombar">
      {placeLabel ? (
        <div className={`place-hint ${placeReason ? "bad" : "good"}`}><b>{placeLabel}</b><span>{placeReason || "Left-click to build"}</span></div>
      ) : legend ? <Legend /> : null}
      {watching && <div className="watch-badge"><Eye /> Watching {watching}</div>}
      {names.length > 0 && (
        <div className="spectators" title={names.join(", ")}>
          {names.slice(0, 6).map((n, i) => <span key={i}>{n}</span>)}{names.length > 6 && <span>+{names.length - 6}</span>}
        </div>
      )}
    </div>
  );
});
