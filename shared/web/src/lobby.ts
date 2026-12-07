// Lobby rules as plain functions (tested): who is host, who may change bots, what the host sees.
export interface LobbyPlayer { id: string; name: string; connected: boolean; host: boolean; you: boolean; index: number }
export interface LobbyModel { players: LobbyPlayer[]; bots: number; isHost: boolean; canEditBots: boolean; watchers: string[] }

export function lobbyModel(lobby: any, meId: string, role: string): LobbyModel {
  const players: LobbyPlayer[] = (lobby?.players || []).map((p: any, i: number) => ({
    id: p.id, name: p.name, connected: !!p.connected, host: !!p.host, you: p.id === meId, index: i,
  }));
  const isHost = role === "player" && lobby?.host === meId;
  return { players, bots: lobby?.bots || 0, isHost, canEditBots: isHost && (lobby?.max_bots || 0) > 0,
    watchers: lobby?.watchers || [] };
}

/** <game>.example.com -> matchmaker.example.com (the launcher); anything else (localhost) -> the real launcher. */
export function launcherUrl(host: string): string {
  const parts = host.split(":")[0].split(".");
  if (parts.length < 3) return "https://matchmaker.loki-console.com/";
  return `https://${["matchmaker", ...parts.slice(1)].join(".")}/`;
}
