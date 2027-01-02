// Messages between the browser and holdem-backend (docs/holdem-architecture.md §3; names match the backend).
export const LAUNCHER_URL: string =
  (import.meta.env?.VITE_LAUNCHER_URL as string | undefined)?.trim() || "https://matchmaker.loki-console.com/";

export type Legal = { fold: boolean; check: boolean; call: number; bet: boolean; min_raise_to: number | null; max_raise_to: number | null };
export type SeatView = {
  seat: number; name: string; color: string; stack: number; status: "starting" | "active" | "sitting_out" | "out";
  place?: number | null; connected: boolean; host: boolean; you: boolean; bet?: number; folded?: boolean;
  all_in?: boolean; in_hand?: boolean; cards?: string[] | null; shown?: boolean;
};
export type Pot = { amount: number; eligible: number[] };
export type Winner = { seat: number; amount: number; hand: string | null };
export type View = {
  state: "starting" | "playing" | "ended"; now: number; host: string; max_players: number; seats: SeatView[];
  you: { seat: number | null; role: "player" | "watcher"; identity: string; name: string; color: string; host: boolean;
         hand_name?: string | null; legal?: Legal | null; can_show?: boolean; sitting_out?: boolean };
  watchers: string[];
  rematch: { from: string; expires_at: number; accepted_names: string[] } | null;
  result: { reason: string; places: { name: string; place: number | null; seat: number }[] } | null;
  game?: { hand_no: number; button: number | null; level: number; blinds: [number, number]; ante: number;
           next_level_at: number | null; next_blinds: [number, number] | null; next_hand_at: number | null };
  hand?: { hand_no: number; street: string; phase: string; board: string[]; pot: number; pots: Pot[]; seq: number;
           sb_seat: number; bb_seat: number; winners: Winner[] };
  to_act?: { seat: number; deadline: number | null; tease_at: number | null };
  draw?: Record<string, string> | null;
  /** minutes until the table closes because nobody does anything; null while people play */
  idle?: number | null;
};
export type LogLine = { n: number; t: number; hand_no: number | null; kind: string; seat: number | null; text: string };
export type ChatLine = { n: number; t: number; name: string; role: string; color: string; text: string; emote?: string };
export type Level = { level: number; sb: number; bb: number; ante: number };
export type Settings = { starting_chips: number; blind_minutes: number; action_seconds: number; starting_blinds: string;
  max_players: number; antes: boolean; tease_after_seconds: number };
export type GameEvent = { e: string; seat?: number; action?: string; [k: string]: unknown };

export type ServerMessage =
  | { type: "hello"; protocol: number; role: "player" | "watcher"; identity: string; name: string; host: string;
      settings: Settings; schedule: Level[]; menus: { teases: Record<string, string>; emotes: Record<string, string> };
      log: LogLine[]; chat: ChatLine[]; now: number }
  | { type: "state"; seq: number; view: View; events: GameEvent[]; log: LogLine[] }
  | ({ type: "chat" } & ChatLine)
  | { type: "tease"; from: string; color: string; target_seat: number; sound: string }
  | { type: "emote"; from: string; seat: number | null; id: string; color: string }
  | { type: "error"; message: string; fatal?: boolean }
  | { type: "notice"; message: string }
  | { type: "ended"; reason: string; places: { name: string; place: number | null }[] }
  | { type: "redirect"; url: string };

export type Action = "fold" | "check" | "call" | "bet" | "raise" | "all_in";
export type ClientMessage =
  | { type: "sit_in" } | { type: "sit_out" } | { type: "show" } | { type: "rematch" }
  | { type: "ping"; t?: number } | { type: "here" }
  | { type: "act"; hand_id: number; seq: number; action: Action; amount?: number }
  | { type: "chat"; text: string } | { type: "tease"; sound: string } | { type: "emote"; id: string };

const SERVER = /^\d{1,3}(-\d{1,3}){3}$/;

/** WebSocket URL for the ticket in the page URL, or null when opened without one (start from the launcher). */
export function websocketUrl(location: { protocol: string; host: string }, search: URLSearchParams): string | null {
  const ticket = search.get("ticket");
  if (!ticket) return null;
  const q = new URLSearchParams({ ticket });
  const sessionId = search.get("session_id");
  if (sessionId) q.set("session_id", sessionId);
  // Every game runs on its own server (docs/game-servers.md): the launcher's ?p= names it. Without it: any server.
  const server = search.get("p") ?? "";
  const route = SERVER.test(server) ? `/p/${server}` : "";
  return `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}${route}/ws/holdem/?${q.toString()}`;
}

/** Only follow redirects (rematch) to the launcher (its lobby) or Hold'em's own host: never any other
 *  *.loki-console.com site (a compromised or unrelated subdomain must not receive players). */
export function isSafeRedirect(url: string, ownHost: string = globalThis.location?.hostname ?? ""): boolean {
  try {
    const u = new URL(url);
    const launcher = new URL(LAUNCHER_URL).hostname;
    return u.protocol === "https:" && u.username === "" && u.password === "" && u.port === ""
      && (u.hostname === launcher || (ownHost !== "" && u.hostname === ownHost));
  } catch {
    return false;
  }
}

export function parse(data: string): ServerMessage | null {
  try {
    const m = JSON.parse(data);
    return m && typeof m.type === "string" ? (m as ServerMessage) : null;
  } catch {
    return null;
  }
}
