// Animation state graphs (plan "Animation state graphs: only natural transitions", docs/arcade/of-fire-and-fang.md;
// cto AG1-AG7, docs/tech/of-fire-and-fang.md). Owner 2026-12-19: "every character needs a finite state machine that
// ensures that we only allow state transitions that are valid". A jump the graph does not allow is routed through
// valid in-between states (rear -> drop to all fours -> run; lying -> get up -> run; dead stays dead).
//
// Shared module: the original is matchmaker-frontend/src/pages/animGraph.ts, arcade-frontend/src/art/animGraph.ts is a
// byte-identical copy (scripts/tests/test_shared_art.sh; deploy.sh runs it). Pure data + a tiny runner, no three.js.
//
// - A graph: states (name, clip, loop / once / hold, an optional exit window [t0, t1] in clip seconds where leaving
//   looks natural, `ret`: a once-state that hands back to where it came from, e.g. hit), edges (from -> to, a `fade`
//   in seconds, or `via` a transition clip of `t` seconds; from "*" = every state that is not terminal), `terminal`
//   states (die) and the `entry` state.
// - compile(): once per graph at module load (AG3): state ids, an all-pairs next-hop table (Int8Array n x n, shortest
//   path by summed edge time); throws on an edge out of a terminal state, an unknown name or a state the entry can't
//   reach. A `via` edge becomes a hidden once-state "<from>~<to>" playing the via clip.
// - AnimFsm, one per actor: a few numbers. request(target) sets the goal; step(now, clipT, clipDone) returns the clip
//   id to play; snap(state) jumps with no transition (first sight, re-seen after fog, respawn). Zero allocation (AG2).
// - Gameplay stays on the server (AG7): a route owed while the server already moves (`urgent`) plays at up to
//   COMPRESS x rate and is cut by a CUT_FADE s fade once it would hold the body CUT_S x the time factor; a death never
//   waits.
// - K1 (AG4): observe() takes this viewer's rows only; first sight, a uid absent from a received view, a ghost row
//   replaced by a live one and a dead -> alive row snap (nothing shows a turn the viewer did not see); a ghost freezes.

export type AnimMode = 'loop' | 'once' | 'hold'
export interface AnimStateDef { name: string; clip?: string; mode?: AnimMode; exit?: [number, number]; ret?: boolean }
export interface AnimEdgeDef { from: string; to: string; fade?: number; via?: string; t?: number }
export interface AnimGraphDef { name: string; entry: string; states: AnimStateDef[]; edges: AnimEdgeDef[]; terminal?: string[] }

/** A compiled graph: ints and typed arrays only (the frame reads nothing else). */
export interface AnimGraph {
  name: string
  n: number
  entry: number
  names: string[]
  ids: Record<string, number>
  /** clip names, indexed by clip id (state.clip, or the state's name) */
  clips: string[]
  /** state -> clip id */
  clip: Int8Array
  /** state -> MODE_LOOP / MODE_ONCE / MODE_HOLD */
  mode: Uint8Array
  ret: Uint8Array
  terminal: Uint8Array
  /** exit window [ex0, ex1] in clip seconds; NaN: leave at once */
  ex0: Float32Array
  ex1: Float32Array
  /** next[i * n + j]: the next state on the shortest legal route i -> j (-1: none, j itself when i === j) */
  next: Int8Array
  /** fade[i * n + j]: the crossfade of the direct edge i -> j (NaN: no edge) */
  fade: Float32Array
  /** cost[i * n + j]: the route's summed edge time (Infinity: none) */
  cost: Float64Array
}

export const MODE_LOOP = 0, MODE_ONCE = 1, MODE_HOLD = 2
export const MAX_STATES = 64
/** AG7: a route owed while the server already moves plays at up to this rate ... */
export const COMPRESS = 2.5
/** ... and is cut once it would hold the body longer than this (seconds x the time factor) ... */
export const CUT_S = 0.4
/** ... by a fade of this length (also a death's fade when no direct edge exists). */
export const CUT_FADE = 0.15
/** An edge's default crossfade, and a `via` clip's default length (route cost) when the data gives none. */
export const DEFAULT_FADE = 0.25
export const DEFAULT_VIA_S = 1

