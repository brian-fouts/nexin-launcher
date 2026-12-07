// Lobby rules as plain functions (tested): who is host, who may change bots, what the host sees.
export interface LobbyPlayer { id: string; name: string; connected: boolean; host: boolean; you: boolean; index: number }
export interface LobbySide { index: number; seats: number; players: LobbyPlayer[]; open: number; mine: boolean; canSit: boolean }
export interface LobbyModel { players: LobbyPlayer[]; bots: number; isHost: boolean; canEditBots: boolean; watchers: string[];
  /** games where players pick a side (Castle Squabble): each side's seats, who sits there, how many are open */
  sides: LobbySide[] | null }

export function lobbyModel(lobby: any, meId: string, role: string): LobbyModel {
  const players: LobbyPlayer[] = (lobby?.players || []).map((p: any, i: number) => ({
    id: p.id, name: p.name, connected: !!p.connected, host: !!p.host, you: p.id === meId, index: i,
  }));
  const isHost = role === "player" && lobby?.host === meId;
  const sv = lobby?.sides;
  let sides: LobbySide[] | null = null;
  if (sv && sv.n) {
    sides = Array.from({ length: sv.n }, (_, t) => {
      const here = players.filter((p) => (sv.of?.[p.id] ?? 0) === t);
      const seats = Number(sv.per?.[t] ?? 0);
      const mine = here.some((p) => p.you);
      return { index: t, seats, players: here, open: Math.max(0, seats - here.length), mine, canSit: false };
    });
    for (const s of sides) s.canSit = role === "player" && !s.mine && s.open > 0;
  }
  return { players, bots: lobby?.bots || 0, isHost, canEditBots: isHost && (lobby?.max_bots || 0) > 0,
    watchers: lobby?.watchers || [], sides };
}

/** arcade.example.com -> matchmaker.example.com (the launcher). */
export function launcherUrl(host: string): string {
  const h = host.replace(/^arcade\./, "matchmaker.");
  return h === host && !host.startsWith("matchmaker.") ? "https://matchmaker.loki-console.com/" : `https://${h}/`;
}
