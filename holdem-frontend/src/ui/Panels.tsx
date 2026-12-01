import { useEffect, useRef, useState } from "react";
import type { ChatLine, LogLine, View } from "../net/protocol";
import { EMOTE_ICONS } from "../audio/sounds";

type Tab = "chat" | "log" | "all";

function useStickyScroll(dep: unknown) {
  const ref = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  useEffect(() => {
    const el = ref.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [dep]);
  const onScroll = () => {
    const el = ref.current;
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
  };
  return { ref, onScroll };
}

function seatColor(view: View | null, seat: number | null) {
  return view?.seats.find((s) => s.seat === seat)?.color;
}

export function SidePanel({ chat, log, view, me, onSend }: { chat: ChatLine[]; log: LogLine[]; view: View | null;
  me: string; onSend: (text: string) => void }) {
  const [tab, setTab] = useState<Tab>("all");
  const [text, setText] = useState("");
  const [seen, setSeen] = useState({ chat: 0, log: 0 });
  const lastChat = chat.at(-1)?.n ?? 0;
  const lastLog = log.at(-1)?.n ?? 0;
  useEffect(() => {
    if (tab === "chat" || tab === "all") setSeen((s) => ({ ...s, chat: lastChat }));
    if (tab === "log" || tab === "all") setSeen((s) => ({ ...s, log: lastLog }));
  }, [tab, lastChat, lastLog]);
  type Item = { key: string; t: number; node: JSX.Element };
  const items: Item[] = [];
  if (tab !== "log") for (const c of chat) items.push({ key: `c${c.n}`, t: c.t, node: (
    <div className={`chat-line${c.name === me ? " mine" : ""}`}>
      <b style={{ color: c.color }}>{c.name}{c.role === "watcher" ? " (watching)" : c.role === "out" ? " (out)" : ""}</b>
      {c.emote ? <span className="emote-line">{EMOTE_ICONS[c.emote] ?? ""} {c.text}</span> : <span>{c.text}</span>}
    </div>) });
  if (tab !== "chat") for (const l of log) items.push({ key: `l${l.n}`, t: l.t, node: (
    <div className={`log-line k-${l.kind}`} style={l.seat != null && l.kind !== "street" ? { borderLeftColor: seatColor(view, l.seat) } : undefined}>{l.text}</div>) });
  items.sort((a, b) => a.t - b.t);
  const { ref, onScroll } = useStickyScroll(items.length);
  const send = () => {
    const t = text.trim();
    if (!t) return;
    onSend(text.slice(0, 500));
    setText("");
  };
  const badge = (n: number) => (n > 0 ? <i className="badge">{n > 99 ? "99+" : n}</i> : null);
  return (
    <aside className="side">
      <div className="tabs">
        <button className={tab === "all" ? "on" : ""} onClick={() => setTab("all")}>All</button>
        <button className={tab === "chat" ? "on" : ""} onClick={() => setTab("chat")}>Chat{tab === "log" && badge(chat.filter((c) => c.n > seen.chat).length)}</button>
        <button className={tab === "log" ? "on" : ""} onClick={() => setTab("log")}>Log{tab === "chat" && badge(log.filter((l) => l.n > seen.log).length)}</button>
      </div>
      <div className="lines" ref={ref} onScroll={onScroll}>{items.map((i) => <div key={i.key}>{i.node}</div>)}</div>
      {tab !== "log" && (
        <div className="chat-input">
          <input value={text} maxLength={500} placeholder="Say something…" onChange={(e) => setText(e.target.value)}
                 onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") send(); }} />
          <button onClick={send}>Send</button>
        </div>
      )}
    </aside>
  );
}