/** Builds a graph's tables once (AG3). Throws on bad data: an edge out of a terminal, an unreachable state. */
export function compile(def: AnimGraphDef): AnimGraph {
  const states: AnimStateDef[] = def.states.slice()
  const ids: Record<string, number> = {}
  states.forEach((s, i) => {
    if (s.name in ids) throw new Error(`${def.name}: state ${s.name} twice`)
    ids[s.name] = i
  })
  const id = (name: string) => {
    if (!(name in ids)) throw new Error(`${def.name}: unknown state ${name}`)
    return ids[name]
  }
  const terminal = new Set((def.terminal ?? []).map(id))
  // `via` edges become hidden once-states; "*" edges expand to every non-terminal state (after the via states exist)
  const plain: { from: number; to: number; fade: number; cost: number }[] = []
  const star: AnimEdgeDef[] = []
  for (const e of def.edges) {
    if (e.from === '*') { star.push(e); continue }
    const from = id(e.from), to = id(e.to)
    if (terminal.has(from)) throw new Error(`${def.name}: edge out of terminal state ${e.from}`)
    const fade = e.fade ?? DEFAULT_FADE
    if (e.via) {
      const name = `${e.from}~${e.to}`
      ids[name] = states.length
      states.push({ name, clip: e.via, mode: 'once' })
      plain.push({ from, to: ids[name], fade, cost: fade }, { from: ids[name], to, fade, cost: fade + (e.t ?? DEFAULT_VIA_S) })
    } else plain.push({ from, to, fade, cost: fade })
  }
  for (const e of star) {
    const to = id(e.to)
    for (let i = 0; i < states.length; i++) if (!terminal.has(i) && i !== to) plain.push({ from: i, to, fade: e.fade ?? DEFAULT_FADE, cost: e.fade ?? DEFAULT_FADE })
  }
  const n = states.length
  if (n > MAX_STATES) throw new Error(`${def.name}: ${n} states (max ${MAX_STATES})`)
  const clips: string[] = []
  const clip = new Int8Array(n), mode = new Uint8Array(n), ret = new Uint8Array(n), term = new Uint8Array(n)
  const ex0 = new Float32Array(n).fill(NaN), ex1 = new Float32Array(n).fill(NaN)
  states.forEach((s, i) => {
    const c = s.clip ?? s.name
    let k = clips.indexOf(c)
    if (k < 0) { k = clips.length; clips.push(c) }
    clip[i] = k
    mode[i] = s.mode === 'once' || s.ret ? MODE_ONCE : s.mode === 'hold' ? MODE_HOLD : MODE_LOOP
    ret[i] = s.ret ? 1 : 0
    term[i] = terminal.has(i) ? 1 : 0
    if (s.exit) { ex0[i] = s.exit[0]; ex1[i] = s.exit[1] }
  })
  // all pairs, shortest by summed edge time (Floyd-Warshall: n <= 64); a `ret` state (hit) is no stop on a route
  const cost = new Float64Array(n * n).fill(Infinity), next = new Int8Array(n * n).fill(-1), fade = new Float32Array(n * n).fill(NaN)
  for (let i = 0; i < n; i++) { cost[i * n + i] = 0; next[i * n + i] = i }
  for (const e of plain) {
    if (e.cost < cost[e.from * n + e.to]) { cost[e.from * n + e.to] = e.cost; next[e.from * n + e.to] = e.to; fade[e.from * n + e.to] = e.fade }
  }
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) {
    if (mode[k] === MODE_ONCE && ret[k]) break // a hit is never a way through (it is no shortcut out of a rear)
    const ik = cost[i * n + k]
    if (ik === Infinity) continue
    for (let j = 0; j < n; j++) {
      const c = ik + cost[k * n + j]
      if (c < cost[i * n + j]) { cost[i * n + j] = c; next[i * n + j] = next[i * n + k] }
    }
  }
  const entry = id(def.entry)
  for (let j = 0; j < n; j++) if (cost[entry * n + j] === Infinity) throw new Error(`${def.name}: state ${states[j].name} is unreachable from ${def.entry}`)
  return { name: def.name, n, entry, names: states.map((s) => s.name), ids, clips, clip, mode, ret, terminal: term, ex0, ex1, next, fade, cost }
}

