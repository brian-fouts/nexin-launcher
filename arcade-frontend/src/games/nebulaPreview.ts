// Nexin Nebula in the Menagerie (docs/art/nexin-nebula.md): the Scout, the big hulls, the station and the home docks as the game draws
// them, with a button per state. No server; nebulaArtPage.ts draws them (?preview=scout|interceptor|fighter|gunship|frigate|dreadnought|station|dock) and the Menagerie
// shows the page in a frame (matchmaker-frontend terrainFrames.ts).
import { ARM_ANGLES, BARE, type ArmState, type Loadout, type StationLook } from "../art/nebulaModels";
import type { Actor, Made as View } from "./nebulaArtPage";
import RULES from "./nebulaFullRules.json";

export interface Live { view: View; zoom: number; caption: string; buttons: { id: string; label: string }[]; press(id: string, t: number): void }
const FULL: Loadout = { engine: 3, shield: 3, bot: 3, gun: "needle" };

/** One Scout of each team, turning so every side is seen. */
function scout(): Live {
  const X = [-1.5, -0.5, 0.5, 1.5], away = { on: false }, thrust = { on: true };
  const actors: Actor[] = X.map((x, team) => ({ team, fit: { ...BARE }, at: (t: number) => { const w = wrecks[team]; if (away.on && t - w.at > 2.2) w.at = t; const a = t * 0.5 + team * 1.6, p = thrust.on ? 1 : 0; return { x: away.on ? 3000 : x * 86, y: 0, a, px: Math.cos(a) * p, py: Math.sin(a) * p }; } }));
  const wrecks = X.map((x, team) => ({ team, x: x * 86, y: 0, vx: 12, vy: 0, a: 0, at: -1e9, seed: team * 7 + 2 }));
  const states: Record<string, { label: string; fit?: Partial<Loadout>; hurt?: number; idle?: boolean; patch?: number; mend?: boolean; struck?: number }> = {
    bare: { label: "Bare" }, engine1: { label: "Engine 1", fit: { engine: 1 } }, engine2: { label: "Engine 2", fit: { engine: 2 } }, engine3: { label: "Engine 3", fit: { engine: 3 } },
    shield1: { label: "Shield 1", fit: { shield: 1 } }, shield2: { label: "Shield 2", fit: { shield: 2 } }, shield3: { label: "Shield 3", fit: { shield: 3 } },
    bot1: { label: "Repair bot 1", fit: { bot: 1 } }, bot2: { label: "Repair bot 2", fit: { bot: 2 } }, bot3: { label: "Repair bot 3", fit: { bot: 3 } },
    needle: { label: "Needle gun", fit: { gun: "needle" } }, full: { label: "Everything", fit: FULL }, idle: { label: "Everything, engine off", fit: FULL, idle: true },
    scorched: { label: "Scorched", hurt: 1 }, torn: { label: "Torn open", hurt: 2 }, shimmer: { label: "Shield stops a shot", fit: { shield: 3 }, patch: 0.8 },
    welding: { label: "Bot welding", fit: { bot: 3 }, hurt: 1, mend: true, idle: true }, down: { label: "Destroyed" },
  };
  return {
    view: { me: -1, cam: [0, 0], actors, wrecks }, zoom: 2.7, caption: "The Scout in each team's colours",
    buttons: Object.entries(states).map(([id, s]) => ({ id, label: s.label })),
    press(id, t) {
      const s = states[id]; if (!s) return;
      away.on = id === "down"; thrust.on = !s.idle;
      for (const w of wrecks) w.at = away.on ? t + 0.15 * w.team : -1e9;
      for (const o of actors) { o.fit = { ...BARE, ...s.fit }; o.hurt = s.hurt ?? 0; o.patch = s.patch; o.mend = s.mend; }
    },
  };
}

/** What differs between the big hulls' pages: `gap` between the four ships, the picture's zoom, where the one that fires
 *  stands and how far it aims, and its two guns by their buttons. A charging gun swells first; a beam burns on and heats. */
