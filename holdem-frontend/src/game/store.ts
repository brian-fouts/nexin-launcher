import type { ChatLine, GameEvent, Level, LogLine, ServerMessage, Settings, View } from "../net/protocol";
import { addReaction, reactionFor, REACTION_SECONDS, type Reaction } from "./reactions";

/** How long a queued-action clear reason stays in the message line (H2: at least 3 s). */
export const NOTE_SECONDS = 4;
export type Store = {
  hello: { role: string; identity: string; settings: Settings; schedule: Level[];
           menus: { teases: Record<string, string>; emotes: Record<string, string> } } | null;
  view: View | null;
  seq: number;
  log: LogLine[];
  chat: ChatLine[];
  reactions: Reaction[]; // incoming emotes/teases, shown in the top bar's message line (never over the table)
  note: { text: string; at: number } | null; // why a queued action was cleared
  error: string | null;
  fatal: string | null;
  notice: string | null;
  clockOffset: number; // server time - local time, seconds
  lastEvents: GameEvent[];
};

export const initial: Store = { hello: null, view: null, seq: 0, log: [], chat: [], reactions: [], note: null, error: null, fatal: null,
  notice: null, clockOffset: 0, lastEvents: [] };

const KEEP_LOG = 500;
const KEEP_CHAT = 200;

function merge<T extends { n: number }>(old: T[], add: T[], keep: number): T[] {
  const seen = new Set(old.map((l) => l.n));
  return [...old, ...add.filter((l) => !seen.has(l.n))].slice(-keep);
}

export type Msg = ServerMessage | { type: "clear_error" } | { type: "expire"; now: number } | { type: "note"; text: string; now: number } | { type: "closed" };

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
    case "emote": {
      const r = reactionFor(m.type, m.type === "emote" ? m.id : m.sound, m.from, m.color, s.hello?.menus, localNow);
      return r ? { ...s, reactions: addReaction(s.reactions, r) } : s; // HQ6: unknown ids are dropped
    }
    case "error":
      return m.fatal ? { ...s, fatal: m.message } : { ...s, error: m.message };
    case "notice":
      return { ...s, notice: m.message };
    case "clear_error":
      return { ...s, error: null };
    case "note":
      return { ...s, note: m.text ? { text: m.text, at: m.now } : null };
    case "expire": {
      // HQ8: same object back when nothing expired, so a tick re-renders nothing
      const reactions = s.reactions.filter((r) => m.now - r.at < REACTION_SECONDS);
      const note = s.note && m.now - s.note.at >= NOTE_SECONDS ? null : s.note;
      return reactions.length === s.reactions.length && note === s.note ? s : { ...s, reactions, note };
    }
    case "closed":
      // after the game its server stops a minute later: the results stay up, with nothing to complain about
      return s.fatal || s.view?.state === "ended" ? s : { ...s, fatal: "Disconnected." };
    default:
      return s;
  }
}

/** Seconds left until a server timestamp. */
export function secondsUntil(serverTs: number | null | undefined, s: Store, localNow: number = Date.now() / 1000): number | null {
  if (serverTs == null) return null;
  return serverTs - (localNow + s.clockOffset);
}
