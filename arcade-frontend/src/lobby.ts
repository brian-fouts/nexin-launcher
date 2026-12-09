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

/** The host's Start button. Owner (2026-12-09): "the host should start the game AFTER they have decided the correct
 *  people are in the correct seats". Greyed out for the server's start grace (`start_in`), and with empty seats the
 *  first click only asks "Start with N bots?" (a second click starts). */
export interface StartButton { enabled: boolean; label: string; confirm: boolean; note: string }

export function openSeats(model: LobbyModel): number {
  return model.sides ? model.sides.reduce((n, s) => n + s.open, 0) : 0;
}

export function startButton(model: LobbyModel, waitMs: number, confirming: boolean): StartButton {
  const open = openSeats(model);
  const bots = `${open} empty seat${open === 1 ? "" : "s"} will be bot${open === 1 ? "" : "s"}`;
  if (waitMs > 0) return { enabled: false, label: `Start game (${Math.ceil(waitMs / 1000)})`, confirm: false,
    note: "Waiting a moment so friends can join and pick a side." };
  if (open > 0 && confirming) return { enabled: true, label: `Yes, start with ${open} bot${open === 1 ? "" : "s"}`,
    confirm: false, note: `Start now? ${bots}.` };
  return { enabled: true, label: "Start game", confirm: open > 0, note: open > 0 ? `Start when everyone is seated (${bots}).` : "" };
}

/** Only a real mouse/touch click starts a game: Enter/Space on a focused button (detail 0) does not. */
export function isPointerClick(ev: { detail?: number }): boolean {
  return (ev.detail ?? 0) > 0;
}

/** What a click on the host's Start button does: send "start", ask to confirm (empty seats), or nothing. */
export function startClick(btn: StartButton, ev: { detail?: number }): "send" | "confirm" | "ignore" {
  if (!btn.enabled || !isPointerClick(ev)) return "ignore";
  return btn.confirm ? "confirm" : "send";
}