interface Big { name: string; gap: number; zoom: number; stand: number; aim: number; every: number; big: "shock" | "focus" | "charged" | "rail" | "remote"; bigLabel: string; fires: readonly [string, string]; charge?: number; beam?: readonly [number, number]; heat?: number }
const BIG: Record<"dreadnought" | "interceptor" | "gunship" | "fighter" | "frigate", Big> = {
  dreadnought: { name: "Dreadnought", gap: 104, zoom: 1.75, stand: -165, aim: 290, every: 2.5, big: "shock", bigLabel: "Shockwave gun", fires: ["Siege gun fires", "Shockwave gun fires"] },
  interceptor: { name: "Interceptor", gap: 84, zoom: 2.3, stand: -150, aim: 0, every: 0, big: "focus", bigLabel: "Focusing laser", fires: ["Laser burns", "Focusing laser heats up"], beam: [RULES.weapons.laser.range, RULES.weapons.focus.range], heat: 1 / RULES.weapons.focus.heat },
  gunship: { name: "Gunship", gap: 96, zoom: 2, stand: -165, aim: 330, every: 2, big: "charged", bigLabel: "Charged plasma gun", fires: ["Plasma gun fires", "Charged plasma fires"], charge: RULES.weapons.charged.charge },
  fighter: { name: "Fighter", gap: 88, zoom: 2.2, stand: -260, aim: 520, every: 1.5, big: "rail", bigLabel: "Railgun", fires: ["Cannon fires", "Railgun charges and fires"], charge: RULES.weapons.rail.charge },
  frigate: { name: "Missile frigate", gap: 104, zoom: 1.75, stand: -230, aim: 430, every: 1 / RULES.weapons.missile.rate, big: "remote", bigLabel: "Remote warheads", fires: ["Missiles fire", "Remote warheads fire"] },
};
/** One big ship of each team, turning; the buttons that fire show one ship and the full size of what it does. */
function bigHull(cls: keyof typeof BIG): Live {
  const X = [-1.5, -0.5, 0.5, 1.5], B = BIG[cls], ALL: Loadout = { cls, engine: 3, shield: 3, bot: 3, gun: B.big }; let id = "bare", one = 0, since = 0;
  const wrecks = X.map((x, team) => ({ cls, team, x: x * B.gap, y: 0, vx: 8, vy: 0, a: 0, at: -1e9, seed: team * 7 + 2 }));
  const actors: Actor[] = X.map((x, team) => ({ team, fit: { cls }, at: (t: number) => {
    const s = states[id], w = wrecks[team]; if (s.down) { if (t - w.at > 3) w.at = t; return { x: 3000, y: 0, a: 0, px: 0, py: 0 }; }
    if (s.fires) return { x: team === one ? B.stand : 3000, y: 0, a: 0, px: 0, py: 0 };
    const a = t * 0.35 + team * 1.6, p = s.idle ? 0 : 1; return { x: x * B.gap, y: 0, a, px: p * Math.cos(a), py: p * Math.sin(a) };
  } }));
  const states: Record<string, { label: string; fit?: Partial<Loadout>; hurt?: number; idle?: boolean; patch?: number; mend?: boolean; fires?: boolean; down?: boolean }> = {
    bare: { label: "Bare" }, engine1: { label: "Engine 1", fit: { engine: 1 } }, engine2: { label: "Engine 2", fit: { engine: 2 } }, engine3: { label: "Engine 3", fit: { engine: 3 } },
    shield1: { label: "Shield 1", fit: { shield: 1 } }, shield2: { label: "Shield 2", fit: { shield: 2 } }, shield3: { label: "Shield 3", fit: { shield: 3 } },
    bot1: { label: "Repair bot 1", fit: { bot: 1 } }, bot2: { label: "Repair bot 2", fit: { bot: 2 } }, bot3: { label: "Repair bot 3", fit: { bot: 3 } },
    big: { label: B.bigLabel, fit: { gun: B.big } }, full: { label: "Everything", fit: ALL }, idle: { label: "Everything, engine off", fit: ALL, idle: true },
    fire: { label: B.fires[0], fires: true }, fireBig: { label: B.fires[1], fit: { gun: B.big }, fires: true },
    scorched: { label: "Scorched", hurt: 1 }, torn: { label: "Torn open", hurt: 2 }, shimmer: { label: "Shield stops a shot", fit: { shield: 3 }, patch: 0.8 },
    welding: { label: "Bot welding", fit: { bot: 3 }, hurt: 1, mend: true, idle: true }, down: { label: "Destroyed", down: true },
  };
  return {
    view: { me: -1, cam: [0, 0], actors, wrecks }, zoom: B.zoom, caption: `The ${B.name} in each team's colours`,
    buttons: [...Object.entries(states).map(([k, s]) => ({ id: k, label: s.label })), { id: "team", label: "Next team" }],
    press(k, t) {
      if (k === "team") one = (one + 1) % 4; else if (states[k]) id = k;
      const s = states[id], up = s.fit?.gun === B.big; since = t;
      const into = (now: number) => Math.max(0, now - since - 0.4) % B.every;
      for (const w of wrecks) w.at = s.down ? t + 0.2 * w.team : -1e9;
      for (const o of actors) {
        o.fit = { ...BARE, ...s.fit, cls }; o.hurt = s.hurt ?? 0; o.patch = s.patch; o.mend = s.mend; o.charge = undefined; o.beam = undefined;
        o.fires = s.fires && !B.beam ? { from: t + 0.4 + (up ? B.charge ?? 0 : 0), to: 1e9, every: B.every, aim: B.aim } : undefined;
        if (s.fires && up && B.charge) o.charge = (now) => { const u = into(now); return u < B.charge! ? u / B.charge! : 0; };
        if (s.fires && B.beam) o.beam = (now) => { const u = (now - t - 0.4) % 7; return u > 0 && u < 5.5 ? { len: B.beam![up ? 1 : 0], stopped: false, heat: up ? Math.min(1, u / B.heat!) : 0 } : null; };
      }
    },
  };
}

