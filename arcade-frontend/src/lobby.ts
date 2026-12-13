// Lobby rules as plain functions (tested): who is host, who may change bots, what the host sees.
export interface LobbyPlayer { id: string; name: string; connected: boolean; host: boolean; you: boolean; index: number }
export interface LobbySide { index: number; seats: number; players: LobbyPlayer[]; open: number; mine: boolean; canSit: boolean }
/** One seat of a seat-grid lobby (Flintlock Flags): open, a player, or a bot the host put there. */
export interface GridSeat { team: number; seat: number; kind: "open" | "player" | "bot"; player: LobbyPlayer | null;
  /** you may sit here (open, you are a player) */ canSit: boolean;
  /** the host may put a bot here (open) or take its bot out (bot) */ canBot: boolean }
export interface GridTeam { index: number; name: string; seats: GridSeat[] }
export interface LobbyGrid { teams: GridTeam[]; standing: LobbyPlayer[]; seated: boolean; filled: number;
  /** Chonk Sticks (owner 2026-12-12: "teams must always be an even number of players"): Start needs equal filled seats */
  even: boolean;
  /** Flintlock Flags (owner 2026-12-12: "ctf should always have balanced teams"): uneven teams start through
   *  "Fill with bots", which seats bots on the smaller teams until all match the biggest (room.py fill_bots) */
  fill: boolean;
  /** per team: filled seats that would play (bots + connected players), and connected players alone */
  counts: number[]; humans: number[] }
export interface LobbyModel { players: LobbyPlayer[]; bots: number; isHost: boolean; canEditBots: boolean; watchers: string[];
  /** games where players pick a side (Castle Squabble): each side's seats, who sits there, how many are open */
  sides: LobbySide[] | null;
  /** seat-grid games (owner 2026-12-11, Flintlock Flags): the lobby starts empty with 2 teams of seats; players sit or
   *  stand up, the host puts bots in specific seats, and the game starts when the host clicks Start */
  grid: LobbyGrid | null }

/** The lobby's footer: how friends get in, and whether arriving after the start still plays (the server's
 *  `lobby.late`: false for seat games like Chonk Sticks and Flintlock Flags, where late arrivals watch). With the
 *  Invite friends button (share.ts) the launcher sentence goes: the button says how. */
export function joinNote(lobby: any, invite = false): string {
  const how = invite ? "" : "Friends join this game from the launcher. ";
  return how + (lobby?.late === false
    ? "Take a seat before the host starts: anyone who arrives later watches."
    : "Players can also drop in after the start while there's room.");
}

/** The lobby block of a state message: the room leaves it out while playing when it didn't change (room.py
 *  lobby_sent, Chonk Sticks tech C3), so the last one stands. */
