import type { ChatLine, GameEvent, Level, LogLine, ServerMessage, Settings, View } from "../net/protocol";

export type Bubble = { id: number; seat: number | null; text: string; color: string; at: number };
export type Store = {
  hello: { role: string; identity: string; settings: Settings; schedule: Level[];
           menus: { teases: Record<string, string>; emotes: Record<string, string> } } | null;
  view: View | null;
  seq: number;
  log: LogLine[];
  chat: ChatLine[];
  bubbles: Bubble[];
  error: string | null;
  fatal: string | null;
  notice: string | null;
  clockOffset: number; // server time - local time, seconds
  lastEvents: GameEvent[];
};

export const initial: Store = { hello: null, view: null, seq: 0, log: [], chat: [], bubbles: [], error: null, fatal: null,
  notice: null, clockOffset: 0, lastEvents: [] };

let bubbleId = 0;
const KEEP_LOG = 500;
const KEEP_CHAT = 200;

function merge<T extends { n: number }>(old: T[], add: T[], keep: number): T[] {
  const seen = new Set(old.map((l) => l.n));
  return [...old, ...add.filter((l) => !seen.has(l.n))].slice(-keep);
}

export type Msg = ServerMessage | { type: "clear_error" } | { type: "expire_bubbles"; now: number } | { type: "closed" };

export function reduce(s: Store, m: Msg, localNow: number = Date.now() / 1000): Store {
  switch (m.type) {
    case "hello":
      return { ...s, hello: { role: m.role, identity: m.identity, settings: m.settings, schedule: m.schedule, menus: m.menus },
        log: m.log.slice(-KEEP_LOG), chat: m.chat.slice(-KEEP_CHAT), clockOffset: m.now - localNow, fatal: null };
    case "state":
      if (m.seq <= s.seq && s.view) return s; // late message: the newest view wins
      return { ...s, view: m.view, seq: m.seq, log: merge(s.log, m.log, KEEP_LOG), lastEvents: m.events,
        clockOffset: m.view.now ? m.view.now - localNow : s.clockOffset };
    case "chat":
      return { ...s, chat: merge(s.chat, [m], KEEP_CHAT) };
    case "tease":
      return { ...s, bubbles: [...s.bubbles, { id: ++bubbleId, seat: m.target_seat, text: `${m.from}: ${m.sound}`, color: m.color, at: localNow }] };
    case "emote":
      return { ...s, bubbles: [...s.bubbles, { id: ++bubbleId, seat: m.seat, text: `${m.from}: ${m.id}`, color: m.color, at: localNow }] };
    case "error":
      return m.fatal ? { ...s, fatal: m.message } : { ...s, error: m.message };
    case "notice":
      return { ...s, notice: m.message };
    case "clear_error":
      return { ...s, error: null };
    case "expire_bubbles":
      return { ...s, bubbles: s.bubbles.filter((b) => m.now - b.at < 3) };
    case "closed":
      return s.fatal ? s : { ...s, fatal: "Disconnected." };
    default:
      return s;
  }
}

/** Seconds left until a server timestamp. */
export function secondsUntil(serverTs: number | null | undefined, s: Store, localNow: number = Date.now() / 1000): number | null {
  if (serverTs == null) return null;
  return serverTs - (localNow + s.clockOffset);
}
