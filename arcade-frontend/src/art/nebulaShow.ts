// What the station does between its states (docs/art/nexin-nebula.md "The station"): an arm breaks off, the petals open,
// the orb blows up and the deck burns out, a capture switches the lamps on, a new arm slides out. The game only says how
// the station is now (StationLook); this watches it change and plays the rest. A change that happened off the screen isn't
// played: the station is simply shown as it is.
import { armUp as up, ARM_ANGLES, ARM_OFF_S, ARM_SPLIT_S, STATION, StationModel, type ArmState, type StationLook } from "./nebulaModels";
import { teamColor } from "./nebulaMaterial";
import type { NebulaFx } from "./nebulaFx";

/** Seconds: the orb's explosion, the deck charring after it, the petals, the lamps after a capture, an arm sliding out. */
export const ORB_S = 1.5, CHAR_S = 0.9, PETAL_S = 0.5, LAMPS_S = 0.45, SLIDE_S = 0.8;
/** Seconds after a capture: the light runs out over the deck; the scorching is down to a half, and gone. */
export const SWEEP_S = 0.8, SCAR_S = 14;
const NEVER = -1e9, ease = (k: number) => { const x = Math.min(1, Math.max(0, k)); return x * x * (3 - 2 * x); };

export class StationShow {
  private seen = NEVER; private was: { team: number; arms: ArmState[]; orb: StationLook["orb"]; burnt: boolean } | null = null;
  private broke = [NEVER, NEVER, NEVER, NEVER]; private brokeTeam = -1; private grew = [NEVER, NEVER, NEVER, NEVER];
  private blew = NEVER; private blewTeam = -1; private took = NEVER; private scarred = false; private lid = 1;
  private shown = { team: -1, arms: ["none", "none", "none", "none"] as ArmState[], orb: "none" as StationLook["orb"], open: 0, burnt: 0, aim: ARM_ANGLES as readonly number[], out: [1, 1, 1, 1], power: 1, scar: 1, rise: 1, flash: 0, sweep: 1e4 };
  /** How much the orb's blast lights the deck now, 0..1: it washes out the ships' shadows. */
  glare = 0;
  private bits = [0, 1, 2, 3].map(() => ({ x: 0, y: 0 }));
  /** Shows and plays the station at (x, y) from the camera; call every frame it is on the screen. `s.open` and `s.burnt` are
   *  where it is heading (0 or 1). */
  draw(st: StationModel, s: StationLook, x: number, y: number, t: number, fx: NebulaFx) {
    const w = this.was, dt = t - this.seen, fresh = !w || dt > 0.4 || dt < 0, open = s.open > 0.5 ? 1 : 0;
    if (fresh) {
      this.broke.fill(NEVER); this.grew.fill(NEVER); this.blew = this.took = NEVER; this.lid = open; this.scarred = false;
    } else {
      const lost = w.team >= 0 && w.orb !== "none" && s.orb === "none";
      for (let i = 0; i < 4; i++) {
        if (up(w.arms[i]) && !up(s.arms[i])) { this.broke[i] = t; this.brokeTeam = w.team; }
        if (!up(w.arms[i]) && up(s.arms[i])) this.grew[i] = t;
      }
      if (lost) { this.blew = t; this.blewTeam = w.team; }
      if (s.team >= 0 && s.team !== w.team) { this.took = t; this.scarred = w.burnt; }
      this.lid = lost ? 1 : this.lid + Math.max(-dt / PETAL_S, Math.min(dt / PETAL_S, open - this.lid));
    }
    this.seen = t;
    if (!w) this.was = { team: s.team, arms: [...s.arms], orb: s.orb, burnt: s.burnt > 0.5 };
    else { w.team = s.team; w.orb = s.orb; w.burnt = s.burnt > 0.5; for (let i = 0; i < 4; i++) w.arms[i] = s.arms[i]; }

    const v = this.shown, sinceTake = t - this.took, blast = t - this.blew, fade = this.scarred && sinceTake < SCAR_S ? (1 - 0.5 * ease(sinceTake / SWEEP_S)) * (1 - ease((sinceTake - SWEEP_S) / (SCAR_S - SWEEP_S))) : 0;
    v.team = s.team; v.orb = s.orb; v.aim = s.aim; v.open = ease(this.lid); v.power = sinceTake < LAMPS_S ? lamps(sinceTake) : 1;
    v.burnt = s.burnt > 0.5 ? Math.min(1, blast / CHAR_S) : fade > 0 ? 1 : 0; v.scar = fade > 0 ? fade : 1;
    v.rise = ease(sinceTake / LAMPS_S); v.sweep = sinceTake < SWEEP_S ? 40 + 160 * (sinceTake / SWEEP_S) : 1e4;
    v.flash = Math.max(0, 0.22 - blast * 2);
    for (let i = 0; i < 4; i++) { v.arms[i] = s.arms[i]; v.out[i] = ease((t - this.grew[i]) / SLIDE_S); }
    st.look(v as StationLook, t);

    this.glare = blast >= 0 && blast < ORB_S ? 1 - ease((blast - 0.35) / 0.8) : 0;
    fx.below = true; fx.clear = blast >= 0 && blast < 0.7 ? 1 - ease((blast - 0.3) / 0.4) : 0; // the flash swallows what smoke was there
    for (let i = 0; i < 4; i++) {
      const age = t - this.broke[i], a = ARM_ANGLES[i], c = Math.cos(a), n = Math.sin(a);
      st.breakOff(i, age, this.brokeTeam, this.bits);
      if (age >= 0 && age < ARM_OFF_S) {
        const fire = Math.min(1, 1.25 - age / 1.6); // the flames die down as the arm comes apart, and only smoke is left
        fx.blast(x + c * (STATION.deckR + 8), y + n * (STATION.deckR + 8), 62, age / 0.7, i + 3); fx.blast(x + c * 205, y + n * 205, 40, (age - 0.10) / 0.55, i + 11);
        fx.shards(x + c * (STATION.deckR + 10), y + n * (STATION.deckR + 10), 62, age / 0.7, i + 5, null, 12);
        for (let n = 0; n < 4; n++) {
          const b = this.bits[n], bx = x + b.x, by = y + b.y;
          if (n !== 1 && fire > 0.05) fx.burn(bx, by, [36, 0, 26, 24][n] * fire, t, i + 1 + n * 3);
        }
        let mx = 0, my = 0; for (const b of this.bits) { mx += b.x / this.bits.length; my += b.y / this.bits.length; } // it goes in one cloud
        fx.puff(x + mx, y + my, 74, (age - ARM_SPLIT_S + 0.22) / 1.45, i * 5); fx.puff(x + mx - n * 9, y + my + c * 9, 60, (age - ARM_SPLIT_S - 0.16) / 1.2, i * 7 + 3);
      }
      if (s.arms[i] === "gone" && s.burnt < 0.5) fx.smoulder(x + c * (STATION.deckR + 3), y + n * (STATION.deckR + 3), 17, t, i * 2 + 1);
      if (s.arms[i] === "worn" && v.out[i] >= 1) { const u = STATION.deckR + 22; fx.puff(x + c * u - n * 12, y + n * u + c * 12, 17, (t * 0.55 + i * 0.27) % 1, i * 3 + Math.floor(t * 0.55 + i * 0.27)); }
      if (s.arms[i] === "hurt" && v.out[i] >= 1) { const u = STATION.deckR + 22; fx.burn(x + c * u - n * 11, y + n * u + c * 11, 19, t, 2 + i); }
    }
    if (blast >= 0 && blast < ORB_S) orbBlast(fx, x, y, teamColor(this.blewTeam), blast);
    if (s.burnt > 0.5) { const k = Math.min(1, Math.max(0, blast - 0.5) / 1.2); for (let i = 0; i < 3; i++) fx.smoulder(x + Math.cos(i * 2.1 + 0.6) * 20, y + Math.sin(i * 2.1 + 0.6) * 17, 30, t, i + 2, 0.75 * k); }
    fx.below = false;
  }
}

/** The holder's lamps come on together, with one stutter, like heavy floodlights. */
function lamps(age: number) { return age < 0.08 ? 0.35 : age < 0.16 ? 0.05 : Math.min(1, 0.4 + (age - 0.16) * 2.1); }

/** The orb goes: one big flash, its glass thrown out, fire rolling over the deck and dying down. It stays inside the deck
 *  and has no ring, because it hurts nobody. */
function orbBlast(fx: NebulaFx, x: number, y: number, color: string, age: number) {
  fx.flash(x, y, 330, age / 0.42, color);
  for (let i = 0; i < 6; i++) { const a = i * 1.047 + 0.4 + 0.3 * Math.sin(i * 5), k = (age - 0.03 - i * 0.03) / (0.95 - (i % 3) * 0.12), r = 26 + 36 * Math.min(1, Math.max(0, k) * 1.5); fx.blast(x + Math.cos(a) * r, y + Math.sin(a) * r, 98 - (i % 3) * 14, k, i + 20); }
  fx.blast(x, y, 150, age / 1.1, 4);
  fx.shards(x, y, 146, age / 0.85, 7, color, 26); fx.shards(x, y, 128, (age - 0.03) / 0.95, 3, null, 18);
}
