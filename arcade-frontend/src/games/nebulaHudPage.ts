// Nexin Nebula's HUD on its own (/nexin-nebula?art&hud=<state>, no server): every state of the station plaque, the hull, the log
// and the minimap, for the art-director's review and scripts/nebula-shots.mjs. States are listed in STATES.
import { loadHudArt, nebulaCrosshair, type MapView, type PlaqueLook } from "../art/nebulaHudArt";
import { NebulaHud } from "./nebulaHud";
import { stationNews, TIPS, type StationRow } from "./nebulaLogic";
import type { GameCtx } from "./types";

type Arms = PlaqueLook["arms"];
interface State { teams: number; me: number; hp: number; st: StationRow | null; arms: Arms; open: boolean; hurt?: boolean; burnt?: boolean; seen?: boolean; dead?: boolean; careful?: boolean; at: [number, number]; aim: number; ship?: Record<string, unknown>; hint?: string }
const all = (a: Arms[number]): Arms => [a, a, a, a], row = (o: number, a: number[], b: number, c: [number, number, number] = [-1, 0, 0]): StationRow => ({ o, a, b, c });
const STATES: Record<string, State> = {
  start: { teams: 2, me: 0, hp: 150, st: null, arms: all("none"), open: true, seen: false, at: [1900, 3000], aim: 0 },
  neutral: { teams: 2, me: 0, hp: 150, st: row(-1, [0, 0, 0, 0], 0), arms: all("none"), open: true, seen: true, at: [2620, 3080], aim: 0.2 },
  taking: { teams: 3, me: 7, hp: 118, st: row(-1, [0, 0, 0, 0], 0, [1, 9, 0]), arms: all("none"), open: true, seen: true, at: [3060, 2950], aim: 2 },
  contested: { teams: 4, me: 10, hp: 74, st: row(-1, [0, 0, 0, 0], 0, [3, 9, 1]), arms: all("gone"), open: true, burnt: true, seen: true, at: [3100, 3200], aim: 4 },
  held: { teams: 2, me: 1, hp: 150, st: row(0, [10, 10, 10, 10], 10), arms: all("whole"), open: false, seen: true, at: [2900, 3050], aim: 5 },
  fought: { teams: 2, me: 1, hp: 41, st: row(1, [10, 4, 0, 3], 10), arms: ["whole", "hurt", "gone", "hurt"], open: false, seen: true, at: [2600, 2900], aim: 0.4 },
  bare: { teams: 3, me: 2, hp: 96, st: row(2, [0, 0, 0, 0], 9), arms: all("gone"), open: true, seen: true, at: [2700, 3300], aim: 5.4 },
  cracked: { teams: 4, me: 2, hp: 12, st: row(3, [0, 0, 0, 0], 4), arms: all("gone"), open: true, hurt: true, seen: true, at: [3300, 2800], aim: 2.6 },
  bought0: { teams: 2, me: 1, hp: 150, st: row(0, [10, 10, 10, 10], 10), arms: all("whole"), open: false, seen: true, at: [2990, 2990], aim: 5, ship: { gold: 150, sh: 0, shMax: 0, parts: [0, 0, 0] }, hint: "Press B to shop" },
  bought1: { teams: 4, me: 4, hp: 118, st: row(1, [10, 4, 0, 3], 10), arms: ["whole", "hurt", "gone", "hurt"], open: false, seen: true, at: [2600, 2900], aim: 0.4, ship: { gold: 1240, sh: 31, shMax: 45, gun: "needle", parts: [2, 1, 0] } },
  bought3: { teams: 3, me: 9, hp: 150, st: row(2, [10, 10, 10, 10], 10), arms: all("whole"), open: false, seen: true, at: [2700, 3300], aim: 5.4, ship: { gold: 85, sh: 90, shMax: 90, gun: "needle", parts: [3, 3, 3] } },
  dead: { teams: 2, me: 0, hp: 0, st: row(1, [10, 7, 0, 10], 10), arms: ["whole", "whole", "gone", "whole"], open: false, seen: false, dead: true, at: [1500, 1400], aim: 1 },
  lowdead: { teams: 2, me: 0, hp: 0, st: row(1, [10, 7, 0, 10], 10), arms: ["whole", "whole", "gone", "whole"], open: false, seen: false, dead: true, careful: true, at: [1500, 1400], aim: 1, ship: { by: [7, "missile"], gold: 85, sh: 0, shMax: 90, parts: [3, 3, 3] } },
  lowfly: { teams: 2, me: 0, hp: 40, st: row(1, [10, 7, 0, 10], 10), arms: ["whole", "whole", "gone", "whole"], open: false, seen: false, careful: true, at: [1500, 1400], aim: 1, ship: { gold: 85, sh: 0, shMax: 90, parts: [3, 3, 3] } },
};
/** The widest a name can be: 24 characters (the matchmaker's NAME_MAX). */
const WIDEST = "W".repeat(24);
const NAMES = ["Nova", "Rigel", "Vega", "Mira", "Altair", "Deneb", "Sirius", "Antares", "Castor", "Pollux", "Spica", "Bellatrix"];

