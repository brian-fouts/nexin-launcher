// A dragon's own body language on top of its clips (pure math, tested; menagerieCharacter applies it).
// The model's only clips are fly / walk / run / idle / sit, and in its fly loop it hangs upright, like a sea horse.
// Owner: when it breathes it should throw its neck out toward the target and level its body; and it needs a death.

/** How far a breath levels the body (radians, nose forward) and stretches the neck (fraction longer). */
export const LUNGE = { pitch: 0.5, stretch: 0.25, rise: 3, fall: 2.2, straight: 0.9, aimDown: 0.45 }

/** The lunge weight eased toward 1 while breathing, back to 0 after (frame-rate independent). */
export function lungeStep(k: number, breathing: boolean, dt: number): number {
  const target = breathing ? 1 : 0
  const rate = breathing ? LUNGE.rise : LUNGE.fall
  return target + (k - target) * Math.exp(-rate * dt)
}

/** Seconds a dying dragon takes to stop beating its wings and roll onto its side. */
export const DEATH = { wings: 0.9, roll: 1.3, gravity: 9.8 }

/**
 * Hit (art brief 2026-12-11, motion review 19ccb9b): knocked back in the air. The neck snaps back and up and the head
 * tosses aside (held ~0.2 s), the body pitches nose up and rolls, the wings stall thrown up above the back (it drops),
 * then hard catching beats lift it back to its hover height and it levels out.
 * Seconds unless named: `in` rise, `hold` at the peak, `out` ease back; `neckUp` / `toss` / `pitch` / `roll` radians at
 * the peak; `drop` metres (for a 3 m dragon); `stall` / `beat` the wing rates; `wingsUp` [from, to] s the wings are
 * held up (thrown up over the first, let go over 0.08 s).
 */
export const RECOIL = { length: 0.9, in: 0.1, hold: 0.2, out: 0.5, neckUp: 0.45, toss: 0.45, pitch: 0.3, roll: 0.2, drop: 0.55, stall: 0.3, beat: 1.8, wingsUp: [0.1, 0.3] as const }

const ease = (x: number) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k) }

/** The recoil weight 0..1 at `t` s into a hit: up in RECOIL.in, held, back to 0 by the end (0 outside the hit). */
export function recoilWeight(t: number | null): number {
  if (t === null || t <= 0 || t >= RECOIL.length) return 0
  return ease(t / RECOIL.in) * (1 - ease((t - RECOIL.in - RECOIL.hold) / RECOIL.out))
}

/** How far below its hover height the hit has dropped it (metres, 3 m dragon): falls in the stall, beaten back up. */
export function recoilDrop(t: number | null): number {
  if (t === null || t <= 0 || t >= RECOIL.length) return 0
  return RECOIL.drop * ease(t / 0.3) * (1 - ease((t - 0.36) / 0.44))
}

/** How far the wings are thrown up over the back at `t` s into a hit (0..1: blend toward the fly clip's wings-up frame). */
export function recoilWingsUp(t: number | null): number {
  if (t === null || t <= 0 || t >= RECOIL.length) return 0
  const [a, b] = RECOIL.wingsUp
  return ease(t / a) * (1 - ease((t - b) / 0.08))
}

/** The time in a wingbeat clip when the wings are highest, from `heights` sampled evenly over its `duration`. */
export function wingsUpTime(heights: number[], duration: number): number {
  if (!heights.length) return 0
  let best = 0
  heights.forEach((h, i) => { if (h > heights[best]) best = i })
  return (duration * best) / heights.length
}

/** The wing rate at `t` s into a hit: 1, stalls to RECOIL.stall for ~0.2 s, then RECOIL.beat for the catching beats. */
export function recoilWingRate(t: number | null): number {
  if (t === null || t <= 0 || t >= RECOIL.length) return 1
  const stall = ease(t / 0.06) * (1 - ease((t - 0.22) / 0.06))
  const beat = ease((t - 0.26) / 0.06) * (1 - ease((t - 0.7) / 0.18))
  return 1 + (RECOIL.stall - 1) * stall + (RECOIL.beat - 1) * beat
}

/** `straight`: 0..1, how far the neck straightens out along the line of fire (owner: the neck must move, not just
 * the whole dragon rotating). `neckUp`: radians the neck bends back and up (a hit); `drop`: metres below hover. */
export type Pose = { pitch: number; roll: number; stretch: number; wingRate: number; straight: number; neckUp: number; drop: number; toss: number; wingsUp: number }

/** The overlay pose: lunge 0..1 (breathing), dying = seconds since death (null when alive), hit = seconds into a hit
 * (null when none; ignored while dying). */
export function dragonPose(lunge: number, dying: number | null, hit: number | null = null): Pose {
  const pitch = LUNGE.pitch * lunge
  const stretch = LUNGE.stretch * lunge
  const straight = LUNGE.straight * lunge
  if (dying === null) {
    const w = recoilWeight(hit)
    return { pitch: pitch - RECOIL.pitch * w, roll: RECOIL.roll * w, stretch, wingRate: recoilWingRate(hit), straight, neckUp: RECOIL.neckUp * w, drop: recoilDrop(hit),
      toss: RECOIL.toss * w, wingsUp: recoilWingsUp(hit) }
  }
  const w = Math.min(1, dying / DEATH.wings), r = Math.min(1, dying / DEATH.roll)
  // the wings stall, the body rolls onto its side and the nose drops as it falls
  return { pitch: pitch * (1 - r) + 0.5 * ease(r), roll: (Math.PI / 2) * ease(r), stretch: stretch * (1 - r), wingRate: 1 - ease(w), straight: straight * (1 - r), neckUp: 0, drop: 0, toss: 0, wingsUp: 0 }
}

/** Free fall to the ground: [altitude, downward speed] after dt (lands at 0 and stays). */
export function fallStep(altitude: number, speed: number, dt: number): [number, number] {
  const v = speed + DEATH.gravity * dt
  const a = altitude - v * dt
  return a <= 0 ? [0, 0] : [a, v]
}

/** The neck's bones, base to head, as the loader names them (it drops the dots: "DEF-neck.001_09" -> "DEF-neck001_09"). */
export const NECK_BONE = /^DEF-neck(\.?00[1-4])?_\d+$/

/** Orders neck bone names from the base of the neck to the head. */
export function neckOrder(names: string[]): string[] {
  const n = (s: string) => { const m = /^DEF-neck\.?(\d{3})?_/.exec(s); return m && m[1] ? Number(m[1]) : 0 }
  return names.filter((s) => NECK_BONE.test(s)).sort((a, b) => n(a) - n(b))
}
