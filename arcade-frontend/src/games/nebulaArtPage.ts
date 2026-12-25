// Nexin Nebula's art page (/nexin-nebula?art, no server): every finished piece at game size through the game camera, for
// the art-director's review and scripts/nebula-shots.mjs. Pieces are listed in VIEWS; ?view=<name> picks one, &bare
// hides the picker, ?preview=scout|interceptor|fighter|gunship|frigate|dreadnought|station|dock is the Menagerie's page with a button per state (nebulaPreview.ts), &sprite renders one of SPRITES on a clear ground for the HUD sheet (tools/nebula/hud.py), &t=<seconds> holds a moment still, &zoom=<n> looks closer (review only).
import { NoToneMapping, OrthographicCamera, Scene, SRGBColorSpace, WebGLRenderer } from "three";
import { canvasSize, watchCanvasSize } from "./types";
import { NebulaFx } from "../art/nebulaFx";
import { NEBULA_TEAMS, teamColor } from "../art/nebulaMaterial";
import { ARM_ANGLES, armUp, ClampModel, DOCK, DockModel, lightScene, loadModels, ShipModel, BARE, type Loadout, StationModel, STATION, topCamera, viewSize, ShipWreck, type ArmState, type StationLook } from "../art/nebulaModels";
import { BARK_S, BIG_MUZZLE_S, FLARE_S, LAUNCH_S, SPIT_S } from "./nebulaScene";
import { flight, flown } from "./nebulaPredict";
import { LIVE } from "./nebulaPreview";
import RULES from "./nebulaFullRules.json";
import { BLAST_S, blastFront, type BlastKind } from "../art/nebulaBig";
import { previewButtons, previewCaption } from "../previewEmbed";
import { StationShow } from "../art/nebulaShow";
import { NebulaSpace } from "../art/nebulaSpace";

/** The guns that burst, with the numbers the game plays by. */
const HEAVY = { siege: RULES.weapons.siege, shock: RULES.weapons.shock, plasma: RULES.weapons.plasma, charged: RULES.weapons.charged, missile: RULES.weapons.missile, remote: RULES.weapons.remote } as const;
/** The two guns of each class that fires shot by shot. */
const GUNS_OF = { gunship: ["plasma", "charged"], fighter: ["cannon", "rail"], frigate: ["missile", "remote"], dreadnought: ["siege", "shock"], interceptor: ["plasma", "plasma"] } as const;
interface Pose { x: number; y: number; a: number; px: number; py: number }
export interface Actor { fit?: Partial<Loadout>; mend?: boolean; leaves?: { from: number; every: number }; patch?: number; team: number; at: (t: number) => Pose; hurt?: number; own?: boolean; fires?: { from: number; to: number; every: number; aim?: number; /** how far off the ships stand that a shell or a rail shot meets, and how thick they are */ meets?: number[]; deep?: number }; shield?: boolean; struck?: number; /** its beam: how far it reaches, what stops it, 0..1 how hot; or the charge at its nozzle */ beam?: (t: number) => { len: number; stopped: boolean; heat: number } | null; charge?: (t: number) => number }
const SHOT = { speed: 620, range: 420 }, ARM_SHOT = { speed: 500, range: 320, every: 0.62 };
/** How far a heavy shot flies here before it bursts, when the view doesn't say. */
const AIM = 300;
const HIT_S = 0.35; // how long a hit shows
const wave = (t: number, period: number, k = 0) => Math.sin((t / period + k) * Math.PI * 2);

/** A small attack on a station Orange holds: Blue's two Scouts come in from the left, two defenders sit on the deck. */
function fight(): { actors: Actor[]; me: number; station: StationLook } {
  const face = (x: number, y: number, tx: number, ty: number) => Math.atan2(ty - y, tx - x);
  const me = (t: number): Pose => { const x = -262 + 26 * wave(t, 7), y = 34 + 52 * wave(t, 9, 0.1); return { x, y, a: face(x, y, -60, -20 + 40 * wave(t, 5)), px: 0.85, py: 0.5 * wave(t, 9, 0.35) }; };
  const mate = (t: number): Pose => { const x = -120 + 90 * wave(t, 11, 0.3), y = -196 + 16 * wave(t, 6); return { x, y, a: face(x, y, 40, -40), px: wave(t, 11, 0.55), py: 0 }; };
  const def1 = (t: number): Pose => { const x = -64 + 42 * wave(t, 8, 0.2), y = -34 + 46 * wave(t, 10, 0.4), m = me(t); return { x, y, a: face(x, y, m.x, m.y), px: 0, py: wave(t, 10, 0.65) }; };
  const def2 = (t: number): Pose => { const x = 78 + 30 * wave(t, 9, 0.7), y = 66 + 26 * wave(t, 7, 0.3), m = mate(t); return { x, y, a: face(x, y, m.x, m.y), px: wave(t, 9, 0.95), py: 0 }; };
  const far = (t: number): Pose => { const a = t * 0.5; return { x: 318 + 50 * Math.cos(a), y: -70 + 90 * Math.sin(a), a: a + Math.PI / 2, px: -Math.sin(a), py: Math.cos(a) }; };
  return { me: 0, actors: [
    { team: 0, at: me, fires: { from: 0, to: 9, every: 0.125 } }, { team: 0, at: mate, hurt: 2, fires: { from: 0, to: 9, every: 0.125 } },
    { team: 1, at: def1, fires: { from: 0, to: 9, every: 0.125 } }, { team: 1, at: def2 }, { team: 1, at: far }],
    station: { team: 1, arms: ["whole", "whole", "hurt", "whole"], orb: "whole", open: 0, burnt: 0, aim: [...ARM_ANGLES] } };
}

const look = (o: Partial<StationLook>): StationLook => ({ team: 1, arms: ["whole", "whole", "whole", "whole"], orb: "whole", open: 0, burnt: 0, aim: [...ARM_ANGLES], ...o });
export interface Made { actors: Actor[]; me: number; station?: StationLook; story?: (t: number) => StationLook; wrecks?: { cls?: Exclude<Loadout["cls"], "scout">; team: number; x: number; y: number; vx: number; vy: number; a: number; at: number; seed: number }[]; cam?: [number, number]; quiet?: boolean; sky?: [number, number]; extra?: (fx: NebulaFx, t: number) => void; docks?: { x: number; y: number; a: number; team: number }[] }
interface View { name: string; make: () => Made }
/** The map is a 6000 px square whose edges join: the shortest way round, and a place back on the map. */
const MAP = 6000, near = (d: number) => d - MAP * Math.round(d / MAP);

