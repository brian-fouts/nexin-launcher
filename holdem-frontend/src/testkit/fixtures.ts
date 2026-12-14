// Test fixtures: server messages for a table, used by the vitest DOM tests and the HUD screenshot harness
// (tools/hud-shots). Never imported by the game itself.
import type { Legal, SeatView, ServerMessage, View } from "../net/protocol";

export const MENUS = { // holdem-backend/holdem/reactions.py
  emotes: { cheer: "cheer", clap: "clap", trombone: "sad trombone", laugh: "laugh", gasp: "gasp", boing: "boing",
    rimshot: "rimshot", kiss: "kiss", burp: "burp", fart: "fart", moneyrain: "money rain", gg: "GG (ding ding)" },
  teases: { clock: "ticking clock", crickets: "crickets", snore: "snore", drumroll: "drum roll", foghorn: "foghorn",
    rooster: "rooster", kazoo: "kazoo", yawn: "yawn", musicbox: "music box", oogah: "oogah horn" },
};

export const NAMES = ["You", "Ada", "Bram", "Cleo", "Dex", "Elif", "Finn", "Gus", "Hana"];
export const COLORS = ["#01B9EF", "#F3990F", "#7ef0a8", "#ff4fb8", "#c9a0ff", "#ffd84d", "#ff7a59", "#8fd3ff", "#e0e0e0"];

export function hello(now = 1000): ServerMessage {
  return { type: "hello", protocol: 1, role: "player", identity: "id-0", name: "You", host: "id-0",
    settings: { starting_chips: 1500, blind_minutes: 10, action_seconds: 30, starting_blinds: "10/20", max_players: 9,
      antes: false, tease_after_seconds: 10 },
    schedule: [{ level: 1, sb: 10, bb: 20, ante: 0 }], menus: MENUS, log: [], chat: [], now };
}

export type TableOpts = { players?: number; toAct?: number; hand?: number; seq?: number; street?: string;
  bets?: Record<number, number>; stacks?: Record<number, number>; legal?: Legal | null; folded?: number[]; now?: number };

/** A playing table with `players` seats; you are seat 0. `legal` is only sent when it is your turn (as the server does). */
export function table(o: TableOpts = {}): View {
  const n = o.players ?? 4;
  const toAct = o.toAct ?? 1;
  const seats: SeatView[] = Array.from({ length: n }, (_, i) => ({
    seat: i, name: NAMES[i], color: COLORS[i], stack: o.stacks?.[i] ?? 1480, status: "active", connected: true, host: i === 0,
    you: i === 0, bet: o.bets?.[i] ?? 0, folded: o.folded?.includes(i) ?? false, all_in: false, in_hand: true,
    cards: i === 0 ? ["Ah", "Kd"] : null, shown: false,
  }));
  const now = o.now ?? 1000;
  return {
    state: "playing", now, host: "id-0", max_players: 9, seats,
    you: { seat: 0, role: "player", identity: "id-0", name: "You", color: COLORS[0], host: true, hand_name: "Ace-king",
      legal: toAct === 0 ? (o.legal ?? null) : null, can_show: false, sitting_out: false },
    watchers: [], rematch: null, result: null,
    game: { hand_no: o.hand ?? 3, button: 1, level: 1, blinds: [10, 20], ante: 0, next_level_at: now + 300, next_blinds: [15, 30],
      next_hand_at: null },
    hand: { hand_no: o.hand ?? 3, street: o.street ?? "preflop", phase: "betting", board: o.street === "flop" ? ["2c", "7d", "Js"] : [],
      pot: 30, pots: [], seq: o.seq ?? 5, sb_seat: 1, bb_seat: 2, winners: [] },
    to_act: { seat: toAct, deadline: now + 25, tease_at: now - 1 },
  };
}

export function state(seq: number, view: View): ServerMessage {
  return { type: "state", seq, view, events: [], log: [] };
}

export const LEGAL_CALL: Legal = { fold: true, check: false, call: 20, bet: false, min_raise_to: 40, max_raise_to: 1500 };
