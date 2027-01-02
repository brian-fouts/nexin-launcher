// Matchmaker v2 protocol for Tower Defense (docs/matchmaker-spec.md §6). Pure functions, unit-tested.
export const LAUNCHER_URL: string =
  (import.meta.env?.VITE_LAUNCHER_URL as string | undefined)?.trim() || "https://matchmaker.loki-console.com/";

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
  return `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}${route}/ws/tower-defense/?${q.toString()}`;
}

/** Only follow redirects to our own sites (Play again ticket URLs). */
export function isSafeRedirect(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && (u.hostname === "loki-console.com" || u.hostname.endsWith(".loki-console.com"));
  } catch {
    return false;
  }
}

// ------------------------------------------------------------------------------------- messages
export type Point = [number, number];
export type Tree = [number, number, number, number, number]; // x, z, radius, kind (0 pine, 1 round), scale
export type Rock = [number, number, number];

export type Bridge = { x: number; z: number; angle: number; length: number; width: number };

export type GameMap = {
  seed: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  path: { halfWidth: number; points: Point[] };
  river: { halfWidth: number; points: Point[] };
  lakes: [number, number, number][];
  bridges: Bridge[];
  trees: Tree[];
  rocks: Rock[];
  castle: { x: number; z: number; r: number };
  spawn: { x: number; z: number };
};

export type TowerConfig = {
  label: string;
  description: string;
  cost: number;
  radius: number;
  range: number;
  attack: string;
  color: string;
  [key: string]: unknown;
};

export type GameConfig = {
  rules: { startingLives: number; startingGold: number; endlessLevel: number; tickRate: number; snapshotEvery: number };
  character: { speed: number; radius: number; color: string };
  monsters: Record<string, { label: string; description?: string; health: number; speed: number; radius: number; gold: number; color: string; armor?: number; evasion?: number }>;
  towers: Record<string, TowerConfig>;
  levels?: { level: number; title?: string; hint?: string }[];
};

export type Hello = { type: "hello"; role: "player" | "watcher"; me: string; player: string | null; map: GameMap; config: GameConfig };

/** [id, type, x, z, level, aim, firing, upgradeCost | null, sellValue, beacon boost [damage, range] | null,
 *  each weapon's aim (towers with 2+ weapons) | null, the player's target priority | null (default)] */
export type TowerRow = [number, string, number, number, number, number, number, number | null, number, ([number, number] | null)?,
  (number[] | null)?, (Priority | null)?];
/** What a tower shoots first (owner: chosen per tower; the default is the original behaviour). */
export type Priority = "first" | "last" | "closest" | "furthest" | "strongest" | "weakest";
/** [id, x, z, hp, maxHp, status bits, gold] */
/** [id, x, z, hp, maxHp, status bits, gold, kind, speed now (share of normal), share of road done, damage over time/s] */
export type MonsterRow = [number, number, number, number, number, number, number, string, number?, number?, number?];
/** [id, kind, x, z, level of the tower that fired it] */
export type ProjectileRow = [number, string, number, number, number?];
/** [id, x, z, radius, seconds left, burning (1) or not (0)] */
export type PuddleRow = [number, number, number, number, number, number?];
export type GameEvent = [string, ...unknown[]];

export type Snapshot = {
  type: "snap";
  t: number;
  phase: "countdown" | "wave" | "over";
  paused: boolean;
  pausedBy: "player" | "disconnect" | "loading" | null;
  level: number;
  /** Fast forward: game steps per tick (1, 2 or 4); the game itself is the same. */
  speed?: number;
  /** Started from the launcher's starting wave/gold options; such games aren't saved for analytics. */
  debug?: { level: number; gold: number } | null;
  endless: boolean;
  countdown: number | null;
  nextWaveSize: number | null;
  remaining: number | null;
  lives: number;
  gold: number;
  result: string | null;
  /** Minutes until the game ends because the player does nothing; null while they play. */
  idle?: number | null;
  /** Only once the game is over. */
  summary?: import("./summary").Summary | null;
  player: Point;
  /** The player picked a tower too far away: the character walks there and builds on arrival. */
  buildOrder?: [string, number, number] | null;
  towers: TowerRow[];
  monsters: MonsterRow[];
  projectiles: ProjectileRow[];
  puddles: PuddleRow[];
  /** [tower id, monster ids hit (target first), reach when it pierces everything to its range] */
  beams: [number, number[], number?][];
  events: GameEvent[];
  spectators: string[];
};

export const STATUS = {
  SLOWED: 1, CHILLED: 2, FROZEN: 4, BURNING: 8, CORRODED: 16, PLAGUED: 32, OILED: 64, MARKED: 128,
} as const;

export type ServerMessage =
  | Hello
  | Snapshot
  | { type: "error"; message: string; relaunch?: boolean }
  | { type: "redirect"; url: string }
  | { type: "pong" };

export type ClientMessage =
  | { type: "input"; dx: number; dz: number }
  | { type: "place"; tower: string; x: number; z: number }
  | { type: "upgrade"; id: number }
  | { type: "sell"; id: number }
  | { type: "priority"; id: number; priority: Priority | "default" }
  | { type: "pause"; paused: boolean }
  | { type: "start_now" }
  | { type: "speed"; speed: number }
  | { type: "concede" }
  | { type: "play_again" }
  | { type: "here" }
  | { type: "ping" };
