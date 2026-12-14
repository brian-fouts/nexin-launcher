// How fast a walk or run clip actually travels (owner: the skeleton zombie's feet slipped; the walking pace must
// match the animation so a grounded foot never slides). The clips are in place: while a foot is planted it moves
// backward under the body at exactly the ground speed, so measure that and move the character at that speed.

export type FootSample = { t: number; y: number; z: number } // a foot's height and forward position, body space

/** Ground speed (units/s) from one foot's samples over a cycle: median backward speed while it's planted. */
export function plantedSpeed(samples: FootSample[], tolerance = 0.03): number {
  if (samples.length < 3) return 0
  const minY = Math.min(...samples.map((s) => s.y))
  const speeds: number[] = []
  for (let i = 0; i + 1 < samples.length; i++) {
    const a = samples[i], b = samples[i + 1]
    if (a.y > minY + tolerance || b.y > minY + tolerance || b.t <= a.t) continue
    speeds.push((a.z - b.z) / (b.t - a.t)) // planted foot slides backward relative to the body
  }
  const fwd = speeds.filter((v) => v > 0).sort((x, y) => x - y)
  return fwd.length ? fwd[Math.floor(fwd.length / 2)] : 0
}

/** Both feet: the average of what each foot says (one may read 0 if its samples are odd). */
export function clipSpeed(left: FootSample[], right: FootSample[], tolerance?: number): number {
  const v = [plantedSpeed(left, tolerance), plantedSpeed(right, tolerance)].filter((x) => x > 0)
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : 0
}

/** How far (units) a planted foot still slides per cycle when the body moves at `speed`: 0 = perfectly synced. */
export function slip(samples: FootSample[], speed: number, tolerance = 0.03): number {
  if (samples.length < 3) return 0
  const minY = Math.min(...samples.map((s) => s.y))
  let d = 0
  for (let i = 0; i + 1 < samples.length; i++) {
    const a = samples[i], b = samples[i + 1]
    // planted = low and moving backward under the body (a foot already swinging forward has left the ground)
    if (a.y > minY + tolerance || b.y > minY + tolerance || b.t <= a.t || b.z >= a.z) continue
    d += Math.abs((a.z - b.z) - speed * (b.t - a.t)) // the foot's ground motion = its body-space slide minus the body's travel
  }
  return d
}

/**
 * Directional gaits (Flintlock Gunner, brief AD5 "Gunner directional legs"): looped in place like walk/run, but the
 * body moves at `offset` radians from where it faces (models face +z; her left is +x, so left = +pi/2, back = pi).
 * The Menagerie carries the body along its path and turns the model to face `heading - offset`.
 */
export const DIRECTIONAL_GAITS: Record<string, number> = {
  run_back: Math.PI, run_left: Math.PI / 2, run_right: -Math.PI / 2,
  walk_back: Math.PI, walk_left: Math.PI / 2, walk_right: -Math.PI / 2,
}

/** The way a gait clip moves, in body space [x, z] (unit): forward [0, 1] for walk/run and every non-directional gait. */
export function gaitAxis(name: string): [number, number] {
  const o = DIRECTIONAL_GAITS[name]
  return o === undefined ? [0, 1] : [Math.round(Math.sin(o) * 1e6) / 1e6, Math.round(Math.cos(o) * 1e6) / 1e6]
}
