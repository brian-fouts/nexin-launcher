// The creatures of The Diggings (Nexin Siege's Bug Hunt): their animation state graphs (docs/art/nexin-siege.md "State
// changes"; docs/art/README.md "Animation state graphs"), on the shared runner (animGraph.ts). A creature is born
// climbing out of a hole; it speeds up through idle, walk, run and slows down only through `brake`; every strike starts
// from planted feet and can't be skipped by anything but death. Hits play over the legs (siegeCreatureMotion.ts hit()).
import { compile, type AnimGraph, type AnimGraphDef } from './animGraph'

/** s: a brake lasts at least this long, so a strike's warning never starts from a run */
export const BRAKE_S = 0.15

export const SCUTTLER_DEF: AnimGraphDef = {
  name: 'siege-scuttler', entry: 'climb_out', terminal: ['die_front', 'die_back'],
  states: [
    { name: 'climb_out', mode: 'once' },
    { name: 'idle' }, { name: 'look' }, { name: 'turn_l' }, { name: 'turn_r' },
    { name: 'walk' }, { name: 'run' }, { name: 'brake', exit: [BRAKE_S, 1e9] },
    { name: 'crouch', mode: 'once' }, { name: 'hop_bite', mode: 'once' }, { name: 'settle', mode: 'once' },
    { name: 'gnaw' },
    { name: 'die_front', mode: 'once' }, { name: 'die_back', mode: 'once' },
  ],
  edges: [
    { from: 'climb_out', to: 'idle', fade: 0.1 }, // all six feet are down by then
    { from: 'idle', to: 'turn_l', fade: 0.08 }, { from: 'turn_l', to: 'idle', fade: 0.12 },
    { from: 'idle', to: 'turn_r', fade: 0.08 }, { from: 'turn_r', to: 'idle', fade: 0.12 },
    { from: 'idle', to: 'walk', fade: 0.08 }, { from: 'turn_l', to: 'walk', fade: 0.08 }, { from: 'turn_r', to: 'walk', fade: 0.08 },
    { from: 'walk', to: 'run', fade: 0.12 },
    { from: 'run', to: 'brake', fade: 0.07 }, { from: 'walk', to: 'brake', fade: 0.08 },
    { from: 'brake', to: 'walk', fade: 0.1 }, { from: 'brake', to: 'idle', fade: 0.14 },
    { from: 'idle', to: 'look', fade: 0.2 }, { from: 'look', to: 'idle', fade: 0.2 },
    { from: 'idle', to: 'crouch', fade: 0.06 }, { from: 'turn_l', to: 'crouch', fade: 0.06 }, { from: 'turn_r', to: 'crouch', fade: 0.06 }, { from: 'brake', to: 'crouch', fade: 0.08 },
    { from: 'crouch', to: 'hop_bite', fade: 0.01 }, { from: 'hop_bite', to: 'settle', fade: 0.01 }, { from: 'settle', to: 'idle', fade: 0.1 },
    { from: 'idle', to: 'gnaw', fade: 0.15 }, { from: 'gnaw', to: 'idle', fade: 0.18 },
    { from: '*', to: 'die_front', fade: 0.1 }, { from: '*', to: 'die_back', fade: 0.1 },
  ],
}
export const SCUTTLER: AnimGraph = compile(SCUTTLER_DEF)
/** every clip that must be in siegeScuttlerClips.json: played once or looped by time; the rest are gaits, by steps */
export const SCUTTLER_CLIPS = ['climb_out', 'idle', 'look', 'crouch', 'hop_bite', 'settle', 'gnaw', 'die_front', 'die_back', 'hit_front', 'hit_back'] as const
export const SCUTTLER_GAITS = ['walk', 'run', 'brake', 'turn_l', 'turn_r'] as const

/** The Slinger: on top of the shared ones a backward walk, and draw > throw > reload. Its cup is empty after a throw, and
 *  `reload` may be left at any time (it has to run): the cup stays empty until it stands again. */