/** The legal route from state a to b, by name (tests, the Menagerie's route display; allocates: not for the frame). */
export function route(g: AnimGraph, a: string, b: string): string[] {
  const out = [a]
  let s = g.ids[a]
  const t = g.ids[b]
  for (let i = 0; s !== t && i < g.n; i++) {
    s = g.next[s * g.n + t]
    if (s < 0) return []
    out.push(g.names[s])
  }
  return out
}

/** Per model, once at load (AG3): each clip id's model clip name through the model's own fallback chain
 *  (clipOrFallback / soldierClip), null where the model has nothing. */
export function resolveClips(g: AnimGraph, pick: (name: string) => string | null): (string | null)[] {
  return g.clips.map(pick)
}

/** One actor's state machine: numbers only, no allocation in request / step / snap / observe (AG2). */
export class AnimFsm {
  /** the state playing */
  s: number
  /** the state the server's row asks for */
  target: number
  /** when the state playing was entered (caller's clock, seconds) */
  t0 = 0
  /** a `ret` state's way back: the state it interrupted, and the goal that state was heading for */
  back = -1
  backTarget = -1
  /** read after step(): the crossfade into the state step() just entered, and whether it changed */
  fade = 0
  changed = false
  /** read after step(): the playback rate multiplier (COMPRESS while an urgent route plays) */
  rate = 1
  /** the time factor (the match speed): scales CUT_S */
  tf = 1
  urgent = false
  urgentAt = 0
  /** K1: the last view sequence this actor's row came in (-1: never seen), and whether it was a ghost */
  seq = -1
  ghost = false
  readonly g: AnimGraph

  constructor(g: AnimGraph, state = g.entry) {
    this.g = g
    this.s = this.target = state
  }

  /** The clip id of the state playing. */
  get clip(): number { return this.g.clip[this.s] }

  /** Sets the goal. `urgent`: the server already moves the unit (AG7 compression and cut). A dead actor ignores it. */
  request(target: number, now: number, urgent = false): void {
    const g = this.g
    if (g.terminal[this.s]) return
    if (g.ret[target] && !g.ret[this.target]) this.backTarget = this.target
    if (target !== this.target) { this.target = target; this.urgentAt = now }
    else if (urgent && !this.urgent) this.urgentAt = now
    this.urgent = urgent
  }

  /** Jumps to `state` with no transition (first sight, re-sight, respawn, the Menagerie's Stand). */
  snap(state: number, now: number): void {
    this.s = this.target = state
    this.t0 = now
    this.back = this.backTarget = -1
    this.fade = 0
    this.changed = true
    this.urgent = false
    this.rate = 1
  }

  /** One frame: `clipT` the playing clip's time (seconds, loop-local), `clipDone` a once-clip has ended. Returns the clip
   *  id to play; `changed` / `fade` / `rate` say how. */
  step(now: number, clipT: number, clipDone: boolean): number {
    const g = this.g, n = g.n
    this.changed = false
    this.rate = 1
    let s = this.s
    if (g.terminal[s]) return g.clip[s]
    if (g.terminal[this.target]) { // a death never waits: straight in, the edge's fade or the cut fade
      const f = g.fade[s * n + this.target]
      this.go(this.target, now, f === f ? Math.min(f, CUT_FADE) : CUT_FADE)
      return g.clip[this.s]
    }
    if (g.ret[this.target] && s !== this.target) { // a hit interrupts at once (any alive state, a once-clip too)
      const f = g.fade[s * n + this.target]
      this.go(this.target, now, f === f ? f : CUT_FADE)
      return g.clip[this.s]
    }
    if (s === this.target) {
      if (!(g.ret[s] && clipDone)) return g.clip[s]
      // a hit hands back to the state it interrupted (never a shortcut: that state's route goes on from there)
      const b = this.back >= 0 ? this.back : g.entry
      this.target = this.backTarget >= 0 ? this.backTarget : b
      this.back = this.backTarget = -1
      const f = g.fade[b * n + s]
      this.go(b, now, f === f ? f : DEFAULT_FADE)
      if (b === this.target) this.urgent = false
      return g.clip[this.s]
    }
    const m = g.mode[s]
    const e0 = g.ex0[s]
    const free = m === MODE_ONCE ? clipDone : e0 === e0 ? clipT >= e0 && clipT <= g.ex1[s] : true
    if (this.urgent) {
      if (now - this.urgentAt > CUT_S * this.tf) { this.go(this.target, now, CUT_FADE); return g.clip[this.s] } // cut
      this.rate = COMPRESS
    }
    if (!free) return g.clip[s]
    const nx = g.next[s * n + this.target]
    if (nx < 0) { this.go(this.target, now, CUT_FADE); return g.clip[this.s] } // no route (bad data): never stuck
    this.go(nx, now, g.fade[s * n + nx])
    if (this.urgent) this.rate = COMPRESS
    return g.clip[this.s]
  }