export function keptLobby(m: { lobby?: any }, last: any): any {
  return m.lobby ?? last;
}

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
  let grid: LobbyGrid | null = null;
  const gv = lobby?.grid;
  if (gv && Array.isArray(gv.seats)) {
    const byId = new Map(players.map((p) => [p.id, p]));
    const seatedIds = new Set<string>();
    const player = role === "player";
    const teams: GridTeam[] = gv.seats.map((row: any[], t: number) => ({
      index: t, name: gv.teams?.[t] ?? `Team ${t + 1}`,
      seats: (row || []).map((c: any, i: number): GridSeat => {
        if (c?.bot) return { team: t, seat: i, kind: "bot", player: null, canSit: false, canBot: isHost };
        if (c?.id) {
          seatedIds.add(c.id);
          const p = byId.get(c.id) ?? { id: c.id, name: "Player", connected: false, host: false, you: c.id === meId, index: 0 };
          return { team: t, seat: i, kind: "player", player: p, canSit: false, canBot: false };
        }
        return { team: t, seat: i, kind: "open", player: null, canSit: player, canBot: isHost };
      }),
    }));
    const filled = teams.reduce((n, t) => n + t.seats.filter((s) => s.kind !== "open").length, 0);
    const plays = (s: GridSeat) => s.kind === "bot" || (s.kind === "player" && !!s.player?.connected);
    const counts = teams.map((t) => t.seats.filter(plays).length);
    const humans = teams.map((t) => t.seats.filter((s) => s.kind === "player" && !!s.player?.connected).length);
    grid = { teams, standing: players.filter((p) => !seatedIds.has(p.id)), seated: seatedIds.has(meId), filled,
      even: !!gv.even, fill: !!gv.fill, counts, humans };
  }
  return { players, bots: lobby?.bots || 0, isHost, canEditBots: isHost && (lobby?.max_bots || 0) > 0,
    watchers: lobby?.watchers || [], sides, grid };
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
  if (model.grid) { // exactly the seats play: empty seats stay empty, anyone standing watches
    const g = model.grid;
    const n = g.standing.length;
    const standing = n ? ` ${n} standing player${n === 1 ? "" : "s"} will watch.` : "";
    if (waitMs > 0) return { enabled: false, label: `Start game (${Math.ceil(waitMs / 1000)})`, confirm: false,
      note: "Waiting a moment so friends can join and sit down." };
    if (g.filled === 0) return { enabled: false, label: "Start game", confirm: false, note: "Sit down or put a bot in a seat first." };
    if (g.even) { // the server refuses the same (room.py start_refusal)
      const low = g.counts.indexOf(Math.min(...g.counts));
      const uneven = g.counts[low] < 1 || g.counts.some((n) => n !== g.counts[0]);
      if (uneven && g.fill) { // one click: the server seats the bots, then starts
        const want = Math.max(1, ...g.counts), add = g.counts.reduce((n, c) => n + want - c, 0);
        return { enabled: true, label: "Fill with bots", confirm: false,
          note: `${g.counts.join(" vs ")}: ${add} bot${add === 1 ? "" : "s"} fill the smaller team${g.counts.filter((c) => c < want).length === 1 ? "" : "s"} to ${want} each, then the game starts.${standing}` };
      }
      if (g.counts[low] < 1 || g.counts.some((n) => n !== g.counts[0])) return { enabled: false,
        label: `Teams must be even: add a bot to ${g.teams[low]?.name ?? "the smaller team"}`, confirm: false,
        note: `${g.counts.join(" vs ")} seats filled.` };
      return { enabled: true, label: "Start game", confirm: false, note: (teamHint(g) + standing).trim() };
    }
    return { enabled: true, label: "Start game", confirm: false, note: `Empty seats stay empty.${standing}` };
  }
  const open = openSeats(model);
  const bots = `${open} empty seat${open === 1 ? "" : "s"} will be bot${open === 1 ? "" : "s"}`;
  if (waitMs > 0) return { enabled: false, label: `Start game (${Math.ceil(waitMs / 1000)})`, confirm: false,
    note: "Waiting a moment so friends can join and pick a side." };
  if (open > 0 && confirming) return { enabled: true, label: `Yes, start with ${open} bot${open === 1 ? "" : "s"}`,
    confirm: false, note: `Start now? ${bots}.` };
  return { enabled: true, label: "Start game", confirm: open > 0, note: open > 0 ? `Start when everyone is seated (${bots}).` : "" };
}

/** Game-designer D5: a non-blocking hint when the teams are even but their human counts differ, e.g.
 *  "3 humans vs 0: the bots' side is weaker." (the side with fewer people has more bots). Empty when they match. */
export function teamHint(g: LobbyGrid): string {
  const h = g.humans;
  if (h.length < 2 || h.every((n) => n === h[0])) return "";
  const lo = h.indexOf(Math.min(...h));
  const side = h[lo] === 0 ? "the bots' side" : `${g.teams[lo]?.name ?? "that side"} (more bots)`;
  return `${h[0]} human${h[0] === 1 ? "" : "s"} vs ${h.slice(1).join(" vs ")}: ${side} is weaker.`;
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
