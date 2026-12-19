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
  // all pairs, shortest by summed edge time (Floyd-Warshall: n <= 64)
  const cost = new Float64Array(n * n).fill(Infinity), next = new Int8Array(n * n).fill(-1), fade = new Float32Array(n * n).fill(NaN)
  for (let i = 0; i < n; i++) { cost[i * n + i] = 0; next[i * n + i] = i }
  for (const e of plain) {
    if (e.cost < cost[e.from * n + e.to]) { cost[e.from * n + e.to] = e.cost; next[e.from * n + e.to] = e.to; fade[e.from * n + e.to] = e.fade }
  }
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) {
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