export async function nebulaHudPage(app: HTMLElement, name: string) {
  const s = STATES[name] ?? STATES.held, per = 12 / s.teams, stage = document.createElement("div"), canvas = document.createElement("canvas"), hud = document.createElement("div");
  stage.className = "stage"; hud.className = "hud"; stage.append(canvas, hud); app.append(stage); canvas.style.background = "#05040d"; canvas.style.cursor = nebulaCrosshair(false);
  await loadHudArt();
  const tip = new URLSearchParams(location.search).get("tip"); // which tip after a death, with the widest pilot and gun name
  const ui = new NebulaHud({ canvas, hud, role: "player", me: { id: "x" } } as unknown as GameCtx);
  const board = NAMES.map((n, i) => [i, (s.careful || tip !== null) && i === 7 ? WIDEST : n, 1, (i * 7) % 11, (i * 5) % 9]), docks = Array.from({ length: s.teams }, (_, t) => { const a = Math.PI + (t * Math.PI * 2) / s.teams; return { x: 3000 + 1100 * Math.cos(a), y: 3000 + 1100 * Math.sin(a), team: t }; });
  const map: MapView = { size: 6000, x: s.at[0], y: s.at[1], me: s.dead ? null : s.aim, docks, station: { x: 3000, y: 3000, team: s.st && s.st.b > 0 ? s.st.o : -1, arms: s.arms, burnt: !!s.burnt },
    ships: board.filter(([i]) => i !== s.me).map(([i]) => ({ x: 3000 + 900 * Math.cos(Number(i) * 2.4), y: 3000 + 500 * Math.sin(Number(i) * 1.7), team: Math.floor(Number(i) / per) })) };
  const stat = { nteams: s.teams, perTeam: per, killLimit: 100, minutes: 30, weapons: { light: { name: "Light guns" }, missile: { name: "Ballistic missiles" } }, station: { capture: 15 } };
  const g = { t: 336, sc: [41, 37, 8, 100].slice(0, s.teams), bv: 1, board, st: s.st, me: { id: s.me, hp: s.hp, max: 150, st: s.dead ? "dead" : "flying", back: 3.4, by: tip === "0" ? [-1, "arm"] : [7, tip === null ? "light" : "missile"], ...s.ship } };
  ui.view(g, stat, "", { team: map.station!.team, arms: s.arms, open: s.open, orbHurt: !!s.hurt, burnt: !!s.burnt, seen: s.seen !== false }, map);
  const kill = (v: number, by: number, w = "light", tm = -1) => ui.log.kill({ v, by, tm, w }, s.me, ui.nameOf, stat.weapons);
  kill(3, 8); ui.log.news(stationNews({ k: "take", o: 1 }), false); kill(9, s.me); kill(5, -1, "arm", 0); kill(s.me, 7, s.careful ? "missile" : "light"); ui.log.news(stationNews({ k: "orb", o: 0, tm: 1 }), true);
  ui.view(g, stat, s.dead ? TIPS()[Number(tip ?? 5)] : "", { team: map.station!.team, arms: s.arms, open: s.open, orbHurt: !!s.hurt, burnt: !!s.burnt, seen: s.seen !== false }, map, s.careful);
  if (s.hint) ui.canShop(true);
  ui.frame();
  (window as unknown as { __nebula: unknown }).__nebula = { ready: true, state: name };
}
export const HUD_STATES = Object.keys(STATES);
