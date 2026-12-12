// The rune skiff's Menagerie stage, DOM-free (tested): its buttons, how long each action runs, and what the skiff is
// doing at a given moment (gait loops from skiffGenLogic's moveLoop; actions on top). The drawing is menagerieSkiff.ts
// with the game's own draw code (src/skimmer, a copy of arcade-frontend's skiffGen*: scripts/tests/test_shared_art.sh).
import { LOOP, SKIFF_LOOK, moveLoop, newState, type SkiffState } from '../skimmer/skiffGenLogic'

/** Zoom: the game's (a 1920x1080 window shows a tile as 40 px, so the 30-unit hull is 37.5 px) and 3x that. */
export const GAME_ZOOM = 1.25
export const CLOSE_ZOOM = 3 * GAME_ZOOM
export type SkiffView = 'game' | 'close'
/** ?review=game / ?review=close pick the zoom for art-motion.py; the page opens close up otherwise. */
export function skiffView(review: string | null): SkiffView {
  return review === 'game' ? 'game' : 'close'
}

/** Gaits: the figure eight, the same carrying the enemy banner, and idle (the page's Stand still). */
export const SKIFF_GAITS = ['move', 'carry', 'idle'] as const
export const SKIFF_ACTIONS = ['attack', 'hit', 'fall', 'shield', 'die'] as const
export type SkiffGait = (typeof SKIFF_GAITS)[number]
export type SkiffAction = (typeof SKIFF_ACTIONS)[number]
export const SKIFF_LABELS: Record<string, string> = { move: 'Move', idle: 'Idle', carry: 'Carry banner', attack: 'Attack', hit: 'Hit', fall: 'Fall', shield: 'Shield', die: 'Die' }

/** Seconds each action runs (the fall includes the 0.6 s drop, a beat, and the respawn rising in its ward). */
export const ACTION_TIME: Record<SkiffAction, number> = { attack: 1.4, hit: 0.7, fall: 2.6, shield: 3.3, die: 2.6 }
/** Attack: the crystal sweeps and three bolts leave it at these times. */
export const BOLT_TIMES = [0.35, 0.7, 1.05]
/** Fall: slide to the edge, drop, wait, rise (s). */
export const FALL = { slide: 0.5, drop: SKIFF_LOOK.motion.fallTime, wait: 0.5, rise: 0.9 }
/** The chasm's near edge (world x) beside the stage, and where a fall starts sliding from. */
export const CHASM_X = 210
export const FALL_START = { x: 130, y: 0 }

/** What the main skiff does at gait time t (s) and action time a (s, null = no action); writes its position into pos.
 *  `rise` (0..1) is the respawn coming up out of the mist after a fall (scale and opacity), 1 otherwise. */
export interface StageMoment { st: SkiffState; x: number; y: number; rise: number; hidden: boolean; wreckT: number }

export function newMoment(): StageMoment {
  return { st: newState(), x: 0, y: 0, rise: 1, hidden: false, wreckT: -1 }
}

export function stageMoment(gait: SkiffGait, t: number, action: SkiffAction | null, a: number, phase: number, out: StageMoment): StageMoment {
  const st = out.st, pos = { x: 0, y: 0 }
  // the gait
  if (gait === 'idle') {
    Object.assign(st, newState())
    st.heading = 0; st.aim = 0
  } else moveLoop(SKIFF_LOOK, t, st, pos)
  st.carry = gait === 'carry'
  st.phase = phase
  st.hitAge = 99; st.shield = 0; st.fallT = -1; st.wreckT = -1
  if (gait === 'idle') st.sailPhase = t * SKIFF_LOOK.motion.sailRate
  out.x = pos.x; out.y = pos.y; out.rise = 1; out.hidden = false; out.wreckT = -1
  if (action === null) return out
  switch (action) {
    case 'attack': { // the crystal sweeps across the bow and back while the bolts fly
      const k = Math.min(1, a / ACTION_TIME.attack)
      st.aim = st.heading + 0.8 * Math.sin(k * Math.PI * 2)
      break
    }
    case 'hit':
      if (a >= 0.1) { st.hitAge = a - 0.1; st.hitDir = st.heading + Math.PI / 2 }
      break
    case 'shield':
      st.shield = Math.max(0, SKIFF_LOOK.motion.shieldTime - a)
      break
    case 'fall': {
      Object.assign(st, newState(), { phase, heading: 0, aim: 0, carry: false })
      st.sailPhase = t * SKIFF_LOOK.motion.sailRate
      if (a < FALL.slide + FALL.drop + FALL.wait) {
        // slide off the edge at 160 px/s, then drop
        const sx = Math.min(a, FALL.slide + FALL.drop)
        out.x = FALL_START.x + 160 * sx; out.y = FALL_START.y
        st.vx = 160
        if (a >= FALL.slide) { st.fallT = Math.min(FALL.drop, a - FALL.slide); st.fallSide = 1 }
        out.hidden = a > FALL.slide + FALL.drop
      } else { // the respawn: rises out of a mist burst inside the ward
        const r = Math.min(1, (a - FALL.slide - FALL.drop - FALL.wait) / FALL.rise)
        out.x = 0; out.y = 0
        out.rise = r
        st.shield = SKIFF_LOOK.motion.shieldTime
      }
      break
    }
    case 'die':
      out.wreckT = a
      out.hidden = true
      break
  }
  return out
}

/** The move/carry loop length: every gait loops seamlessly over it (skiffGenLogic LOOP). */
export const STAGE_LOOP = LOOP
