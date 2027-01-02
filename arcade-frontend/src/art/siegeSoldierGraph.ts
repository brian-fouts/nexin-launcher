// Nexin Siege: the soldier's animation state graphs (docs/art/nexin-siege.md "Movement"; docs/art/README.md "Animation
// state graphs"). Two graphs on the shared runner (animGraph.ts): the legs and body, and the arms over them, so a shot,
// a reload, a throw, healing or a hit plays over moving legs. Die leaves to nothing. States whose art isn't made yet
// (climb in, sit at a gun) are added with their step.
import { compile, type AnimGraph, type AnimGraphDef } from './animGraph'

/** Legs and body. `brake`, `reverse` and `turn` are their own states: each has its own steps and lean (SoldierMotion). */
export const BODY_DEF: AnimGraphDef = {
  name: 'siege-body', entry: 'idle', terminal: ['die_back', 'die_front'],
  states: [
    { name: 'idle' }, { name: 'turn', clip: 'idle' },
    { name: 'move', clip: 'run_f' }, { name: 'sprint' },
    { name: 'brake', clip: 'walk_f' }, { name: 'reverse', clip: 'run_f' },
    { name: 'strain', clip: 'idle' }, { name: 'kneel' },
    { name: 'die_back', mode: 'once' }, { name: 'die_front', mode: 'once' },
  ],
  edges: [
    { from: 'idle', to: 'turn', fade: 0.1 }, { from: 'turn', to: 'idle', fade: 0.1 },
    { from: 'idle', to: 'move', fade: 0.12 }, { from: 'turn', to: 'move', fade: 0.12 },
    { from: 'move', to: 'brake', fade: 0.1 }, { from: 'brake', to: 'move', fade: 0.1 },
    { from: 'brake', to: 'idle', fade: 0.2 }, // a run ends in braking steps, never straight in a stand
    { from: 'move', to: 'reverse', fade: 0.05 }, { from: 'reverse', to: 'move', fade: 0.1 }, { from: 'reverse', to: 'brake', fade: 0.1 },
    { from: 'brake', to: 'reverse', fade: 0.05 },
    // too heavy to move: he heaves against it on the spot, and a man on one knee stands up before he goes
    { from: 'idle', to: 'strain', fade: 0.15 }, { from: 'strain', to: 'idle', fade: 0.25 }, { from: 'turn', to: 'strain', fade: 0.15 }, { from: 'brake', to: 'strain', fade: 0.2 }, { from: 'strain', to: 'move', fade: 0.2 },
    { from: 'idle', to: 'kneel', fade: 0.25 }, { from: 'kneel', to: 'idle', fade: 0.15 },
    { from: 'move', to: 'sprint', fade: 0.15 }, { from: 'sprint', to: 'move', fade: 0.15 },
    { from: '*', to: 'die_back', fade: 0.1 }, { from: '*', to: 'die_front', fade: 0.1 },
  ],
}

/** Arms and gun: `aim` points at the cursor and may fire; `low` is the sprint's carry (no shooting). */
export const ARMS_DEF: AnimGraphDef = {
  name: 'siege-arms', entry: 'aim', terminal: ['limp'],
  states: [
    { name: 'aim' }, { name: 'fire' }, { name: 'low' }, { name: 'reload', mode: 'once' }, { name: 'throw', mode: 'once' }, { name: 'knife', mode: 'once', clip: 'idle' }, { name: 'heal', clip: 'idle' }, { name: 'hit', ret: true }, { name: 'limp', mode: 'hold' },
    { name: 'recharge', clip: 'idle' }, // an energy gun charges from his belt: no magazine, and a sprint or another gun ends it
  ],
  edges: [
    { from: 'aim', to: 'fire', fade: 0.03 }, { from: 'fire', to: 'aim', fade: 0.1 },
    { from: 'aim', to: 'low', fade: 0.2 }, { from: 'low', to: 'aim', fade: 0.2 }, // the gun is up 0.2 s after a sprint
    { from: 'aim', to: 'reload', fade: 0.15 }, { from: 'reload', to: 'aim', fade: 0.2 },
    { from: 'aim', to: 'throw', fade: 0.05 }, { from: 'fire', to: 'throw', fade: 0.05 }, { from: 'throw', to: 'aim', fade: 0.15 },
    // one blow with the knife from whatever he does but a throw, then the gun again; a reload goes on after it
    { from: 'aim', to: 'knife', fade: 0.04 }, { from: 'fire', to: 'knife', fade: 0.04 }, { from: 'low', to: 'knife', fade: 0.06 }, { from: 'reload', to: 'knife', fade: 0.06 }, { from: 'recharge', to: 'knife', fade: 0.06 }, { from: 'heal', to: 'knife', fade: 0.08 }, { from: 'hit', to: 'knife', fade: 0.06 }, { from: 'knife', to: 'aim', fade: 0.16 },
    { from: 'aim', to: 'heal', fade: 0.18 }, { from: 'heal', to: 'aim', fade: 0.18 }, { from: 'hit', to: 'heal', fade: 0.18 },
    { from: '*', to: 'hit', fade: 0.06 }, { from: 'hit', to: 'aim', fade: 0.15 }, { from: 'hit', to: 'fire', fade: 0.15 }, { from: 'hit', to: 'low', fade: 0.2 }, { from: 'hit', to: 'reload', fade: 0.15 },
    { from: 'aim', to: 'recharge', fade: 0.2 }, { from: 'recharge', to: 'aim', fade: 0.2 }, { from: 'recharge', to: 'low', fade: 0.2 }, { from: 'hit', to: 'recharge', fade: 0.15 },
    { from: '*', to: 'limp', fade: 0.1 },
  ],
}
export const BODY: AnimGraph = compile(BODY_DEF)
export const ARMS: AnimGraph = compile(ARMS_DEF)
/** The arms states in which the gun points at the cursor (check 5: whenever it can fire). */
export const POINTS: readonly string[] = ['aim', 'fire', 'hit']
/** Every clip soldier.glb must hold. */
export const CLIPS = ['idle', 'run_f', 'run_fr', 'run_r', 'run_b', 'run_bl', 'run_l', 'walk_f', 'walk_b', 'walk_l', 'walk_r', 'sprint', 'reload', 'hit', 'die_back', 'die_front', 'throw', 'kneel'] as const
