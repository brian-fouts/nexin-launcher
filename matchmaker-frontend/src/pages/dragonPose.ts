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

/** `straight`: 0..1, how far the neck straightens out along the line of fire (owner: the neck must move, not just
 * the whole dragon rotating). */
export type Pose = { pitch: number; roll: number; stretch: number; wingRate: number; straight: number }

/** The overlay pose: lunge 0..1 (breathing), dying = seconds since death (null when alive). */
export function dragonPose(lunge: number, dying: number | null): Pose {
  const pitch = LUNGE.pitch * lunge
  const stretch = LUNGE.stretch * lunge
  const straight = LUNGE.straight * lunge
  if (dying === null) return { pitch, roll: 0, stretch, wingRate: 1, straight }
  const ease = (x: number) => x * x * (3 - 2 * x)
  const w = Math.min(1, dying / DEATH.wings), r = Math.min(1, dying / DEATH.roll)
  // the wings stall, the body rolls onto its side and the nose drops as it falls
  return { pitch: pitch * (1 - r) + 0.5 * ease(r), roll: (Math.PI / 2) * ease(r), stretch: stretch * (1 - r), wingRate: 1 - ease(w), straight: straight * (1 - r) }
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