/** Two ships of `team` over each part of their own deck: the thin lamp ring, the collar and the lid, the plates, an arm. */
const ownDeck = (): Made => {
  const spots: [number, number, number][] = [[-111, 6, 0.4], [79, 79, 2.2], [-42, -42, 0.9], [58, 6, 3.9], [2, 24, 5.2], [-60, 72, 5.6], [134, -20, 1.3], [-20, -134, 2.8], [-92, -10, 1.6], [132, 137, 0.8]];
  return { me: -1, cam: [0, 0], station: look({}), actors: spots.map(([x, y, a]) => ({ team: 1, own: true, at: () => ({ x, y, a, px: Math.cos(a), py: Math.sin(a) }) })) };
};
/** The art-director's test: a Scout of each team inside each blast (and three that overlap); &t = the blast's age. */
function blastSheet(deck: boolean, which: string, tint = 0): Made {
  const spots: [number, number, number][] = [[-55, -48, 0.4], [60, -40, 2.2], [-50, 58, 4], [62, 52, 5.4]], at = deck ? [-5] : [-520, -215, 250];
  return { me: -1, cam: [0, 0], quiet: true, station: deck ? look({}) : undefined, actors: at.flatMap((cx, k) => spots.map(([x, y, a], team) => ({ team, at: still(cx + x * (k === 2 || deck ? 1.05 : 1), y, a, 0) }))),
    extra: (fx, t) => { const one = (w: BlastKind, x: number, y: number, late: number, seed: number) => fx.big.burst(w, x, y, HEAVY[w].blast, t + late, seed, teamColor(tint)), three = (x: number) => { one("siege", x - 45, -20, 0, 3); one("shock", x + 45, -15, -0.02, 4); one("shock", x, 45, 0.05, 5); };
      if (which === "all") { one("siege", -520, 0, 0, 3); one("shock", -215, 0, 0, 4); three(250); } else if (which === "three") three(0); else one(which as BlastKind, 0, 0, 0, 3); } };
}
/** The same test for plasma: a full splash and a plain one in every colour with a Scout of each team in it, and three that overlap. */
function splashSheet(deck: boolean, plain = false): Made {
  const big: [number, number, number][] = [[-40, -38, 0.4], [44, -32, 2.2], [-36, 42, 4], [44, 40, 5.4]], small: [number, number, number][] = [[-20, -14, 0.4], [22, -12, 2.2], [-16, 22, 4], [22, 20, 5.4]];
  const at = plain ? [] : deck ? [[-75, -20, 0], [90, 20, 2]] : [0, 1, 2, 3].map((c) => [(c - 2.6) * 205, -110, c]), little = plain ? [0, 1, 2, 3].map((c) => [c % 2 ? 64 : -64, c > 1 ? 60 : -60, c]) : deck ? [] : [0, 1, 2, 3].map((c) => [(c - 2.6) * 205, 85, c]), three = 470;
  const inside = (list: number[][], spots: [number, number, number][]) => list.flatMap(([cx, cy]) => spots.map(([x, y, a], team) => ({ team, at: still(cx + x, cy + y, a, 0) })));
  return { me: -1, cam: [0, 0], quiet: true, station: deck ? look({}) : undefined, actors: [...inside(at, big), ...inside(little, small), ...(deck ? [] : inside([[three, 0]], big))],
    extra: (fx, t) => { const one = (w: BlastKind, x: number, y: number, c: number, late = 0) => fx.big.burst(w, x, y, HEAVY[w].blast, t + late, c * 3 + 1, NEBULA_TEAMS[c].color); for (const [x, y, c] of at) one("charged", x, y, c); for (const [x, y, c] of little) one("plasma", x, y, c);
      if (!deck) { one("charged", three - 35, -25, 0); one("charged", three + 40, -10, 1, 0.02); one("charged", three, 40, 3, -0.02); } } };
}
/** Is the railgun's charge as easy to see as the plasma's? One of each a team, both `t` of the way there. */
const railCharge = (deck: boolean): Made => ({ me: -1, cam: [0, 0], quiet: true, station: deck ? look({}) : undefined, actors: [0, 1, 2, 3].flatMap((team) => (["fighter", "gunship"] as const).map((cls, i): Actor => ({ team, fit: { cls, ...(team % 2 ? FULL : {}), gun: cls === "fighter" ? "rail" : "charged" }, at: still((team - 1.5) * 78, (i - 0.5) * 100, -0.35, 0), charge: (t) => Math.min(1, t) }))) });
/** Every view a big hull has: its prefix, its class, its better gun, how far apart they stand. */
function hullViews(k: string, name: string, cls: "interceptor" | "fighter" | "gunship" | "frigate", gun: "focus" | "rail" | "charged" | "remote", d: number): Record<string, View> {
  const bare = { cls }, full: Partial<Loadout> = { cls, engine: 3, shield: 3, bot: 3, gun }, steps: Partial<Loadout>[] = [{}, { gun }, full, { engine: 1 }, { engine: 2 }, { engine: 3 }, { shield: 1 }, { shield: 2 }, { shield: 3 }, { bot: 1 }, { bot: 2 }, { bot: 3 }];
  return {
    [k]: { name: `${name}, 4 teams, 8 headings`, make: () => headings(bare, 0, d) }, [k + "full"]: { name: `${name} with everything`, make: () => headings(full, 0, d) },
    [k + "big"]: { name: `${name}, bare and full`, make: () => ({ me: -1, cam: [0, 0], actors: [0, 1, 2, 3].flatMap((team) => [bare, full].map((fit, i) => ({ team, fit, at: still((team - 1.5) * d, (i - 0.5) * d * 0.8, -0.5, 0) }))) }) },
    [k + "steps"]: { name: `Everything a ${name} can carry`, make: () => ({ me: -1, cam: [0, 0], actors: steps.map((f, i) => ({ team: 0, fit: { ...bare, ...f }, at: still((i % 6 - 2.5) * d, (i > 5 ? 0.45 : -0.45) * d, 0, i % 6 > 2 && i < 6 ? 1 : 0) })) }) },
    [k + "damage"]: { name: `${name} damaged`, make: () => ({ me: -1, cam: [0, 0], actors: [0, 1, 2, 3].flatMap((team) => [0, 1, 2].map((hurt) => ({ team, hurt, fit: team % 2 ? full : bare, at: still((hurt - 1) * d * 0.95 + (team % 2 ? 1.55 : -1.55) * d, (team > 1 ? 0.5 : -0.5) * d, 0.35, 1) }))) }) },
    [k + "mend"]: { name: `${name} under repair`, make: () => ({ me: -1, cam: [0, 0], actors: [0, 1, 2].map((i) => ({ team: i, hurt: 1, mend: true, fit: { ...bare, bot: i + 1 }, at: still((i - 1) * d * 1.1, 0, 0.35, 0) })) }) },
    [k + "wreck"]: { name: `${name}s breaking up`, make: () => ({ me: -1, cam: [0, 0], actors: [], wrecks: [0, 1, 2, 3].map((team) => ({ cls, team, x: (team - 1.5) * 170, y: team % 2 ? 30 : -30, vx: 60 * Math.cos(team * 1.7), vy: 60 * Math.sin(team * 1.7), a: team * 1.7, at: 0.3 + team * 0.12, seed: team * 7 + 2 })) }) },
    [k + "dock"]: { name: `${name}s in their docks`, make: () => ({ me: -1, cam: [0, 0], docks: [0, 1, 2, 3].map((team) => ({ team, x: (team - 1.5) * 235, y: 0, a: team * Math.PI / 2 + 0.35 })), actors: [0, 1, 2, 3].map((team) => ({ team, fit: team % 2 ? full : bare, at: still((team - 1.5) * 235, 0, team * Math.PI / 2 + 0.35, 0) })) }) },
    [k + "launch"]: { name: `${name} launches`, make: () => { const at = (t0: number): Pose => { const t = Math.max(0, (t0 % 4) - 0.6), v = 300 * t - 60 * (1 - Math.exp(-4 * t)); return { x: v, y: -v * 0.06, a: -0.06, px: t > 0 ? 1 : 0, py: 0 }; };
      return { me: -1, cam: [120, 0], docks: [{ x: 0, y: 0, a: 0, team: 0 }], actors: [{ team: 0, fit: { ...bare, engine: 2 }, at, shield: true, leaves: { from: 0.6, every: 4 } }] }; } },
  };
}
const SIX = [["scout", "needle"], ["interceptor", "focus"], ["fighter", "rail"], ["gunship", "charged"], ["frigate", "remote"], ["dreadnought", "shock"]] as const;
/** One of each colour firing to the right: at a ship (the railgun through three), or in open space. */
function rangeOf(cls: "fighter" | "frigate", gun: "base" | "rail" | "remote"): Made {
  const rail = gun === "rail", every = cls === "frigate" ? 1 / RULES.weapons.missile.rate : rail ? 1.5 : 1 / RULES.weapons.cannon.rate, y = (team: number) => (team - 1.5) * 98 - 20;
  return { me: -1, cam: [0, 0], actors: [0, 1, 2, 3].flatMap((team): Actor[] => {
    const foe = (x: number, c: "scout" | "gunship"): Actor => ({ team: (team + 1) % 4, fit: { cls: c }, at: still(x, y(team), 2.4, 0) }), aim = cls === "frigate" ? 470 : rail ? 700 : 435;
    return [{ team, fit: { cls, gun }, at: still(-420, y(team), 0, 0), fires: { from: rail ? 1 : 0.2 + team * 0.11, to: 9, every, aim, meets: rail ? [238, 432] : cls === "fighter" ? [435] : undefined, deep: 40 }, charge: rail ? (t) => t % every < 1 ? t % every : 0 : undefined }, ...(cls === "frigate" ? [] : rail ? [foe(-162, "gunship"), foe(32, "gunship")] : [foe(38, "gunship")])]; }) };
}
/** The same test for the missile's blast and the warhead's: a Scout of each team in each, and three that overlap. */
function lateSheet(deck: boolean): Made {
  const spots: [number, number, number][] = [[-38, -34, 0.4], [40, -30, 2.2], [-34, 40, 4], [42, 38, 5.4]], at: [number, BlastKind, number][] = deck ? [[-60, "missile", 0], [125, "remote", 1]] : [[-480, "missile", 0], [-230, "remote", 1], [70, "missile", 2], [150, "remote", 3], [115, "missile", 1]];
  return { me: -1, cam: [0, 0], quiet: true, station: deck ? look({}) : undefined, actors: at.slice(0, 4).flatMap(([cx, , k]) => spots.map(([x, y, a], team) => ({ team, at: still(cx + x * (k === 1 ? 1.4 : 1), y, a, 0) }))),
    extra: (fx, t) => { for (const [x, w, k] of at) fx.big.burst(w, x, k === 1 && x === 115 ? 45 : 0, HEAVY[w].blast, t, k * 3 + 1); } };
}
/** Beams of both kinds: what they burn on the right, and at their own range on the left; the focused one heats up in 2 s. */
const heatUp = (t: number) => Math.min(1, (t % 4) / 2.4);
const beams = (gun: "base" | "focus"): Made => { const len = gun === "focus" ? RULES.weapons.focus.range : RULES.weapons.laser.range;
  return { me: -1, cam: [0, 0], actors: [0, 1, 2, 3].flatMap((team): Actor[] => { const y = (team - 1.5) * 92, heat = (t: number) => gun === "focus" ? heatUp(t) : 0; return [
    { team, fit: { cls: "interceptor", gun }, at: still(-430, y, 0, 0), beam: (t) => ({ len, stopped: false, heat: heat(t) }) },
    { team, fit: { cls: "interceptor", gun, engine: 2 }, at: (t) => ({ x: 60, y, a: 0.04 * wave(t, 3, team / 4), px: 0, py: 0 }), beam: (t) => ({ len: 214, stopped: true, heat: heat(t) }) }, { team: (team + 1) % 4, fit: { cls: "gunship" }, at: still(299, y, 2.6, 0) }]; }) }; };