  /** K1 (AG4): this viewer's row for the actor in view `seq` (a ghost / last-seen row: `ghost`). Returns true when it
   *  snapped (first sight, absent from a received view, ghost -> live, dead -> alive); a ghost freezes the FSM (the
   *  caller does not step it). Otherwise it requests `state`. */
  observe(seq: number, ghost: boolean, state: number, now: number, urgent = false): boolean {
    const g = this.g
    if (ghost) { this.ghost = true; this.seq = seq; return false }
    const resight = this.seq < 0 || seq !== this.seq + 1 || this.ghost || (g.terminal[this.s] === 1 && g.terminal[state] === 0)
    this.seq = seq
    this.ghost = false
    if (resight) { this.snap(state, now); return true }
    this.request(state, now, urgent)
    return false
  }

  /** Off screen or out of sight (F1): not stepped; the next observe() snaps. */
  forget(): void { this.seq = -1 }

  private go(state: number, now: number, fade: number): void {
    if (this.g.ret[state] && !this.g.ret[this.s]) this.back = this.s
    this.s = state
    this.t0 = now
    this.fade = fade
    this.changed = true
    if (state === this.target) this.urgent = false
  }
}

// ---- Graph data per character kind (AS3; plan Design 2, art brief docs/art/of-fire-and-fang.md "### AS transitions").
// Names are clip / library action names. A body keeps the states whose clip it has (`has`): the hero has no work clips,
// a spider no standup. Transition clips still being made (AS5) stay `via` edges: where a body lacks the clip, the caller
// plays its stand-in (a beast: the library's posture fade; T3-T6: a 0.3 s fade) for VIA_FALLBACK_S seconds.

/** The AS5 transition clips (T1-T6), the ways into and out of the tear and a repair: via names a body may not have. */
export const PENDING_VIA: readonly string[] = ['drop', 'getup', 'graze-up', 'feed-kneel', 'feed-rise', 'tear-in', 'tear-end', 'repair-in', 'repair-end', 'smith-in', 'smith-end']
/** A missing via clip's stand-in time (s): T1 drop and T2 getup hold the library's posture fade (the gait waits for
 *  it); T3-T6 are a plain fade into the next state. */
export const VIA_FALLBACK_S: Readonly<Record<string, number>> = { drop: 0.9, getup: 1.4, 'graze-up': 0, 'feed-kneel': 0, 'feed-rise': 0, 'tear-in': 0, 'tear-end': 0, 'repair-in': 0, 'repair-end': 0, 'smith-in': 0, 'smith-end': 0 }

/** Villager work loops (from and back to idle; repair is stepped into through repair-in, also from a gait, and steps back through repair-end, or walks straight off, and so is smith; fill / butcher leave at their rise, brief exit windows). */
export const WORK_CLIPS: readonly string[] = ['chop', 'mine', 'pick', 'build', 'fill', 'butcher', 'repair', 'smith']
export const CARRY_CLIPS: readonly string[] = ['carry_wood', 'carry_stone', 'carry_water', 'carry_berries', 'carry_meat']
const WORK_EXIT: Record<string, [number, number]> = { fill: [3.6, 3.9], butcher: [1.6, 1.83] }
/** The procedural beasts' resting postures (held until left). */
export const BEAST_POSTURES: readonly string[] = ['sit', 'lie', 'sleep', 'standup']