const four = (s: ArmState): ArmState[] => [s, s, s, s], GONE = four("gone");
/** The station, passing from the state it is in to the one asked for just as in a match. */
function station(): Live {
  let team = 1, at = 0, id = "whole";
  const look = (o: Partial<StationLook>): StationLook => ({ team, arms: four("whole"), orb: "whole", open: 0, burnt: 0, aim: ARM_ANGLES, ...o });
  const dead = () => look({ team: -1, arms: GONE, open: 1, orb: "none", burnt: 1 });
  const states: Record<string, [string, (t: number) => StationLook]> = {
    start: ["Nobody's yet", () => look({ team: -1, arms: four("none"), orb: "none", open: 1 })], whole: ["Whole", () => look({})],
    worn: ["Arms scorched", () => look({ arms: four("worn") })], hurt: ["Arms torn open", () => look({ arms: four("hurt") })],
    breaks: ["An arm breaks off", (t) => look({ arms: [t < 0.6 ? "hurt" : "gone", "whole", "worn", "hurt"] })],
    bare: ["Orb bare", () => look({ arms: GONE, open: 1 })], cracks: ["Orb's first cracks", () => look({ arms: GONE, open: 1, orb: "worn" })], web: ["Orb about to go", () => look({ arms: GONE, open: 1, orb: "hurt" })],
    blast: ["Orb destroyed", (t) => t < 0.6 ? look({ arms: GONE, open: 1, orb: "hurt" }) : dead()],
    taken: ["Captured", (t) => t < 0.6 ? dead() : look({ orb: "worn", open: t < 2 ? 1 : 0, arms: [0, 1, 2, 3].map((i): ArmState => t > 2 + i * 0.9 ? "worn" : "gone") })],
  };
  return {
    view: { me: -1, cam: [0, 0], actors: [], station: look({}), story: (t) => states[id][1](t - at) }, zoom: 1.25, caption: "The station",
    buttons: [...Object.entries(states).map(([k, s]) => ({ id: k, label: s[0] })), { id: "team", label: "Next team" }],
    press(k, t) { if (k === "team") team = (team + 1) % 4; else if (states[k]) { id = k; at = t; } },
  };
}

/** The four home docks: a Scout held by its clamps, launching, or none. */
function dock(): Live {
  let id = "docked", at = 0;
  const docks = [0, 1, 2, 3].map((team) => ({ team, x: (team - 1.5) * 235, y: 0, a: team * Math.PI / 2 + 0.35 })), actors: Actor[] = docks.map((d) => ({ team: d.team, at: (t: number) => {
    const s = id === "launch" ? Math.max(0, ((t - at) % 3) - 0.8) : 0, u = Math.min(1, s * 4), far = id === "empty" ? 3000 : 340 * s * (0.4 + 0.6 * u), c = Math.cos(d.a), n = Math.sin(d.a);
    return { x: d.x + c * far, y: d.y + n * far, a: d.a, px: s ? c : 0, py: s ? n : 0 };
  } }));
  return {
    view: { me: -1, cam: [0, 0], docks, actors }, zoom: 1.2, caption: "The home docks",
    buttons: [{ id: "docked", label: "Docked" }, { id: "launch", label: "Launching" }, { id: "empty", label: "Empty" }],
    press(k, t) { id = k; at = t; for (const o of actors) o.leaves = k === "launch" ? { every: 3, from: t + 0.8 } : undefined; },
  };
}

export const LIVE: Record<string, () => Live> = { scout, interceptor: () => bigHull("interceptor"), fighter: () => bigHull("fighter"), gunship: () => bigHull("gunship"), frigate: () => bigHull("frigate"), dreadnought: () => bigHull("dreadnought"), station, dock };