/** The charge swelling at the nozzle of each colour's Gunship, `&t` through its 1.2 s; then it goes. */
const CHARGE_S = RULES.weapons.charged.charge, charging = (): Made => ({ me: -1, cam: [0, 0], actors: [0, 1, 2, 3].map((team): Actor => ({ team, fit: { cls: "gunship", gun: "charged", engine: team }, at: still((team - 1.5) * 175, (team % 2 - 0.5) * 60, -0.35, 0), charge: (t) => Math.min(1, (t % 2) / CHARGE_S) })) });
/** Both shots in the four colours, two headings each, still. */
const shotSheet = (): Made => ({ me: -1, cam: [0, 0], actors: [], extra: (fx) => {
  for (let i = 0; i < 4; i++) for (const [k, a] of [0, -0.6].entries()) {
    fx.slug(-150 + k * 75, (i - 1.5) * 34, a, NEBULA_TEAMS[i].color); fx.shell(20 + k * 85, (i - 1.5) * 34, a, NEBULA_TEAMS[i].color);
  }
} });
/** One Scout holding still and firing at the deck's edge, then at an arm: how a hit reads. */
const hits = (): Made => ({ me: 0, cam: [-130, 60], station: look({}), actors: [
  { team: 0, at: (t) => ({ x: -262, y: 20 + 24 * wave(t, 3), a: 0.05, px: 0, py: wave(t, 3, 0.25) }), fires: { from: 0, to: 9, every: 0.125 } },
  { team: 3, at: (t) => ({ x: -262, y: 205 + 8 * wave(t, 4), a: -0.25, px: 0, py: 0 }), fires: { from: 0, to: 9, every: 0.125 } }] });
/** The heaviest fight of release 1: all 12 ships at the station, every one firing. */
const twelve = (fit: Partial<Loadout> = {}): Made => ({ me: 0, cam: [0, 0], station: look({ arms: ["hurt", "whole", "hurt", "whole"] }), actors: Array.from({ length: 12 }, (_, i) => {
  const at = (t: number): Pose => { const b = i * Math.PI / 6 + 0.25 * wave(t, 9, i / 5), r = 205 + (i % 3) * 38 + 20 * wave(t, 6, i / 7), x = Math.cos(b) * r * 1.7, y = Math.sin(b) * r * 0.86; return { x, y, a: Math.atan2(-y, -x) + 0.3 * wave(t, 5, i / 3), px: -Math.cos(b), py: -Math.sin(b) }; };
  return { team: i % 4, at, fit, hurt: i % 3 === 0 ? 2 : 0, fires: { from: 0, to: 9, every: 0.125 } }; }) });