interface TrackLike { name: string; values: ArrayLike<number> & { fill(v: number): unknown }; clone(): TrackLike }
interface ClipLike { name: string; tracks: TrackLike[]; clone(): ClipLike }
/** The smith's way in and out, made once at load (they are not in the files): the repair's own steps with the hammer
 *  in the mallet's place, and the mallet hidden. Adds them to `clips` (three.js clips) where the body has a `smith`. */
export function smithWays<C extends ClipLike>(clips: C[]): C[] {
  const get = (n: string) => clips.find((c) => c.name === n)
  if (!get('smith') || get('smith-in')) return clips
  for (const way of ['in', 'end']) {
    const src = get(`repair-${way}`)
    if (!src) continue
    const c = src.clone() as C
    c.name = `smith-${way}`
    const size = c.tracks.find((t) => t.name.endsWith('prop_mallet.scale'))
    for (const t of c.tracks) t.name = t.name.replace('prop_mallet.', 'prop_hammer.')
    if (size) { const away = size.clone(); away.name = away.name.replace('prop_hammer.', 'prop_mallet.'); away.values.fill(0); c.tracks.push(away) }
    clips.push(c)
  }
  return clips
}

const two = (a: string, b: string, fade?: number): AnimEdgeDef[] => [{ from: a, to: b, fade }, { from: b, to: a, fade }]

/** Human base (hero, villagers, soldier per weapon under plain clip names): idle <-> walk <-> run, idle <-> run; work
 *  and carry from / back to idle (carry also <-> walk); attack and shoot (the soldier's bow) from idle; sword guard <-> idle, guard -> attack; hit
 *  hands back; any alive -> die (terminal). */
function humanBase(): AnimGraphDef {
  const states: AnimStateDef[] = [{ name: 'idle' }, { name: 'walk' }, { name: 'run' },
    ...WORK_CLIPS.map((w) => ({ name: w, exit: WORK_EXIT[w] })), ...CARRY_CLIPS.map((c) => ({ name: c })),
    { name: 'attack', mode: 'once' as const }, { name: 'shoot', mode: 'once' as const }, { name: 'guard' }, { name: 'hit', ret: true }, { name: 'die', mode: 'once' as const }]
  const edges: AnimEdgeDef[] = [...two('idle', 'walk'), ...two('walk', 'run'), ...two('idle', 'run'),
    ...WORK_CLIPS.filter((w) => w !== 'repair' && w !== 'smith').flatMap((w) => two('idle', w, w === 'butcher' ? 0.35 : undefined)),
    ...['idle', 'walk', 'run'].map((from) => ({ from, to: 'repair', via: 'repair-in', t: 0.3, fade: 0.15 })),
    // t under the clip's 0.47 s: the way to idle must stay shorter than repair -> walk -> idle
    { from: 'repair', to: 'idle', via: 'repair-end', t: 0.1, fade: 0.15 }, { from: 'repair', to: 'walk', fade: 0.2 }, { from: 'repair', to: 'run', fade: 0.2 },
    // the smith's work: the same way in and out with the hammer in hand (smithWays below)
    ...['idle', 'walk', 'run'].map((from) => ({ from, to: 'smith', via: 'smith-in', t: 0.3, fade: 0.2 })),
    { from: 'smith', to: 'idle', via: 'smith-end', t: 0.1, fade: 0.15 }, { from: 'smith', to: 'walk', fade: 0.2 }, { from: 'smith', to: 'run', fade: 0.2 },
    ...CARRY_CLIPS.flatMap((c) => [...two('idle', c), ...two('walk', c)]),
    { from: 'idle', to: 'attack', fade: 0.3 }, { from: 'attack', to: 'idle' }, { from: 'idle', to: 'shoot', fade: 0.3 }, { from: 'shoot', to: 'idle' },
    ...two('idle', 'guard'), { from: 'guard', to: 'attack', fade: 0.15 },
    { from: '*', to: 'hit', fade: 0.1 }, { from: 'hit', to: 'idle' }, { from: '*', to: 'die', fade: 0.15 }]
  return { name: 'human', entry: 'idle', states, edges, terminal: ['die'] }
}

