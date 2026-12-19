// AS3 (plan "Animation state graphs", docs/arcade/of-fire-and-fang.md): the Menagerie's buttons go through the shared
// animation graph (animGraph.ts). A button is a request for a state; the body plays only legal edges on the way there
// (bear Stand up -> Gallop: stand up, drop, stand, gallop; Lie -> Run: get up first; Feed / Graze -> a gait: rise /
// head up first; dead stays dead until Stand). The page lights the button of the state asked for (the target).
//
// The driver is the only thing that talks to the body, through GraphActor (menagerieScene.ts adapts the procedural
// beasts and the GLB characters; the tests use a recording fake).

import { AnimFsm, MODE_HOLD, MODE_LOOP, PENDING_VIA, VIA_FALLBACK_S, bodyGraphDef, compile, type AnimGraph, type GraphKind } from './animGraph'

/** What the driver asks of a body. */
export interface GraphActor {
  /** move on this gait (a loop) */
  gait(name: string): void
  /** stand still on the rest pose (idle / stand) */
  rest(): void
  /** play a clip / action; resolves when it ends ('done', 'interrupted', 'refused') */
  play(clip: string): Promise<string>
  /** a via clip this body lacks (AS5 not landed): its stand-in (a beast: the library's posture fade) */
  fallback(clip: string): void
  /** a held loop state (feed, sleep, the drag ...): plays its clip round and round until the next request; resolves
   *  'done' when the first round ends. Absent: the driver plays it again each time it ends. */
  loop?(clip: string): Promise<string>
}

/** Which graph a Menagerie creature walks on: Of Fire and Fang's GLB people, vampire and deer, and every procedural
 *  beast; null for the rest (they keep playing their buttons directly). */
export function graphKind(c: { model?: string; vehicle?: string; species?: string }): GraphKind | null {
  if (c.vehicle) return null
  if (!c.model) return c.species === 'human' ? null : 'beast'
  if (c.model === 'fang-vampire') return 'vampire'
  if (c.model === 'red-deer' || c.model === 'red-deer-hind') return 'deer'
  if (c.model.startsWith('fang-')) return 'human'
  return null
}

const compiled = new Map<string, AnimGraph>()
/** The graph for one body (compiled once per kind and clip set). */
export function graphFor(kind: GraphKind, gaits: readonly string[], actions: readonly string[]): AnimGraph {
  const key = `${kind}|${gaits.join(',')}|${actions.join(',')}`
  let g = compiled.get(key)
  if (!g) {
    const has = new Set([...gaits, ...actions, 'idle', 'stand'])
    g = compile(bodyGraphDef(kind, (c) => has.has(c), gaits, actions))
    compiled.set(key, g)
  }
  return g
}

/** Verbs a graph body still plays directly (layers: not states). */
export const DIRECT_VERBS: readonly string[] = ['burn']

/** Feedback 2026-12-19 (c11f1f2e, ce5f1713): a state the owner asks for by button stays until another button. Every
 *  loop and posture state holds; only the one-shots end on their own (attack, hit, drop, die: once-states; and these
 *  loop states, which play once and go back to rest). */
export const ONE_SHOT_LOOPS: readonly string[] = ['hide-cover']

/** A route cut short (step 6 review: Drag body -> Kneel to feed let go, stood up out of the crouch and knelt again):
 *  in state `from`, `at` to `until` s into it, a request headed for `to` (or for its kneel, `x~to`) goes straight
 *  there, the body fading from where it is into `to`'s clip. The shared graph (animGraph.ts) is left as it is. */
export type Cut = { from: string; to: string; at: number; until: number }

export class GraphDriver {
  readonly fsm: AnimFsm
  readonly g: AnimGraph
  /** the rest state (idle / stand): the Stand still button, and Stand after death */
  readonly rest: number
  private readonly gaits: Set<string>
  private readonly has: (clip: string) => boolean
  private enteredAt = 0
  private done = true // at rest from the start
  private doneAt = Infinity
  private token = 0
  private pending: { target: number; resolve: (r: string) => void } | null = null
  /** called with each state entered (the scene emits; tests record the route) */
  onEnter: (name: string) => void = () => {}
  /** Routes cut short (Cut); onCut is called just before the cut's state is entered. */
  cuts: Cut[] = []
  onCut: (from: string, to: string) => void = () => {}

  constructor(g: AnimGraph, private readonly actor: GraphActor, gaits: readonly string[], has: (clip: string) => boolean,
    private readonly fallbackS: Readonly<Record<string, number>> = VIA_FALLBACK_S) {
    this.g = g
    this.fsm = new AnimFsm(g)
    this.rest = g.entry
    this.gaits = new Set(gaits)
    this.has = has
  }

  /** The state a button asks for: 'still' is the rest state; a transition clip's button (AS5 review: Drop to all
   *  fours, Get up (roll), Graze head up ...) is its via state, reached through the state it leaves (-1: none). */
  stateOf(verb: string): number {
    const g = this.g
    if (verb === 'still') return this.rest
    if (verb in g.ids && !verb.includes('~')) return g.ids[verb]
    if (PENDING_VIA.includes(verb)) for (let s = 0; s < g.n; s++) if (g.names[s].includes('~') && g.clips[g.clip[s]] === verb) return s
    return -1
  }

  /** Whether a button verb goes through this graph. */
  routes(verb: string): boolean { return this.stateOf(verb) >= 0 }