/** Over the map's joined edges: right and back, down and back, then across the corner and back. */
const wrapLine = (): Made => {
  const leg = (t: number, i: number) => { const u = Math.min(1, Math.max(0, t / 1.5 - i)); return u * u * (3 - 2 * u); };
  const at = (t0: number): Pose => { const t = t0 % 9, x = 2800 + 400 * (leg(t, 0) - leg(t, 1) + leg(t, 4) - leg(t, 5)), y = 2800 + 400 * (leg(t, 2) - leg(t, 3) + leg(t, 4) - leg(t, 5)); return { x, y, a: 0.6, px: 1, py: 0.6 }; };
  const still = (team: number, x: number, y: number, a: number): Actor => ({ team, at: () => ({ x, y, a, px: 0, py: 0 }) });
  return { me: 0, actors: [{ team: 0, at }, still(1, 2940, 2720, 2), still(2, -2930, 2760, 1), still(3, 2790, -2920, 4), still(1, -2900, -2890, 5)] };
};
const still = (x: number, y: number, a: number, px: number) => (): Pose => ({ x, y, a, px, py: 0 });
const DEAD = look({ team: -1, arms: ["gone", "gone", "gone", "gone"], open: 1, orb: "none", burnt: 1 });
const story = (at: (t: number) => StationLook): Made => ({ me: -1, cam: [0, 0], actors: [], station: at(0), story: at });
/** One dock with its pylons; an enemy off the ring fires at the ship inside, and every shot stops at the ring. */
const ringed = (): Made => {
  const foe = (t: number): Pose => { const x = 372, y = -46 + 30 * wave(t, 4); return { x, y, a: Math.atan2(-y, -x), px: 0, py: wave(t, 4, 0.25) }; };
  return { me: -1, cam: [60, 0], docks: [{ x: 0, y: 0, a: -0.3, team: 0 }], actors: [{ team: 0, at: () => ({ x: 0, y: 0, a: -0.3, px: 0, py: 0 }) }, { team: 0, at: (t) => ({ x: 60 + 8 * wave(t, 5), y: -110, a: -0.6, px: 0, py: 0 }) }, { team: 1, at: foe }],
    extra: (fx, t) => {
      const every = 0.125;
      for (let n = Math.floor(t / every), i = 0; i < 9; i++) {
        const born = (n - i) * every, was = foe(born), age = t - born, d = age * SHOT.speed, ux = Math.cos(was.a), uy = Math.sin(was.a), stop = Math.hypot(was.x, was.y) - DOCK.ring;
        if (d < stop) fx.slug(was.x + ux * d - 60, was.y + uy * d, was.a, NEBULA_TEAMS[1].color);
        else { const h = (d - stop) / SHOT.speed, x = was.x + ux * stop, y = was.y + uy * stop, a = was.a + Math.PI; if (h < 0.4) fx.ripple(x - 60, y, a, NEBULA_TEAMS[0].color, h / 0.4); if (h < HIT_S) fx.impact(x - 60, y, a, NEBULA_TEAMS[1].color, 11, h / HIT_S, n - i); }
      }
    } };
};
const FULL: Loadout = { engine: 3, shield: 3, bot: 3, gun: "needle" };
const DREAD = { cls: "dreadnought" as const }, DREAD_FULL: Loadout = { ...DREAD, engine: 3, shield: 3, bot: 3, gun: "shock" };
/** Eight headings of each team, their engines on or off. */
const headings = (fit: Partial<Loadout>, burn: number, d = 128): Made => ({ me: -1, cam: [0, 0], actors: [0, 1, 2, 3].flatMap((team) => Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4 + 0.12; return { team, fit, at: () => ({ x: (i - 3.5) * d, y: (team - 1.5) * d, a, px: Math.cos(a) * burn, py: Math.sin(a) * burn }) }; })) });
/** One gun fired at a spot in the middle of the view, over and over: siege on the left, shockwave on the right. */
const range = (guns: ("base" | "shock")[]): Made => ({ me: -1, cam: [0, 0], actors: guns.map((gun, i) => ({ team: (i * 2) % 4, fit: { ...DREAD, engine: i, gun }, fires: { from: 0.2, to: 9, every: 2.5, aim: 330 }, at: still((i - (guns.length - 1) / 2) * 520 - 200, 0, 0, 0) })) });
/** Bare, then each part at its three steps, the needle gun, and everything at once. */
const garage = (team: number): Made => {
  const fits: Partial<Loadout>[] = [{}, { gun: "needle" }, {}, FULL, ...[1, 2, 3].map((engine) => ({ engine })), ...[1, 2, 3].map((shield) => ({ shield })), ...[1, 2, 3].map((bot) => ({ bot }))]; fits.splice(2, 1);
  const cell = (i: number): [number, number] => i < 3 ? [i, 0] : [(i - 3) % 3 + (i >= 9 ? 0 : i >= 6 ? 3.2 : 0), i >= 9 ? 0 : 1];
  return { me: -1, cam: [0, 0], actors: fits.map((fit, i) => { const [c, r] = i >= 9 ? [i - 9 + 3.2, 0] : cell(i); return { team, fit, at: () => ({ x: (c - 2.6) * 66, y: (r - 0.5) * 62, a: 0, px: r || i === 2 || !i ? 1 : 0, py: 0 }) }; }) };
};
export const VIEWS: Record<string, View> = {
  fight: { name: "Attack on the station", make: fight },
  scouts: { name: "Scout, 4 teams, 8 headings", make: () => ({ me: -1, cam: [0, 0], actors: [0, 1, 2, 3].flatMap((team) => Array.from({ length: 8 }, (_, i) => {
    const a = i * Math.PI / 4; return { team, at: () => ({ x: (i - 3.5) * 72, y: (team - 1.5) * 92, a, px: Math.cos(a), py: Math.sin(a) }) }; })) }) },
  garage: { name: "Everything a Scout can carry", make: () => garage(0) },
  full: { name: "Bare and full, 4 teams", make: () => ({ me: -1, cam: [0, 0], actors: [0, 1, 2, 3].flatMap((team) => [0, 1, 2, 3].map((i) => { const a = -0.5 + team * 1.7 + (i >> 1) * 2.4; return { team, fit: i % 2 ? FULL : {}, at: () => ({ x: (team - 1.5) * 170 + (i % 2 ? 36 : -36), y: i > 1 ? 60 : -60, a, px: Math.cos(a), py: Math.sin(a) }) }; })) }) },
  damage: { name: "Whole, scorched, torn open", make: () => ({ me: -1, cam: [0, 0], actors: [0, 1, 2, 3].flatMap((team) => [0, 1, 2].map((hurt) => ({ team, hurt, fit: team % 2 ? FULL : {}, at: still((hurt - 1) * 70 + (team % 2 ? 110 : -110), team > 1 ? 36 : -36, 0.35, 1) }))) }) },
  mending: { name: "Repair bots at work", make: () => ({ me: -1, cam: [0, 0], actors: [0, 1, 2].map((i) => ({ team: i, hurt: 1, mend: true, fit: { ...FULL, bot: i + 1 }, at: still((i - 1) * 80, 0, 0.35, 0) })) }) },
  shimmer: { name: "The shield stops a shot", make: () => ({ me: -1, cam: [0, 0], actors: [0, 1, 2, 3].map((team) => ({ team, patch: 0.6, fit: { shield: 3 }, at: still((team - 1.5) * 80, 0, 0.5 + team, 0) })) }) },
  needles: { name: "Needle gun", make: () => ({ me: -1, cam: [0, 0], actors: [{ team: 0, fit: { gun: "needle" as const }, at: still(-150, 0, 0, 0) }, { team: 1, fit: FULL, at: still(120, 0, 2.2, 0) }],
    extra: (fx, t) => {
      const every = 0.125, speed = 900, reach = 245, color = NEBULA_TEAMS[0].color, side = [4, -6.3, 6.3, -4]; // the server's needle: 8 a second, 900 px/s
      for (let n = Math.floor(t / every), i = 0; i < 6; i++) {
        const k = n - i, age = t - k * every, d = age * speed, y = side[((k % 4) + 4) % 4], x = -150 + 25.6; if (k < 0) continue;
        if (age < 0.04) fx.muzzle(x, y, 0, color, 9, age / 0.04);
        if (d < reach - 25) fx.needle(x + d, y, 0, color); else { const h = age - (reach - 25) / speed; if (h < 0.4) fx.stuck(110 + (y > 0 ? 3 : -2), y, Math.PI, color, h / 0.4, k % 12, k); }
      }
    } }) },
  guns: { name: "Base gun above, needle gun below, 4 teams", make: () => ({ me: -1, cam: [0, 0], actors: [0, 1, 2, 3].flatMap((team) => [0, 1].map((n) => ({ team, fit: n ? { gun: "needle" as const } : {}, at: still(-250, team * 88 - 154 + n * 40, 0, 0) }))),
    extra: (fx, t) => { for (let i = 0; i < 4; i++) for (let k = 0; k < 6; k++) { const go = (t * 0.2 + k * 0.125) % 0.75, y = i * 88 - 154; fx.slug(-222 + go * 620, y + (k & 1 ? 5 : -5), 0, NEBULA_TEAMS[i].color); fx.needle(-222 + go * 900 * 0.7, y + 40 + [4, -6.3, 6.3, -4][k & 3], 0, NEBULA_TEAMS[i].color); } } }) },
  turning: { name: "Scout turning", make: () => ({ me: -1, cam: [0, 0], actors: [0, 1, 2, 3].map((team) => ({ team, at: (t: number) => ({ x: (team - 1.5) * 90, y: 0, a: t * 0.9, px: Math.cos(t * 0.5), py: Math.sin(t * 0.5) }) })) }) },
  dread: { name: "Dreadnought, 4 teams, 8 headings", make: () => headings(DREAD, 0) },
  dreadfull: { name: "Dreadnought with everything", make: () => headings(DREAD_FULL, 0) },
  dreadbig: { name: "Dreadnought, bare and full", make: () => ({ me: -1, cam: [0, 0], actors: [0, 1, 2, 3].flatMap((team) => [DREAD, DREAD_FULL].map((fit, i) => ({ team, fit, at: still((team - 1.5) * 116, i * 92 - 46, -0.5, 0) }))) }) },
  dreadsteps: { name: "Everything a Dreadnought can carry", make: () => ({ me: -1, cam: [0, 0], actors: ([{}, { gun: "shock" }, DREAD_FULL, { engine: 1 }, { engine: 2 }, { engine: 3 }, { shield: 1 }, { shield: 2 }, { shield: 3 }, { bot: 1 }, { bot: 2 }, { bot: 3 }] as Partial<Loadout>[]).map((f, i) => ({ team: 0, fit: { ...DREAD, ...f }, at: still((i % 6 - 2.5) * 116, i > 5 ? 52 : -52, 0, i % 6 > 2 && i < 6 ? 1 : 0) })) }) },
  dreaddamage: { name: "Dreadnought damaged", make: () => ({ me: -1, cam: [0, 0], actors: [0, 1, 2, 3].flatMap((team) => [0, 1, 2].map((hurt) => ({ team, hurt, fit: team % 2 ? DREAD_FULL : DREAD, at: still((hurt - 1) * 108 + (team % 2 ? 175 : -175), team > 1 ? 55 : -55, 0.35, 1) }))) }) },
  dreadmend: { name: "Dreadnought under repair", make: () => ({ me: -1, cam: [0, 0], actors: [0, 1, 2].map((i) => ({ team: i, hurt: 1, mend: true, fit: { ...DREAD, bot: i + 1 }, at: still((i - 1) * 130, 0, 0.35, 0) })) }) },
  dreadguns: { name: "Siege gun and Shockwave shell", make: () => range(["base", "shock"]) },
  siege: { name: "Siege gun", make: () => range(["base"]) }, shock: { name: "Shockwave shell", make: () => range(["shock"]) },
  heavyshots: { name: "Heavy shells beside the Scout's shot", make: () => ({ me: -1, cam: [0, 0], actors: [], extra: (fx, t) => { for (let i = 0; i < 4; i++) { const y = (i - 1.5) * 66, c = NEBULA_TEAMS[i].color; fx.slug(-190, y, 0, c); fx.shell(-120, y, 0, c); fx.big.shell("siege", -30, y, 0, c, t); fx.big.shell("shock", 80, y, 0, c, t); fx.big.shell("siege", 180, y, -0.7, c, t); fx.big.shell("shock", 260, y, 2.4, c, t); } } }) },
  dreadcrowd: { name: "A shockwave among ships", make: () => ({ me: -1, cam: [60, 0], station: look({ team: 3 }), actors: [{ team: 0, fit: { ...DREAD_FULL }, fires: { from: 0.2, to: 9, every: 2.5, aim: 330 }, at: still(-330, 40, 0, 0) }, { team: 1, fit: DREAD_FULL, at: still(60, -30, 2.4, 1) }, { team: 2, fit: { engine: 2 }, at: still(-50, 90, 4, 1) }, { team: 3, at: still(40, 95, 1, 0) }] }) },
  blastspace: { name: "Ships in blasts, space", make: () => blastSheet(false, "all") }, blastsiege: { name: "Ships in siege fire, deck", make: () => blastSheet(true, "siege") }, blastshock: { name: "Ships in a shockwave, deck", make: () => blastSheet(true, "shock") }, blastthree: { name: "Ships in three blasts, deck", make: () => blastSheet(true, "three") },
  dreadwreck: { name: "Dreadnoughts breaking up", make: () => ({ me: -1, cam: [0, 0], actors: [], wrecks: [0, 1, 2, 3].map((team) => ({ cls: "dreadnought" as const, team, x: (team - 1.5) * 190, y: team % 2 ? 30 : -30, vx: 60 * Math.cos(team * 1.7), vy: 60 * Math.sin(team * 1.7), a: team * 1.7, at: 0.3 + team * 0.12, seed: team * 7 + 2 })) }) },
  dreaddock: { name: "Dreadnoughts in their docks", make: () => ({ me: -1, cam: [0, 0], docks: [0, 1, 2, 3].map((team) => ({ team, x: (team - 1.5) * 235, y: 0, a: team * Math.PI / 2 + 0.35 })), actors: [0, 1, 2, 3].map((team) => ({ team, fit: team % 2 ? DREAD_FULL : DREAD, at: still((team - 1.5) * 235, 0, team * Math.PI / 2 + 0.35, 0) })) }) },
  dreadlaunch: { name: "A Dreadnought launches", make: () => { const at = (t0: number): Pose => { const t = Math.max(0, (t0 % 4) - 0.6), d = Math.min(205 * t, 70 * t * t + 20 * t); return { x: d, y: -d * 0.06, a: -0.06, px: t > 0 ? 1 : 0, py: 0 }; };
    return { me: -1, cam: [120, 0], docks: [{ x: 0, y: 0, a: 0, team: 0 }], actors: [{ team: 0, fit: { ...DREAD, engine: 2 }, at, shield: true, leaves: { from: 0.6, every: 4 } }] }; } },
  twelvedread: { name: "Twelve Dreadnoughts at the station", make: () => { const m = twelve(DREAD_FULL); m.actors.forEach((o, i) => { if (o.fires) { o.fires.every = 2.5; o.fires.from = -2.5 + (i * 0.21) % 2.5; o.fires.aim = 260 + 30 * (i % 3); } if (i % 2) o.fit = { ...DREAD_FULL, gun: "base" }; }); return m; } },
  ...hullViews("inter", "Interceptor", "interceptor", "focus", 84), ...hullViews("gun", "Gunship", "gunship", "charged", 100),
  laser: { name: "Laser beam", make: () => beams("base") }, focus: { name: "Focusing beam", make: () => beams("focus") }, charging: { name: "Plasma charging", make: charging },
  plasma: { name: "Plasma cannon and charged plasma", make: () => ({ me: -1, cam: [0, 0], actors: ([["base", 0.8, -150], ["charged", 2, 90]] as const).map(([gun, every, y], i): Actor => ({ team: i * 2, fit: { cls: "gunship", gun }, at: still(-230, y, 0, 0), fires: { from: gun === "base" ? 0.2 : CHARGE_S, to: 9, every, aim: 390 }, charge: gun === "base" ? undefined : (t) => t % every < CHARGE_S ? (t % every) / CHARGE_S : 0 })) }) },
  splashspace: { name: "Ships in plasma, space", make: () => splashSheet(false) }, splashdeck: { name: "Ships in plasma, deck", make: () => splashSheet(true) }, splashplain: { name: "Ships in plain plasma, deck", make: () => splashSheet(true, true) },
  plasmashots: { name: "Plasma beside the Scout's shot", make: () => ({ me: -1, cam: [0, 0], actors: [], extra: (fx, t) => { for (let i = 0; i < 4; i++) { const y = (i - 1.5) * 66, c = NEBULA_TEAMS[i].color; fx.slug(-190, y, 0, c); fx.big.plasma(-110, y, 0, 8, c, t); fx.big.plasma(-20, y, 0, 12, c, t, 1, true); fx.big.plasma(80, y, 0, 16, c, t, 1, true); fx.big.plasma(170, y, -0.7, 8, c, t + 1); fx.big.plasma(260, y, 2.4, 16, c, t + 1, 1, true); } } }) },
  ...hullViews("fighter", "Fighter", "fighter", "rail", 96), ...hullViews("frigate", "Missile frigate", "frigate", "remote", 112),
  cannon: { name: "Cannon", make: () => rangeOf("fighter", "base") }, rail: { name: "Railgun", make: () => rangeOf("fighter", "rail") }, missiles: { name: "Ballistic missiles", make: () => rangeOf("frigate", "base") }, remote: { name: "Remote warheads", make: () => rangeOf("frigate", "remote") },
  railcharge: { name: "Railgun beside the charged plasma", make: () => railCharge(false) }, railchargedeck: { name: "Railgun beside the charged plasma, deck", make: () => railCharge(true) },
  railheat: { name: "Railgun charging", make: () => ({ me: -1, cam: [0, 0], actors: [0, 1, 2, 3].map((team): Actor => ({ team, fit: { cls: "fighter", gun: "rail", engine: team }, at: still((team - 1.5) * 120, 0, -0.35, 0), charge: (t) => Math.min(1, t % 1.5) })) }) },
  lateshots: { name: "Shells, rail and missiles beside the Scout's shot", make: () => ({ me: -1, cam: [0, 0], actors: [], extra: (fx, t) => { for (let i = 0; i < 4; i++) { const y = (i - 1.5) * 66, c = NEBULA_TEAMS[i].color, mis = (big: boolean, x: number, a: number) => { fx.big.trail(x - Math.cos(a) * 85, y - Math.sin(a) * 85, a, 73, 0.2, c, big, i); fx.big.missile(big, x, y, a, c, t, 0.4, i); }; fx.slug(-400, y, 0, c); fx.big.slug(-330, y, 0, c, t); fx.big.slug(-270, y, -0.7, c, t + 1); fx.big.rail(-220, y, 0, 130, 0.04, c, true, i); mis(false, 20, 0); mis(true, 135, 0); mis(false, 240, -0.7); mis(true, 330, 2.4); } } }) },
  lateblasts: { name: "Ships in missile blasts, space", make: () => lateSheet(false) }, lateblastsdeck: { name: "Ships in missile blasts, deck", make: () => lateSheet(true) }, onemissile: { name: "A missile's blast", make: () => blastSheet(true, "missile") }, burst: { name: "A warhead's blast alone", make: () => ({ me: -1, cam: [0, 0], quiet: true, actors: [], extra: (fx, t) => fx.big.burst("remote", 0, 0, HEAVY.remote.blast, t, 8) }) }, oneremote: { name: "A warhead's blast", make: () => blastSheet(true, "remote") },
  sixhulls: { name: "All six hulls, bare and full", make: () => ({ me: -1, cam: [0, 0], actors: SIX.flatMap(([cls, gun], i) => [0, 1].map((n): Actor => ({ team: (i + n) % 4, fit: n ? { cls, engine: 3, shield: 3, bot: 3, gun } : { cls }, at: still((i - 2.5) * 150, (n - 0.5) * 130, -0.5, 0) }))) }) },
  own: { name: "Ships on their own deck", make: ownDeck },
  shots: { name: "Shots", make: shotSheet },
  hits: { name: "Hits on the station", make: hits },
  twelvemix: { name: "Twelve big ships of all five kinds at the station", make: () => { const m = twelve(DREAD_FULL); m.actors.forEach((o, i) => {
    const up = i % 2 === 0, gun = i % 5, all = { engine: 3, shield: 3, bot: 3 }; if (gun === 0) { if (o.fires) Object.assign(o.fires, { every: 2.5, from: -2.5 + i * 0.21, aim: 290 }); return; }
    if (gun === 1) { o.fit = { cls: "gunship", ...all, gun: up ? "charged" : "base" }; if (o.fires) { const every = up ? 2 : 0.8, from = i * 0.13 - every; Object.assign(o.fires, { every, from, aim: 330 }); if (up) o.charge = (t) => Math.max(0, 1 - (every - (((t - from) % every) + every) % every) / CHARGE_S); } return; }
    if (gun === 3) { o.fit = { cls: "fighter", ...all, gun: up ? "rail" : "base" }; if (o.fires) { const every = up ? 1.5 : 0.62, from = i * 0.13 - every; Object.assign(o.fires, { every, from, aim: up ? 170 : 330 }); if (up) o.charge = (t) => Math.max(0, 1 - (every - (((t - from) % every) + every) % every)); } return; }
    if (gun === 4) { o.fit = { cls: "frigate", ...all, gun: up ? "remote" : "base" }; if (o.fires) Object.assign(o.fires, { every: 1 / 0.6, from: i * 0.13 - 1.6, aim: 330 }); return; }
    o.fit = { cls: "interceptor", ...all, gun: up ? "focus" : "base" }; o.fires = undefined; o.beam = (t) => ({ len: up ? 200 : 180, stopped: true, heat: up ? heatUp(t + i) : 0 });
  }); return m; } },
  twelve: { name: "Twelve ships", make: () => twelve() },
  twelvefull: { name: "Twelve full ships", make: () => twelve(FULL) },
  wrap: { name: "Across the map's edge", make: wrapLine },
  capture: { name: "Capture, then its arms", make: () => story((t) => t < 0.5 ? DEAD : look({ orb: "worn", open: t < 1.6 ? 1 : 0, arms: [0, 1, 2, 3].map((i) => t > 1.6 + i * 0.9 ? "worn" as const : "gone" as const) })) },
  breakoff: { name: "An arm breaks off", make: () => story((t) => look({ arms: [t < 0.4 ? "hurt" : "gone", "whole", t < 1.2 ? "hurt" : "gone", "whole"] })) },
  lastarm: { name: "The last arm, then the orb", make: () => story((t) => t < 0.4 ? look({ arms: ["gone", "gone", "gone", "hurt"] }) : look({ arms: GONE, open: 1, orb: t < 1.2 ? "whole" : "hurt" })) },
  orbdown: { name: "The orb destroyed", make: () => story((t) => t < 0.4 ? look({ arms: GONE, open: 1, orb: "hurt" }) : DEAD) },
  wreck: { name: "Scouts breaking up", make: () => ({ me: -1, cam: [0, 0], actors: [], wrecks: [0, 1, 2, 3].map((team) => ({ team, x: (team - 1.5) * 150, y: team % 2 ? 40 : -40, vx: 90 * Math.cos(team * 1.7), vy: 90 * Math.sin(team * 1.7), a: team * 1.7, at: 0.3 + team * 0.12, seed: team * 7 + 2 })) }) },
  struck: { name: "A ship is hit", make: () => ({ me: -1, cam: [0, 0], actors: [0, 1, 2, 3].map((team) => ({ team, struck: 0.4, at: still((team - 1.5) * 110, 0, 0.5 + team * 1.3, 0) })),
    extra: (fx, t) => { for (let i = 0; i < 4; i++) { const k = (t % 0.4) / HIT_S, a = 2.4 + i; if (k < 1) fx.impact((i - 1.5) * 110 + Math.cos(a) * 13, Math.sin(a) * 13, a, NEBULA_TEAMS[(i + 1) % 4].color, 19, k, i * 5 + Math.floor(t / 0.4)); } } }) },
  launch: { name: "Launch from the dock", make: () => { const at = (t0: number): Pose => { const t = Math.max(0, (t0 % 4) - 0.4), d = 340 * t; return { x: d, y: -d * 0.06, a: -0.06, px: t > 0 ? 1 : 0, py: 0 }; };
    return { me: -1, cam: [120, 0], docks: [{ x: 0, y: 0, a: 0, team: 0 }], actors: [{ team: 0, at, shield: true, leaves: { from: 0.4, every: 4 } }] }; } },
  stationsteps: { name: "Station losing health", make: () => story((t) => t < 1.2 ? look({}) : t < 2.4 ? look({ arms: ["worn", "worn", "worn", "worn"] }) : t < 3.4 ? look({ arms: HURT }) : look({ arms: GONE, open: 1, orb: t < 4 ? "whole" : t < 4.5 ? "worn" : "hurt" })) },
  worn: { name: "Station, two thirds left", make: () => ({ me: -1, cam: [0, 0], actors: [], station: look({ arms: ["worn", "worn", "worn", "worn"] }) }) },
  crackedfew: { name: "Station, orb's first cracks", make: () => ({ me: -1, cam: [0, 0], actors: [], station: look({ arms: GONE, open: 1, orb: "worn" }) }) },
  // the two pictures tools/nebula/pictures.py cuts: the banner of the loading and results screens, and the launcher's
  banner: { name: "Banner", make: () => ({ me: -1, cam: [-30, 4], station: look({ team: 1, orb: "hurt", open: 1, arms: ["hurt", "gone", "gone", "whole"] }), actors: [
    { team: 0, at: still(-290, -62, 0.42, 1), fires: { from: 0, to: 9, every: 0.125 } }, { team: 0, at: still(-345, 28, 0.05, 1), fires: { from: 0, to: 9, every: 0.125 } }, { team: 0, at: still(-262, 92, -0.42, 1), fires: { from: 0, to: 9, every: 0.125 } },
    { team: 1, at: still(-108, 48, 2.7, 0), fires: { from: 0, to: 9, every: 0.125 } }, { team: 1, at: still(-98, -78, 3.5, 0), fires: { from: 0, to: 9, every: 0.125 } }, { team: 1, at: still(262, 28, 3.3, 1) }, { team: 1, at: still(330, -52, 3.0, 1) }],
    wrecks: [{ team: 1, x: -205, y: -8, vx: 0, vy: 0, a: 2.9, at: 0.72, seed: 5 }] }) },
  picture: { name: "Launcher picture", make: () => { const a = -0.80, x = -193, y = 191, c = Math.cos(a), n = Math.sin(a), at = (f: number, side: number): [number, number] => [x + 179 + c * f - n * side, y - 179 + n * f + c * side];
    return { me: -1, quiet: true, sky: [700, 0], cam: [-179, 179], station: look({ team: 1 }), actors: [{ team: 0, at: still(x, y, a, 1) }],
      extra: (fx) => { fx.slug(...at(31, 4.7), a, NEBULA_TEAMS[0].color); fx.muzzle(...at(16, -4.7), a, NEBULA_TEAMS[0].color, 13, 0.25); } }; } },
  docks: { name: "Home docks", make: () => ({ me: -1, cam: [0, 0], docks: [0, 1, 2, 3].map((team) => ({ team, x: (team - 1.5) * 235, y: 0, a: team * Math.PI / 2 + 0.35 })),
    actors: [0, 1, 2, 3].map((team) => ({ team, at: () => ({ x: (team - 1.5) * 235, y: 0, a: team * Math.PI / 2 + 0.35, px: 0, py: 0 }) })) }) },
  dock: { name: "Home dock and its ring", make: ringed },
  neutral: { name: "Station, match start", make: () => ({ me: -1, cam: [0, 0], actors: [], station: look({ team: -1, arms: ["none", "none", "none", "none"], orb: "none", open: 1 }) }) },
  open: { name: "Station, orb bare", make: () => ({ me: -1, cam: [0, 0], actors: [], station: look({ arms: ["gone", "gone", "gone", "gone"], open: 1 }) }) },
  cracked: { name: "Station, orb cracked", make: () => ({ me: -1, cam: [0, 0], actors: [], station: look({ arms: ["gone", "gone", "gone", "gone"], open: 1, orb: "hurt" }) }) },
  dead: { name: "Station, burnt out", make: () => ({ me: -1, cam: [0, 0], actors: [], station: look({ team: -1, arms: ["gone", "gone", "gone", "gone"], open: 1, orb: "none", burnt: 1 }) }) },
  held: { name: "Station, whole", make: () => ({ me: -1, cam: [0, 0], actors: [], station: look({}) }) },
};