/** The N15 wing clips (S3, L7+; Of Fire and Fang W4): strike and sweep from idle or a gait and back to idle; the guard
 *  turns the left or right wing over the back and hands back (like hit). Until W3b lands them the game plays its
 *  CLIP_FALLBACK stand-ins. */
export const WING_CLIPS: readonly string[] = ['wing-strike', 'wing-sweep', 'wing-guard-L', 'wing-guard-R']

/** Vampire = human base plus: idle -> lie-down -> sleep -> get-up -> idle (lie-down cut short -> get-up); feed (and the
 *  ritual: the game plays feed until its own clip lands) kneel / rise through T3 / T4; drag -> hold -> release -> idle (never
 *  drag -> run: let go first); cover from / to idle; tear (a gate or brazier): stepped into from idle or a gait
 *  (tear-in), out to idle as it gives (tear-end), broken off straight into a gait, a hit or a death; the wing clips. */
function vampireDef(): AnimGraphDef {
  const b = humanBase()
  return { name: 'vampire', entry: 'idle', terminal: ['die'],
    states: [...b.states, { name: 'lie-down', mode: 'once' }, { name: 'sleep' }, { name: 'get-up', mode: 'once' },
      { name: 'feed' }, { name: 'ritual' }, { name: 'hide-drag' }, { name: 'hide-drag-hold' },
      { name: 'hide-release', mode: 'once' }, { name: 'hide-cover' }, { name: 'tear' },
      { name: 'wing-strike', mode: 'once' }, { name: 'wing-sweep', mode: 'once' },
      { name: 'wing-guard-L', mode: 'once', ret: true }, { name: 'wing-guard-R', mode: 'once', ret: true }],
    edges: [...b.edges, { from: 'idle', to: 'lie-down' }, { from: 'lie-down', to: 'sleep' }, { from: 'lie-down', to: 'get-up' },
      { from: 'sleep', to: 'get-up' }, { from: 'get-up', to: 'idle' },
      ...['feed', 'ritual'].flatMap((f) => [{ from: 'idle', to: f, via: 'feed-kneel', t: 0.7, fade: 0.3 }, { from: f, to: 'idle', via: 'feed-rise', t: 0.8, fade: 0.3 }]),
      { from: 'idle', to: 'hide-drag' }, ...two('hide-drag', 'hide-drag-hold'), { from: 'hide-drag', to: 'hide-release' },
      { from: 'hide-drag-hold', to: 'hide-release' }, { from: 'hide-release', to: 'idle' }, ...two('idle', 'hide-cover'),
      ...['idle', 'walk', 'run'].map((from) => ({ from, to: 'tear', via: 'tear-in', t: 0.3, fade: 0.15 })),
      // t under the clip's 0.6 s: the way to idle must stay shorter than tear -> walk -> idle
      { from: 'tear', to: 'idle', via: 'tear-end', t: 0.1, fade: 0.15 }, { from: 'tear', to: 'walk', fade: 0.2 }, { from: 'tear', to: 'run', fade: 0.2 },
      ...['wing-strike', 'wing-sweep'].flatMap((w) => [...['idle', 'walk', 'run'].map((from) => ({ from, to: w, fade: 0.15 })), { from: w, to: 'idle' }]),
      ...['wing-guard-L', 'wing-guard-R'].flatMap((w) => [{ from: '*', to: w, fade: 0.1 }, { from: w, to: 'idle' }])] }
}

/** Red deer (stag, hind): idle <-> walk <-> run <-> gallop, idle -> gallop (a bolt); graze <-> idle, the head comes up
 *  (T6 graze-up) before any gait; attack from / to idle; hit; die terminal. */
function deerDef(): AnimGraphDef {
  return { name: 'deer', entry: 'idle', terminal: ['die'],
    states: [{ name: 'idle' }, { name: 'walk' }, { name: 'run' }, { name: 'gallop' }, { name: 'graze' },
      { name: 'attack', mode: 'once' }, { name: 'hit', ret: true }, { name: 'die', mode: 'once' }],
    edges: [...two('idle', 'walk'), ...two('walk', 'run'), ...two('run', 'gallop'), { from: 'idle', to: 'gallop', fade: 0.2 },
      { from: 'idle', to: 'graze', fade: 0.4 }, { from: 'graze', to: 'idle', via: 'graze-up', t: 0.6, fade: 0.15 },
      { from: 'idle', to: 'attack', fade: 0.2 }, { from: 'attack', to: 'idle' },
      { from: '*', to: 'hit', fade: 0.1 }, { from: 'hit', to: 'idle' }, { from: '*', to: 'die', fade: 0.15 }] }
}

