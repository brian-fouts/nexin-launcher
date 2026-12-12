// The level-up moment (docs/art/castle-levels.md "Level-up moment", plan 2026-12-12 step 5): on castle.py's `upgrade`
// event a puff of dust rolls out low from the building's base and rises ~0.4 cell, expanding and fading in 0.8 s, with a
// few darker grit specks falling; the building settles as the new bake swaps in (drawn 1.04x tall -> 1 over 0.25 s,
// ease-out: a thump, not a bounce). No glow, flash, light, ring, sparkle or text. Particles come from one fixed pool
// (CTO L4: no allocation per puff; <= 40 a puff, inside P7's 1 200 cap) and are drawn in 2 canvas fills (dust, grit).
// Pure but for draw (tested).

export const DUST = {
  perPuff: 34, grit: 6, life: 0.8, rise: 0.4, color: "#b9ad97", alpha: 0.55, gritColor: "#7a7062",
  /** the whole pool: 10 puffs at once (well inside P7's 1 200 particles) */
  cap: 420,
  settle: 0.25, settleFrom: 1.04,
};

export type Mote = { on: boolean; grit: boolean; x: number; y: number; vx: number; vy: number; r: number; t: number; life: number };

/** The building's drawn height factor `t` seconds after its level-up: 1.04 -> 1 over 0.25 s, ease-out (1 after). */
export function settleScale(t: number): number {
  if (t < 0 || t >= DUST.settle) return 1;
  const k = t / DUST.settle, e = 1 - (1 - k) * (1 - k); // ease-out
  return DUST.settleFrom + (1 - DUST.settleFrom) * e;
}

/** A fixed pool of dust motes: puff() takes free ones (the oldest are reused when it's full), update() moves them. */
export class DustPool {
  readonly motes: Mote[];
  private next = 0;
  constructor(readonly cap = DUST.cap, private rnd: () => number = Math.random) {
    this.motes = Array.from({ length: cap }, () => ({ on: false, grit: false, x: 0, y: 0, vx: 0, vy: 0, r: 0, t: 0, life: 1 }));
  }

  /** A building `w` units wide whose base line is at game y `baseY` around x levels up; `cell` = the build cell. */
  puff(x: number, baseY: number, w: number, cell: number) {
    const n = DUST.perPuff + DUST.grit;
    for (let i = 0; i < n; i++) {
      const m = this.motes[this.next];
      this.next = (this.next + 1) % this.cap;
      const grit = i >= DUST.perPuff, s = this.rnd() * 2 - 1;
      m.on = true; m.grit = grit; m.t = 0;
      m.x = x + s * w * 0.5; m.y = baseY - this.rnd() * cell * 0.08;
      if (grit) { // flung up a little, then falls
        m.vx = s * cell * 0.5; m.vy = -cell * (0.5 + this.rnd() * 0.4); m.r = 1 + this.rnd() * 1.2; m.life = DUST.life * (0.6 + this.rnd() * 0.3);
      } else { // rolls out sideways along the base and rises ~0.4 cell
        m.vx = s * cell * (0.25 + this.rnd() * 0.35); m.vy = -DUST.rise * cell / DUST.life * (0.6 + this.rnd() * 0.8);
        m.r = cell * (0.05 + this.rnd() * 0.05); m.life = DUST.life * (0.75 + this.rnd() * 0.25);
      }
    }
  }

  /** Moves every live mote `dt` seconds on. */
  update(dt: number) {
    for (const m of this.motes) {
      if (!m.on) continue;
      m.t += dt;
      if (m.t >= m.life) { m.on = false; continue; }
      m.x += m.vx * dt; m.y += m.vy * dt;
      if (m.grit) m.vy += 260 * dt; // falls
      else { m.vx *= Math.exp(-dt * 3); m.vy *= Math.exp(-dt * 1.2); }
    }
  }

  /** How many are live. */
  get live() { let n = 0; for (const m of this.motes) if (m.on) n++; return n; }

  /** Draws the live motes in two fills (dust, then grit). Each fades over its life; dust grows to ~2.2x. */
  draw(g2: CanvasRenderingContext2D) {
    if (!this.live) return;
    g2.save();
    for (const grit of [false, true]) {
      g2.fillStyle = grit ? DUST.gritColor : DUST.color;
      // alpha per mote varies, so dust is drawn in 4 alpha steps (4 + 1 fills, P2's fx calls <= 10)
      const steps = grit ? 1 : 4;
      for (let s = 0; s < steps; s++) {
        g2.globalAlpha = DUST.alpha * (grit ? 0.9 : 1 - s / steps);
        g2.beginPath();
        let any = false;
        for (const m of this.motes) {
          if (!m.on || m.grit !== grit) continue;
          const k = m.t / m.life;
          if (!grit && Math.min(steps - 1, Math.floor(k * steps)) !== s) continue;
          const r = grit ? m.r : m.r * (1 + 1.2 * k);
          g2.moveTo(m.x + r, m.y); g2.arc(m.x, m.y, r, 0, Math.PI * 2);
          any = true;
        }
        if (any) g2.fill();
      }
    }
    g2.restore();
  }
}