/** The HUD's pictures are renders of the game's own models: &sprite=<key>&team=<n>, read back by scripts/nebula-shots.mjs
 *  (a size with "!" saves the canvas itself, with its clear ground). `up` = the camera's height in degrees. */
const GONE: ArmState[] = ["gone", "gone", "gone", "gone"], HURT: ArmState[] = ["hurt", "hurt", "hurt", "hurt"], NONE: ArmState[] = ["none", "none", "none", "none"];
const SPRITES: Record<string, { station?: Partial<StationLook>; ship?: { a: number; fit?: Partial<Loadout> }; up: number; at: [number, number]; wide: number }> = {
  whole: { station: {}, up: 35, at: [0, 0], wide: 416 },
  hurt: { station: { arms: HURT, open: 1 }, up: 35, at: [0, 0], wide: 416 },
  gone: { station: { arms: GONE, open: 1, orb: "hurt" }, up: 35, at: [0, 0], wide: 416 },
  neutral: { station: { team: -1, arms: NONE, orb: "none", open: 1 }, up: 35, at: [0, 0], wide: 416 },
  dead: { station: { team: -1, arms: GONE, orb: "none", open: 1, burnt: 1 }, up: 35, at: [0, 0], wide: 416 },
  gun: { ship: { a: -0.62 }, up: 48, at: [9, -7], wide: 27 },
  needle: { ship: { a: -0.62, fit: { gun: "needle" } }, up: 48, at: [9.6, -7], wide: 29 },
};
async function spritePage(app: HTMLElement, key: string, team: number) {
  const s = SPRITES[key], canvas = document.createElement("canvas"); app.append(canvas); canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%";
  const w = innerWidth, h = innerHeight, renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.outputColorSpace = SRGBColorSpace; renderer.toneMapping = NoToneMapping; renderer.setClearColor(0, 0); renderer.setPixelRatio(1); renderer.setSize(w, h, false);
  const scene = new Scene(), m = await loadModels(), e = s.up * Math.PI / 180, half = s.wide / 2; lightScene(scene, renderer);
  const cam = new OrthographicCamera(-half, half, half * h / w, -half * h / w, 1, 900), y = s.ship ? 48 : 0;
  cam.position.set(s.at[0], y + 400 * Math.sin(e), s.at[1] + 400 * Math.cos(e)); cam.lookAt(s.at[0], y, s.at[1]);
  if (s.station) { const st = new StationModel(m); st.look(look({ team, ...s.station }), 1.3); st.place(0, 0); scene.add(st.group); }
  if (s.ship) { const sh = new ShipModel(m, team); sh.place(0, 0, s.ship.a); sh.fit({ ...BARE, ...s.ship.fit }); sh.look({}); scene.add(sh.group); }
  let n = 0; const go = () => { renderer.render(scene, cam); if (++n > 3) (window as unknown as { __nebula: unknown }).__nebula = { ready: true, png: canvas.toDataURL("image/png") }; else requestAnimationFrame(go); }; go();
}