/** A procedural-animals beast (any species, keyed on the library's names): stand <-> first gait, up and down the gait
 *  ladder in the library's order, stand -> fastest gait (a bolt); sit <-> stand, stand -> lie (the library's lie-down
 *  fade), sit -> lie, lie <-> sleep, lie -> T2 getup -> stand (every way up from lying: never lie -> sit or a gait); standup (rear) only from stand and
 *  back through T1 drop; every other action from / to stand; hit hands back; any alive -> death (terminal). */
export function beastGraphDef(gaits: readonly string[], actions: readonly string[]): AnimGraphDef {
  const has = new Set(actions)
  const postures = BEAST_POSTURES.filter((p) => has.has(p))
  const shots = actions.filter((a) => !['idle', 'stand', 'hit', 'death', ...BEAST_POSTURES, ...PENDING_VIA].includes(a)) // a transition is no state
  const states: AnimStateDef[] = [{ name: 'stand' }, ...gaits.map((g) => ({ name: g })), ...postures.map((p) => ({ name: p, mode: 'hold' as const })),
    ...shots.map((s) => ({ name: s, mode: 'once' as const })), ...(has.has('hit') ? [{ name: 'hit', ret: true }] : []), { name: 'death', mode: 'once' }]
  const edges: AnimEdgeDef[] = []
  gaits.forEach((g, i) => edges.push(...two(i ? gaits[i - 1] : 'stand', g)))
  if (gaits.length > 1) edges.push({ from: 'stand', to: gaits[gaits.length - 1], fade: 0.2 })
  if (has.has('sit')) edges.push(...two('stand', 'sit', 0.6))
  if (has.has('lie')) {
    edges.push({ from: 'stand', to: 'lie' }, { from: 'lie', to: 'stand', via: 'getup', t: VIA_FALLBACK_S.getup, fade: 0.3 })
    if (has.has('sit')) edges.push({ from: 'sit', to: 'lie' }) // never lie -> sit: every way up from lying is T2 getup
    if (has.has('sleep')) edges.push(...two('lie', 'sleep', 0.3))
  }
  if (has.has('standup')) edges.push({ from: 'stand', to: 'standup' }, { from: 'standup', to: 'stand', via: 'drop', t: VIA_FALLBACK_S.drop, fade: 0.2 })
  for (const s of shots) edges.push(...two('stand', s))
  if (has.has('hit')) edges.push({ from: '*', to: 'hit', fade: 0.1 }, { from: 'hit', to: 'stand' })
  edges.push({ from: '*', to: 'death', fade: 0.15 })
  return { name: 'beast', entry: 'stand', states, edges, terminal: ['death'] }
}

export type GraphKind = 'human' | 'vampire' | 'deer' | 'beast'
const KIND_DEFS: Record<Exclude<GraphKind, 'beast'>, AnimGraphDef> = { human: humanBase(), vampire: vampireDef(), deer: deerDef() }

/** A kind's graph cut to what one body has: states whose clip it lacks go with their edges (the entry always stays; a
 *  via clip it lacks stays: the caller's stand-in plays). */
export function bodyGraphDef(kind: GraphKind, has: (clip: string) => boolean, gaits: readonly string[] = [], actions: readonly string[] = []): AnimGraphDef {
  const def = kind === 'beast' ? beastGraphDef(gaits, actions) : KIND_DEFS[kind]
  const keep = new Set(def.states.filter((s) => s.name === def.entry || has(s.clip ?? s.name)).map((s) => s.name))
  return { ...def, name: `${def.name}`, states: def.states.filter((s) => keep.has(s.name)),
    edges: def.edges.filter((e) => (e.from === '*' || keep.has(e.from)) && keep.has(e.to)),
    terminal: (def.terminal ?? []).filter((t) => keep.has(t)) }
}