export const SLINGER_DEF: AnimGraphDef = {
  name: 'siege-slinger', entry: 'climb_out', terminal: ['die_front', 'die_back'],
  states: [
    { name: 'climb_out', mode: 'once' },
    { name: 'idle' }, { name: 'look' }, { name: 'turn_l' }, { name: 'turn_r' },
    { name: 'walk' }, { name: 'run' }, { name: 'brake', exit: [BRAKE_S, 1e9] }, { name: 'back_off' },
    { name: 'draw', mode: 'once' }, { name: 'throw', mode: 'once' }, { name: 'reload', mode: 'hold' },
    { name: 'die_front', mode: 'once' }, { name: 'die_back', mode: 'once' },
  ],
  edges: [
    { from: 'climb_out', to: 'idle', fade: 0.1 },
    { from: 'idle', to: 'turn_l', fade: 0.1 }, { from: 'turn_l', to: 'idle', fade: 0.15 },
    { from: 'idle', to: 'turn_r', fade: 0.1 }, { from: 'turn_r', to: 'idle', fade: 0.15 },
    { from: 'idle', to: 'walk', fade: 0.1 }, { from: 'turn_l', to: 'walk', fade: 0.1 }, { from: 'turn_r', to: 'walk', fade: 0.1 },
    { from: 'walk', to: 'run', fade: 0.15 },
    { from: 'run', to: 'brake', fade: 0.08 }, { from: 'walk', to: 'brake', fade: 0.1 },
    { from: 'brake', to: 'walk', fade: 0.12 }, { from: 'brake', to: 'idle', fade: 0.16 },
    { from: 'idle', to: 'back_off', fade: 0.12 }, { from: 'brake', to: 'back_off', fade: 0.12 }, { from: 'walk', to: 'back_off', fade: 0.14 },
    { from: 'back_off', to: 'idle', fade: 0.15 }, { from: 'back_off', to: 'walk', fade: 0.15 },
    { from: 'idle', to: 'look', fade: 0.2 }, { from: 'look', to: 'idle', fade: 0.2 },
    { from: 'idle', to: 'draw', fade: 0.08 }, { from: 'turn_l', to: 'draw', fade: 0.08 }, { from: 'turn_r', to: 'draw', fade: 0.08 }, { from: 'brake', to: 'draw', fade: 0.1 },
    { from: 'draw', to: 'throw', fade: 0.01 }, { from: 'throw', to: 'reload', fade: 0.02 }, { from: 'idle', to: 'reload', fade: 0.1 }, { from: 'brake', to: 'reload', fade: 0.1 },
    { from: 'reload', to: 'idle', fade: 0.1 }, { from: 'reload', to: 'walk', fade: 0.12 }, { from: 'reload', to: 'back_off', fade: 0.12 },
    { from: '*', to: 'die_front', fade: 0.1 }, { from: '*', to: 'die_back', fade: 0.1 },
  ],
}
export const SLINGER: AnimGraph = compile(SLINGER_DEF)
export const SLINGER_CLIPS = ['climb_out', 'idle', 'look', 'draw', 'throw', 'reload', 'die_front', 'die_back', 'hit_front', 'hit_back'] as const
export const SLINGER_GAITS = ['walk', 'run', 'brake', 'back_off', 'turn_l', 'turn_r'] as const

/** The Moundjaw: on top of the shared ones it goes under the earth and comes up again. `bulge` is its warning and always
 *  runs out into the snap and its four seconds in the open; `surface` is up without a strike (hit, or no soft earth ahead). */
export const MOUNDJAW_DEF: AnimGraphDef = {
  name: 'siege-moundjaw', entry: 'climb_out', terminal: ['die_front', 'die_back'],
  states: [
    { name: 'climb_out', mode: 'once' },
    { name: 'idle' }, { name: 'look' }, { name: 'turn_l' }, { name: 'turn_r' },
    { name: 'walk' }, { name: 'run' }, { name: 'brake', exit: [BRAKE_S, 1e9] },
    { name: 'dig_in', mode: 'once' }, { name: 'under' }, { name: 'bulge', mode: 'once' }, { name: 'burst_snap', mode: 'once' }, { name: 'lie_open', mode: 'once' }, { name: 'surface', mode: 'once' },
    { name: 'die_front', mode: 'once' }, { name: 'die_back', mode: 'once' },
  ],
  edges: [
    { from: 'climb_out', to: 'idle', fade: 0.1 },
    { from: 'idle', to: 'turn_l', fade: 0.1 }, { from: 'turn_l', to: 'idle', fade: 0.15 },
    { from: 'idle', to: 'turn_r', fade: 0.1 }, { from: 'turn_r', to: 'idle', fade: 0.15 },
    { from: 'idle', to: 'walk', fade: 0.1 }, { from: 'turn_l', to: 'walk', fade: 0.1 }, { from: 'turn_r', to: 'walk', fade: 0.1 },
    { from: 'walk', to: 'run', fade: 0.15 },
    { from: 'run', to: 'brake', fade: 0.08 }, { from: 'walk', to: 'brake', fade: 0.1 },
    { from: 'brake', to: 'walk', fade: 0.12 }, { from: 'brake', to: 'idle', fade: 0.16 },
    { from: 'idle', to: 'look', fade: 0.2 }, { from: 'look', to: 'idle', fade: 0.2 },
    { from: 'idle', to: 'dig_in', fade: 0.08 }, { from: 'turn_l', to: 'dig_in', fade: 0.08 }, { from: 'turn_r', to: 'dig_in', fade: 0.08 }, { from: 'brake', to: 'dig_in', fade: 0.1 }, { from: 'lie_open', to: 'dig_in', fade: 0.08 },
    { from: 'dig_in', to: 'under', fade: 0.01 }, { from: 'under', to: 'bulge', fade: 0.01 }, { from: 'bulge', to: 'burst_snap', fade: 0.01 }, { from: 'burst_snap', to: 'lie_open', fade: 0.01 }, { from: 'lie_open', to: 'idle', fade: 0.1 },
    { from: 'under', to: 'surface', fade: 0.01 }, { from: 'surface', to: 'idle', fade: 0.1 },
    { from: '*', to: 'die_front', fade: 0.1 }, { from: '*', to: 'die_back', fade: 0.1 },
  ],
}
export const MOUNDJAW: AnimGraph = compile(MOUNDJAW_DEF)
export const MOUNDJAW_CLIPS = ['climb_out', 'idle', 'look', 'dig_in', 'under', 'bulge', 'burst_snap', 'lie_open', 'surface', 'die_front', 'die_back', 'hit_front', 'hit_back'] as const
export const MOUNDJAW_GAITS = ['walk', 'run', 'brake', 'turn_l', 'turn_r'] as const