export async function nebulaArtPage(app: HTMLElement) {
  document.title = "Nexin Nebula art";
  const q = new URLSearchParams(location.search), name = q.get("view") && VIEWS[q.get("view")!] ? q.get("view")! : "fight";
  const live = LIVE[q.get("preview") ?? ""]?.(), first = q.get("state") ?? live?.buttons[0].id;
  const bare = q.has("bare") || !!live, steps = q.has("step"), hold = q.has("t") ? Number(q.get("t")) : null, zoom = Math.max(1, Number(q.get("zoom")) || live?.zoom || 1), team = q.has("team") ? Number(q.get("team")) : null;
  if (q.has("hud")) return (await import("./nebulaHudPage")).nebulaHudPage(app, q.get("hud")!);
  if (SPRITES[q.get("sprite") ?? ""]) return spritePage(app, q.get("sprite")!, team ?? 1);
  const stage = document.createElement("div"), canvas = document.createElement("canvas"); stage.className = "stage"; stage.append(canvas);
  if (!bare) {
    const bar = document.createElement("div"); bar.className = "top";
    const brand = document.createElement("div"); brand.className = "brand"; brand.textContent = "Nexin Nebula"; bar.append(brand);
    for (const [k, v] of Object.entries(VIEWS)) { const a = document.createElement("a"); a.href = `?art&view=${k}`; a.textContent = v.name; bar.append(a); }
    app.append(bar);
  }
  app.append(stage); watchCanvasSize(canvas);
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.outputColorSpace = SRGBColorSpace; renderer.toneMapping = NoToneMapping; renderer.info.autoReset = false; renderer.setClearColor(0x05040d);
  const scene = new Scene(), cam = topCamera();
  const [models, space, fx] = await Promise.all([loadModels(), NebulaSpace.load(), NebulaFx.load()]);
  lightScene(scene, renderer);
  const v = live ? live.view : VIEWS[name].make();
  if (q.has("over")) v.station ??= look({ team: 3 }); // the same view over the station's deck
  if (v.station && team !== null) v.station.team = team;
  if (team !== null) for (const o of v.actors) if (o.own) o.team = team;
  const ships = v.actors.map((o) => new ShipModel(models, o.team)), station = v.station || v.story ? new StationModel(models) : null;
  const docks = (v.docks ?? []).map((d) => new DockModel(models, d.team));
  scene.add(...docks.map((d) => d.group), space.group, ...fx.meshes, ...ships.map((s) => s.group)); if (station) scene.add(station.group);
  const clamps = docks.length ? new ClampModel(models, docks.length) : null; if (clamps) scene.add(clamps.mesh);
  const show = new StationShow(), wrecks = (v.wrecks ?? []).map(() => new ShipWreck(models)); for (const w of wrecks) scene.add(w.group);
  const p = { x: 0, y: 0, a: 0 }, state = { ready: false, calls: 0, triangles: 0, frames: 0 };
  (window as unknown as { __nebula: typeof state }).__nebula = state;

  let t0 = 0;
  if (live) {
    const bar = previewButtons(app, live.buttons, (id) => { live.press(id, performance.now() / 1000); if (id !== "team") bar.on(id); }, "nebula-states");
    previewCaption(app).set(live.caption); live.press(first!, performance.now() / 1000); bar.on(first!);
  }
  const draw = (now: number) => {
    const t = hold ?? (steps ? now / 1000 - t0 : live ? now / 1000 : v.story || v.wrecks || name === "launch" ? (state.frames ? (now / 1000 - t0) % 5 : (t0 = now / 1000, 0)) : now / 1000), [w, h] = canvasSize(canvas), dpr = Math.min(2, devicePixelRatio || 1);
    renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
    const vs = viewSize(w, h), hw = vs.w / 2 / zoom, hh = vs.h / 2 / zoom;
    cam.left = -hw; cam.right = hw; cam.top = hh; cam.bottom = -hh; cam.updateProjectionMatrix();
    const poses = v.actors.map((o) => o.at(t)), c = v.cam ?? [poses[v.me].x, poses[v.me].y], cx = near(c[0]), cy = near(c[1]); // the camera stays on the map, so it jumps from one edge to the other
    const sky = q.has("sky") ? q.get("sky")!.split(",").map(Number) : v.sky ?? [0, 0]; space.update(cx + sky[0], cy + sky[1], hw, hh, dpr); fx.begin();
    v.docks?.forEach((d, i) => docks[i].place(near(d.x - cx), near(d.y - cy), d.a));
    v.docks?.forEach((d, i) => { const k = v.actors.findIndex((o, n) => o.team === d.team && Math.hypot(poses[n].x - d.x, poses[n].y - d.y) < 3); clamps!.place(i, near(d.x - cx), near(d.y - cy), k < 0 ? null : poses[k].a, t, v.actors[k]?.fit?.cls); }); clamps?.done(t);
    v.wrecks?.forEach((w, i) => { const age = t - w.at; if (age < 0) wrecks[i].hide(); else wrecks[i].draw(fx, w.x + w.vx * age - cx, w.y + w.vy * age - cy, w.a, w.team, age, w.seed, t, w.cls); });
    if (v.story) { station!.place(-cx, -cy); show.draw(station!, v.story(t), -cx, -cy, t, fx); }
    else if (station && v.station) {
      const s = v.station; station.place(-cx, -cy);
      const foes = v.actors.map((o, i) => ({ o, i })).filter(({ o }) => o.team !== s.team);
      const aim = ARM_ANGLES.map((a, i) => {
        const gx = Math.cos(a) * STATION.gunAt, gy = Math.sin(a) * STATION.gunAt; let best = 1e9, out = a + 0.5 * wave(t, 9, i / 4);
        for (const { i: k } of foes) { const d = Math.hypot(poses[k].x - gx, poses[k].y - gy); if (d < best && d < ARM_SHOT.range + 60) { best = d; out = Math.atan2(poses[k].y - gy, poses[k].x - gx); } }
        return { a: out, live: best < 1e9, gx, gy, far: best };
      });
      station.look({ ...s, aim: aim.map((x) => x.a) }, t);
      s.arms.forEach((st: ArmState, i) => {
        const g = aim[i];
        if (st === "hurt") { const u = STATION.deckR + 22, ca = Math.cos(ARM_ANGLES[i]), sa = Math.sin(ARM_ANGLES[i]); fx.burn(ca * u - sa * 11 - cx, sa * u + ca * 11 - cy, 19, t, 2); }
        if (!g.live || v.quiet || !armUp(st)) return;
        for (let k = 0; k < 3; k++) { // its shots in flight (aimed where the target is now: a review loop, not the game)
          const age = (t + i * 0.17) % ARM_SHOT.every + k * ARM_SHOT.every, d = 24 + age * ARM_SHOT.speed; if (d > ARM_SHOT.range) continue;
          if (d > g.far - 9) { const h = (d - g.far + 9) / ARM_SHOT.speed / HIT_S; if (h < 1) fx.impact(g.gx + Math.cos(g.a) * (g.far - 9) - cx, g.gy + Math.sin(g.a) * (g.far - 9) - cy, g.a + Math.PI, teamColor(s.team), 21, h, i * 7 + k); continue; }
          const side = k % 2 ? 5 : -5, x = g.gx + Math.cos(g.a) * d - Math.sin(g.a) * side - cx, y = g.gy + Math.sin(g.a) * d + Math.cos(g.a) * side - cy;
          fx.shell(x, y, g.a, teamColor(s.team)); if (age < 0.06) fx.muzzle(g.gx + Math.cos(g.a) * 23 - Math.sin(g.a) * side - cx, g.gy + Math.sin(g.a) * 23 + Math.cos(g.a) * side - cy, g.a, teamColor(s.team), 24, age / 0.06);
        }
      });
    }
    v.actors.forEach((o, i) => {
      const q0 = poses[i], s = ships[i], x = near(q0.x - cx), y = near(q0.y - cy);
      s.fit({ ...BARE, ...o.fit }); if (o.fires && s.big) { const every = o.fires.every, n = Math.floor((t - o.fires.from) / every); s.fire(n < 0 ? -1e9 : n * every + o.fires.from, Math.max(0, n)); }
      s.look({ hurt: o.hurt, struck: o.patch ? { a: 2.2 + 1.9 * Math.floor(t / o.patch), k: (t % o.patch) / 0.25 } : null, shield: o.shield ? 1 : 0, flash: o.struck && t % o.struck < 0.05 ? 0.35 : 0, t, charge: o.charge?.(t) ?? o.beam?.(t)?.heat ?? 0 }); s.place(x, y, q0.a, i === v.me ? 12 : i);
      if ((v.station && StationModel.covers(q0.x, q0.y, v.station.arms)) || v.docks?.some((d) => DockModel.covers(q0.x - d.x, q0.y - d.y, d.a))) s.shadow(fx, x, y, q0.a);
      s.thrust(fx, q0.px, q0.py, t); if (o.leaves && t >= o.leaves.from) s.flare(fx, ((t - o.leaves.from) % o.leaves.every) / FLARE_S, t); s.mend(fx, !!o.mend, t);
      if (o.hurt === 2) s.burn(fx, t, i);
      const ray = o.beam?.(t); if (ray) { const m = s.muzzle(0, p); fx.big.beam(s.up, m.x, m.y, m.x + Math.cos(m.a) * ray.len, m.y + Math.sin(m.a) * ray.len, NEBULA_TEAMS[o.team].color, ray.heat, t + i, ray.stopped, i + 1); }
      const load = o.charge?.(t) ?? 0; if (load && s.big === "gunship") { const m = s.muzzle(0, p); fx.big.charging(m.x, m.y, m.a, NEBULA_TEAMS[o.team].color, load, t + i); }
      if (load && s.big === "fighter" && s.up) { const m = s.muzzle(0, p); fx.big.heating(m.x, m.y, m.a, NEBULA_TEAMS[o.team].color, load, t + i); }
      if (o.fires && s.big) { // a heavy shot a time, each ending where it was aimed
        const cls = s.big, w = GUNS_OF[cls as keyof typeof GUNS_OF][+s.up], nose = cls === "gunship" ? 31 : cls === "dreadnought" ? 41 : cls === "fighter" ? 25 : 0, flash = cls === "gunship" ? SPIT_S : cls === "fighter" ? BARK_S : cls === "frigate" ? LAUNCH_S : BIG_MUZZLE_S, g = RULES.weapons[w] as { speed: number; r: number; blast?: number; accel?: number; top?: number; range: number }, every = o.fires.every, aim = o.fires.aim ?? AIM, n = Math.floor((t - o.fires.from) / every), color = NEBULA_TEAMS[o.team].color;
        for (let k = n; k >= 0 && k > n - 4; k--) {
          const born = k * every + o.fires.from, age = t - born, was = o.at(born), d = nose + flown(g.speed, g.accel ?? 0, g.top ?? 0, age), ends = flight(g.speed, g.accel ?? 0, g.top ?? 0, aim - nose), wx = near(was.x - cx), wy = near(was.y - cy), c = Math.cos(was.a), z = Math.sin(was.a), at = (f: number, side = 0): [number, number] => [wx + c * f - z * side, wy + z * f + c * side];
          let tube: [number, number] = [0, 0]; if (cls === "frigate") { s.place(wx, wy, was.a, i); s.fire(born, k); const m = s.launched(p)!; tube = [(m.x - wx) * c + (m.y - wy) * z, (m.y - wy) * c - (m.x - wx) * z]; s.place(x, y, q0.a, i === v.me ? 12 : i); s.fire(n * every + o.fires.from, n); }
          if (age < flash) { const m = s.muzzle(0, p), u = age / flash; if (cls === "gunship") fx.big.spit(m.x, m.y, m.a, color, u, i + k, s.up ? 1.35 : 1); else if (cls === "fighter") { if (s.up) fx.big.snap(m.x, m.y, m.a, color, u, i + k); else fx.big.bark(m.x, m.y, m.a, color, u, i + k); } else if (cls === "frigate") fx.big.launch(...at(tube[0] - (s.up ? 13 : 10), tube[1]), was.a, color, u, i + k); else fx.big.muzzle(m.x, m.y, m.a, color, u, i + k); }
          if (w === "rail") { fx.big.rail(...at(nose), was.a, Math.min(d, aim) - nose, age, color, !o.fires.meets, i + k); for (const m of o.fires.meets ?? []) { const h = age - (m - nose) / g.speed; fx.big.pierced(...at(m), was.a, m < aim - 5 ? o.fires.deep ?? 36 : 0, color, h / HIT_S, i + k); } continue; }
          if (w === "missile" || w === "remote") { // from its own tube, straight to where it is aimed
            const far = Math.min(d, aim), big = w === "remote", side = tube[1] * Math.max(0, 1 - far / g.range), from = at(tube[0], tube[1]), to = at(tube[0] + far, side), a = Math.atan2(to[1] - from[1], to[0] - from[0]), a1 = far > 3 ? a : was.a;
            fx.big.trail(...from, a1, Math.hypot(to[0] - from[0], to[1] - from[1]) - (d < aim ? big ? 13 : 10 : g.blast! * blastFront(age - ends)), age, color, big, i + k); if (d < aim) fx.big.missile(big, ...to, a1, color, t, Math.min(1, age * 700 / 600), i + k);
          } else if (d < aim) { const u = at(d); if (w === "plasma" || w === "charged") fx.big.plasma(...u, was.a, g.r, color, t, age, s.up); else if (w === "cannon") fx.big.slug(...u, was.a, color, t, age); else fx.big.shell(w, ...u, was.a, color, t, age); }
          const b = age - ends; if (b < 0) continue;
          if (w === "cannon") { if (o.fires.meets && b < HIT_S) fx.big.chips(...at(aim), was.a + Math.PI, color, b / HIT_S, i + k); }
          else if (b < BLAST_S) { const [bx, by] = at(aim + (cls === "frigate" ? tube[0] : 0), cls === "frigate" ? tube[1] * (1 - aim / g.range) : 0); fx.big.burst(w, bx, by, g.blast!, b, i * 7 + k, color);
            if (w === "shock") v.actors.forEach((_, j) => { const e = poses[j], ex = near(e.x - cx), ey = near(e.y - cy), far = Math.hypot(ex - bx, ey - by); if (far < g.blast! + ships[j].r) fx.big.blown(ex, ey, Math.atan2(ey - by, ex - bx), ships[j].r, (b - 0.10 - 0.12 * Math.min(1, far / g.blast!)) / 0.45, j + k); }); }
        }
        return;
      }
      if (!o.fires) return;
      const every = o.fires.every, color = NEBULA_TEAMS[o.team].color, first = Math.floor(t / every);
      for (let k = 0; k < 9; k++) {
        const born = (first - k) * every, age = t - born, d = age * SHOT.speed, was = o.at(born); s.place(was.x - cx, was.y - cy, was.a, i === v.me ? 12 : i);
        const m = s.muzzle(first - k & 1, p), ex = m.x + Math.cos(was.a) * d, ey = m.y + Math.sin(was.a) * d;
        if (age < 0.05) fx.muzzle(m.x, m.y, was.a, color, 14, age / 0.05);
        // Blue's shots end on the deck's edge or an arm; Orange's fly through its own station and out to their range
        const stop = v.station && o.team !== v.station.team ? hitAt(m.x + cx, m.y + cy, was.a, v.station.arms) : SHOT.range;
        if (d < Math.min(stop, SHOT.range)) fx.slug(ex, ey, was.a, color);
        else if (stop < SHOT.range && (d - stop) / SHOT.speed < HIT_S) fx.impact(m.x + Math.cos(was.a) * stop, m.y + Math.sin(was.a) * stop, was.a + Math.PI, color, 19, (d - stop) / SHOT.speed / HIT_S, (first - k) % 97);
      }
      s.place(x, y, q0.a, i === v.me ? 12 : i);
    });
    v.extra?.(fx, t);
    fx.end(); renderer.info.reset(); renderer.render(scene, cam);
    state.calls = renderer.info.render.calls; state.triangles = renderer.info.render.triangles; state.frames++; state.ready = steps || state.frames > 2;
    if (!steps) requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
  // &step: the page's clock stands still and scripts/nebula-shots.mjs moves it on, so film frames are exactly 1/30 s apart
  if (steps) (window as unknown as { __nebulaStep: (t: number) => Promise<void> }).__nebulaStep = (t) => new Promise((done) => requestAnimationFrame(() => { t0 = 0; draw(t * 1000); requestAnimationFrame(() => done()); }));
}

/** How far a shot from (x, y) flies along `a` before it meets the station's hit shapes. */
function hitAt(x: number, y: number, a: number, arms: readonly ArmState[]) {
  for (let d = 0; d < SHOT.range; d += 2) if (StationModel.covers(x + Math.cos(a) * d, y + Math.sin(a) * d, arms)) return d;
  return SHOT.range;
}