  get dead(): boolean { return !!(this.g.terminal[this.fsm.s] || this.g.terminal[this.fsm.target]) }
  /** The state asked for (the lit button). */
  get target(): string { return this.g.names[this.fsm.target] }
  get state(): string { return this.g.names[this.fsm.s] }
  isGait(name: string): boolean { return this.gaits.has(name) }

  /** A button: the graph routes there. Resolves 'done' once the state is reached (an action: its clip ended),
   *  'interrupted' when another button comes first, 'refused' when dead (only Stand / Stand still brings it back; Die
   *  is never refused: a death never waits, from any state, and on a body already dead it is a no-op). */
  request(verb: string, now: number): Promise<string> {
    const id = this.stateOf(verb)
    if (id < 0) return Promise.resolve('refused')
    if (this.dead) {
      if (this.g.terminal[id]) return Promise.resolve('done') // Die on a body already dead: it stays dead (never refused)
      if (id !== this.rest) return Promise.resolve('refused')
      this.revive(now)
      return Promise.resolve('done')
    }
    this.settle('interrupted')
    this.fsm.request(id, now)
    const p = new Promise<string>((resolve) => { this.pending = { target: id, resolve } })
    this.step(now)
    return p
  }

  /** A new life at rest (Stand after death): no transition. */
  revive(now: number) {
    this.settle('interrupted')
    this.fsm.snap(this.rest, now)
    this.enter(this.rest, now)
  }

  /** The body was moved off the graph (a direct verb): the FSM takes `state` with no clip. */
  quiet(state: string, now: number) {
    this.settle('interrupted')
    this.fsm.snap(this.g.ids[state] ?? this.rest, now)
    this.token++
    this.done = true
  }

  /** Per frame (seconds, any clock). */
  step(now: number) {
    const g = this.g, f = this.fsm
    if (!this.done && now >= this.doneAt) this.done = true
    const s = f.s
    if (s === f.target && this.done) {
      if (this.pending?.target === s) this.settle('done')
      // a one-shot plays once and goes back to rest when that is one legal step (a via in between is fine); a loop
      // state holds until another button (feed, sleep, the drag: never cycling back to rest and in again)
      if (!g.ret[s] && !g.terminal[s] && g.mode[s] !== MODE_HOLD && s !== this.rest && !this.gaits.has(g.names[s])) {
        if (g.names[s].includes('~')) f.request(g.ids[g.names[s].split('~')[1]], now) // a transition's button: on to where it leads
        else if (this.holds(s)) { if (!this.actor.loop) this.enter(s, now, true) } // the body loops it itself
        else if (this.backsOff(s)) f.request(this.rest, now)
      }
    }
    if (this.cuts.length && this.cutShort(now)) return
    const e1 = g.ex1[f.s]
    const clipT = this.done && e1 === e1 ? e1 : now - this.enteredAt
    f.step(now, clipT, this.done)
    if (f.changed) this.enter(f.s, now)
  }

  /** A cut whose window is open now: the FSM snaps to its state (no route in between). */
  private cutShort(now: number): boolean {
    const g = this.g, f = this.fsm, from = g.names[f.s], into = now - this.enteredAt, aim = g.names[f.target]
    for (const c of this.cuts) {
      if (c.from !== from || into < c.at || into > c.until || (aim !== c.to && !aim.endsWith('~' + c.to))) continue
      const id = g.ids[c.to], p = this.pending
      if (id === undefined) continue
      f.snap(id, now)
      this.onCut(from, c.to)
      this.enter(id, now)
      if (p && (p.target === id || g.names[p.target].endsWith('~' + c.to))) this.settle('done')
      return true
    }
    return false
  }

  /** A held loop state: stays until another button (feedback 2026-12-19). */
  holds(s: number): boolean {
    const g = this.g
    return g.mode[s] === MODE_LOOP && s !== this.rest && !this.gaits.has(g.names[s]) && !g.names[s].includes('~') && !ONE_SHOT_LOOPS.includes(g.names[s])
  }

  /** True when the route from s to rest passes only via states (s returns to rest by itself). */
  private backsOff(s: number): boolean {
    const g = this.g, n = g.n
    let k = g.next[s * n + this.rest]
    for (let i = 0; k >= 0 && k !== this.rest && i < n; i++) {
      if (!g.names[k].includes('~')) return false
      k = g.next[k * n + this.rest]
    }
    return k === this.rest
  }

  private settle(r: string) {
    const p = this.pending
    this.pending = null
    p?.resolve(r)
  }

  private enter(s: number, now: number, again = false) {
    const g = this.g
    const name = g.names[s], clip = g.clips[g.clip[s]]
    const token = ++this.token
    this.enteredAt = now
    this.done = false
    this.doneAt = Infinity
    const finish = () => { if (token === this.token) this.done = true }
    if (name.includes('~') && !this.has(clip)) { // a transition clip not made yet: its stand-in for its time
      this.actor.fallback(clip)
      this.doneAt = now + (this.fallbackS[clip] ?? 0)
    } else if (this.gaits.has(name)) { this.actor.gait(name); this.done = true }
    else if (s === this.rest) { this.actor.rest(); this.done = true }
    else if (g.mode[s] === MODE_HOLD) { void this.actor.play(clip); this.done = true }
    else if (this.actor.loop && this.holds(s)) void this.actor.loop(clip).then(finish)
    else void this.actor.play(clip).then(finish)
    if (!again) this.onEnter(name)
  }
}