/** The Tender: on top of the shared ones it runs for its life with its arms laid back (`flee`), and mends: `reach`, then
 *  `mend` for as long as it is told. It has no weapon and no warning. Only a hit breaks its mending off, into `flinch`. */
export const TENDER_DEF: AnimGraphDef = {
  name: 'siege-tender', entry: 'climb_out', terminal: ['die_front', 'die_back'],
  states: [
    { name: 'climb_out', mode: 'once' },
    { name: 'idle' }, { name: 'look' }, { name: 'turn_l' }, { name: 'turn_r' },
    { name: 'walk' }, { name: 'run' }, { name: 'flee' }, { name: 'brake', exit: [BRAKE_S, 1e9] },
    { name: 'reach', mode: 'hold' }, { name: 'mend' }, { name: 'flinch', mode: 'once' },
    { name: 'die_front', mode: 'once' }, { name: 'die_back', mode: 'once' },
  ],
  edges: [
    { from: 'climb_out', to: 'idle', fade: 0.1 },
    { from: 'idle', to: 'turn_l', fade: 0.1 }, { from: 'turn_l', to: 'idle', fade: 0.15 },
    { from: 'idle', to: 'turn_r', fade: 0.1 }, { from: 'turn_r', to: 'idle', fade: 0.15 },
    { from: 'idle', to: 'walk', fade: 0.12 }, { from: 'turn_l', to: 'walk', fade: 0.12 }, { from: 'turn_r', to: 'walk', fade: 0.12 },
    { from: 'walk', to: 'run', fade: 0.2 }, { from: 'walk', to: 'flee', fade: 0.18 }, { from: 'run', to: 'flee', fade: 0.18 }, { from: 'flee', to: 'run', fade: 0.3 },
    { from: 'run', to: 'brake', fade: 0.1 }, { from: 'walk', to: 'brake', fade: 0.12 }, { from: 'flee', to: 'brake', fade: 0.12 },
    { from: 'brake', to: 'walk', fade: 0.15 }, { from: 'brake', to: 'idle', fade: 0.2 },
    { from: 'idle', to: 'look', fade: 0.25 }, { from: 'look', to: 'idle', fade: 0.25 },
    { from: 'idle', to: 'reach', fade: 0.08 }, { from: 'turn_l', to: 'reach', fade: 0.1 }, { from: 'turn_r', to: 'reach', fade: 0.1 }, { from: 'brake', to: 'reach', fade: 0.12 },
    { from: 'reach', to: 'mend', fade: 0.02 }, { from: 'reach', to: 'idle', fade: 0.3 }, { from: 'mend', to: 'idle', fade: 0.35 },
    { from: 'reach', to: 'flinch', fade: 0.03 }, { from: 'mend', to: 'flinch', fade: 0.03 }, { from: 'flinch', to: 'idle', fade: 0.2 },
    { from: '*', to: 'die_front', fade: 0.1 }, { from: '*', to: 'die_back', fade: 0.1 },
  ],
}
export const TENDER: AnimGraph = compile(TENDER_DEF)
export const TENDER_CLIPS = ['climb_out', 'idle', 'look', 'reach', 'mend', 'flinch', 'die_front', 'die_back', 'hit_front', 'hit_back'] as const
export const TENDER_GAITS = ['walk', 'run', 'flee', 'brake', 'turn_l', 'turn_r'] as const
