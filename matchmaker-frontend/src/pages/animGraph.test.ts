// AS1 (plan "Animation state graphs", docs/arcade/of-fire-and-fang.md; cto AG1-AG4, AG7): the shared module's
// compile checks, shortest legal routes, exit windows / once-clips, snap, the K1 sight rules, the server-moves cut
// rule, zero allocation and the budgets. The graphs here are test data shaped like the plan's; the real ones are AS3.
import { describe, expect, it } from 'vitest'
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from 'node:fs'
import {
  AnimFsm, COMPRESS, CUT_FADE, CUT_S, MAX_STATES, compile, resolveClips, route, type AnimGraph, type AnimGraphDef,
} from './animGraph'

const QUAD: AnimGraphDef = {
  name: 'quadruped', entry: 'stand', terminal: ['death'],
  states: [{ name: 'stand' }, { name: 'walk' }, { name: 'trot' }, { name: 'gallop' }, { name: 'standup' }, { name: 'sit' },
    { name: 'lie' }, { name: 'sleep' }, { name: 'eat', exit: [1.2, 1.5] }, { name: 'roar', mode: 'once' },
    { name: 'hit', ret: true }, { name: 'death', mode: 'hold' }],
  edges: [
    { from: 'stand', to: 'walk' }, { from: 'walk', to: 'stand' }, { from: 'walk', to: 'trot' }, { from: 'trot', to: 'walk' },
    { from: 'trot', to: 'gallop' }, { from: 'gallop', to: 'trot' }, { from: 'stand', to: 'gallop', fade: 0.3 },
    { from: 'stand', to: 'standup' }, { from: 'standup', to: 'stand', via: 'drop-to-fours', t: 0.8 },
    { from: 'stand', to: 'sit' }, { from: 'sit', to: 'stand' }, { from: 'sit', to: 'lie' }, { from: 'lie', to: 'sit' },
    { from: 'lie', to: 'sleep' }, { from: 'sleep', to: 'lie' }, { from: 'lie', to: 'stand', via: 'get-up', t: 1.5 },
    { from: 'stand', to: 'eat' }, { from: 'eat', to: 'stand' }, { from: 'stand', to: 'roar' }, { from: 'roar', to: 'stand' },
    { from: '*', to: 'hit', fade: 0.1 }, { from: '*', to: 'death', fade: 0.2 },
  ],
}
const VAMP: AnimGraphDef = {
  name: 'vampire', entry: 'idle', terminal: ['die'],
  states: [{ name: 'idle' }, { name: 'walk' }, { name: 'run' }, { name: 'lie-down', mode: 'once' }, { name: 'sleep' },
    { name: 'get-up', mode: 'once' }, { name: 'hit', ret: true }, { name: 'die', mode: 'hold' }],
  edges: [
    { from: 'idle', to: 'walk' }, { from: 'walk', to: 'idle' }, { from: 'walk', to: 'run' }, { from: 'run', to: 'walk' },
    { from: 'idle', to: 'run' }, { from: 'run', to: 'idle' }, { from: 'idle', to: 'lie-down' }, { from: 'lie-down', to: 'sleep' },
    { from: 'lie-down', to: 'get-up' }, { from: 'sleep', to: 'get-up' }, { from: 'get-up', to: 'idle' },
    { from: '*', to: 'hit', fade: 0.1 }, { from: '*', to: 'die', fade: 0.2 },
  ],
}
const quad = compile(QUAD), vamp = compile(VAMP)
const DUR: Record<string, number> = { 'drop-to-fours': 0.8, 'get-up': 1.5, 'lie-down': 2.7, roar: 1.2, hit: 0.5, eat: 2 }

/** Drives an FSM frame by frame (60 fps, clips 1 s unless DUR says) until it rests on its target; returns the states
 *  it played (consecutive repeats once) and the frame records of the changes. */
function drive(f: AnimFsm, frames = 600, t0 = 0, rate = false) {
  const g = f.g, seen = [g.names[f.s]], fades: number[] = [], rates: number[] = []
  let clipT = 0, now = t0
  for (let i = 0; i < frames; i++) {
    now += 1 / 60
    const d = DUR[g.clips[g.clip[f.s]]] ?? 1
    f.step(now, g.mode[f.s] === 0 ? clipT % d : clipT, clipT >= d)
    clipT += (1 / 60) * f.rate
    if (rate) rates.push(f.rate)
    if (f.changed) { clipT = 0; seen.push(g.names[f.s]); fades.push(f.fade) }
    if (f.s === f.target && !g.ret[f.s] && i > 2) break
  }
  return { seen, fades, rates, now }
}
const fsm = (g: AnimGraph, from: string) => new AnimFsm(g, g.ids[from])
const go = (g: AnimGraph, from: string, to: string, urgent = false) => {
  const f = fsm(g, from)
  f.request(g.ids[to], 0, urgent)
  return drive(f)
}

describe('compile (AS1, cto AG3)', () => {
  it('rejects an edge out of a terminal state, an unreachable state, an unknown name and more than 64 states', () => {
    expect(() => compile({ ...VAMP, edges: [...VAMP.edges, { from: 'die', to: 'idle' }] })).toThrow(/out of terminal state die/)
    expect(() => compile({ ...VAMP, states: [...VAMP.states, { name: 'fly' }] })).toThrow(/fly is unreachable from idle/)
    expect(() => compile({ ...VAMP, edges: [...VAMP.edges, { from: 'idle', to: 'swim' }] })).toThrow(/unknown state swim/)
    const big: AnimGraphDef = { name: 'big', entry: 's0', states: [], edges: [] }
    for (let i = 0; i <= MAX_STATES; i++) { big.states.push({ name: `s${i}` }); if (i) big.edges.push({ from: `s${i - 1}`, to: `s${i}` }) }
    expect(() => compile(big)).toThrow(/65 states/)
  })

  it('ints and typed arrays: clip ids per state, a via edge is a hidden once-state, "*" reaches every alive state', () => {
    expect(quad.next).toBeInstanceOf(Int8Array)
    expect(quad.names).toContain('standup~stand')
    expect(quad.clips[quad.clip[quad.ids['standup~stand']]]).toBe('drop-to-fours')
    expect(quad.mode[quad.ids['standup~stand']]).toBe(1)
    for (const s of quad.names) if (s !== 'death') expect(route(quad, s, 'death')).toEqual([s, 'death'])
    expect(route(quad, 'death', 'stand')).toEqual([]) // no way out of a terminal (only snap leaves)
  })

  it('next-hop: the shortest legal route (owner: no rear -> gallop, no lie -> gait)', () => {
    expect(route(quad, 'standup', 'gallop')).toEqual(['standup', 'standup~stand', 'stand', 'gallop'])
    expect(route(quad, 'sleep', 'walk')).toEqual(['sleep', 'lie', 'sit', 'stand', 'walk'])
    expect(route(compile({ ...QUAD, edges: QUAD.edges.filter((e) => !(e.from === 'sit' && e.to === 'stand')) }), 'sleep', 'walk')).toEqual(['sleep', 'lie', 'lie~stand', 'stand', 'walk'])
    expect(route(quad, 'gallop', 'stand')).toEqual(['gallop', 'trot', 'walk', 'stand'])
    expect(route(quad, 'sit', 'gallop')).toEqual(['sit', 'stand', 'gallop'])
    expect(route(vamp, 'sleep', 'run')).toEqual(['sleep', 'get-up', 'idle', 'run'])
    // the cheaper of two legal routes: lie -> sit -> stand (0.5 s of fades) over lie -> get-up -> stand (2 s)
    expect(route(quad, 'lie', 'stand')).toEqual(['lie', 'sit', 'stand'])
    // a hit with a way back (hit -> stand, AS3's graphs) is never a shortcut: rear -> hit -> stand would skip the drop
    const hitBack = compile({ ...QUAD, edges: [...QUAD.edges, { from: 'hit', to: 'stand', fade: 0.05 }] })
    expect(route(hitBack, 'standup', 'gallop')).toEqual(['standup', 'standup~stand', 'stand', 'gallop'])
    for (const a of hitBack.names) for (const b of hitBack.names) expect(route(hitBack, a, b).slice(1, -1)).not.toContain('hit')
    expect(route(hitBack, 'hit', 'gallop')).toEqual(['hit', 'stand', 'gallop'])
    expect(quad.cost[quad.ids.lie * quad.n + quad.ids.stand]).toBeCloseTo(0.5)
  })

  it('every graph builds in <= 2 ms together (prints; I2b ceiling 4 ms), a 64-state graph included', () => {
    const big: AnimGraphDef = { name: 'big', entry: 's0', states: [], edges: [] }
    for (let i = 0; i < MAX_STATES; i++) {
      big.states.push({ name: `s${i}` })
      big.edges.push({ from: `s${i}`, to: `s${(i + 1) % MAX_STATES}` }, { from: `s${i}`, to: `s${(i + 7) % MAX_STATES}`, fade: 0.6 })
    }
    for (let i = 0; i < 20; i++) { compile(QUAD); compile(VAMP); compile(big) } // warm up
    let best = Infinity
    for (let r = 0; r < 5; r++) {
      const t = performance.now()
      compile(QUAD); compile(VAMP); compile(big)
      best = Math.min(best, performance.now() - t)
    }
    console.log(`AG3: compile quadruped + vampire + 64 states ${best.toFixed(3)} ms (budget 2 ms)`)
    expect(best).toBeLessThan(4)
  })

  it('resolveClips: each clip id to the model clip through its own fallback chain, once per model', () => {
    const has = new Set(['stand', 'walk', 'gallop', 'death'])
    const r = resolveClips(quad, (n) => (has.has(n) ? n : n === 'trot' ? 'walk' : null))
    expect(r[quad.clip[quad.ids.trot]]).toBe('walk')
    expect(r[quad.clip[quad.ids.sit]]).toBe(null)
    expect(r.length).toBe(quad.clips.length)
  })
})

describe('AnimFsm: routes, holds, snap (AS1)', () => {
  it('a bear rearing asked to gallop drops to all fours, stands, then gallops', () => {
    expect(go(quad, 'standup', 'gallop').seen).toEqual(['standup', 'standup~stand', 'stand', 'gallop'])
  })

  it('a once-clip holds until it ends, then hops; a vampire asleep asked to run gets up first', () => {
    const f = fsm(vamp, 'sleep')
    f.request(vamp.ids.run, 0)
    f.step(0.01, 0, false)
    expect(vamp.names[f.s]).toBe('get-up')
    for (let t = 0.02; t < 1.4; t += 0.1) { f.step(t, t, false); expect(vamp.names[f.s]).toBe('get-up') }
    f.step(1.6, 1.5, true)
    expect(vamp.names[f.s]).toBe('idle')
    f.step(1.62, 0, false)
    expect(vamp.names[f.s]).toBe('run')
  })

  it('an exit window holds a loop until the clip reaches it (eat: the head comes up at 1.2-1.5 s)', () => {
    const f = fsm(quad, 'eat')
    f.request(quad.ids.walk, 0)
    for (const t of [0.1, 0.6, 1.1, 1.6, 1.9]) { f.step(t, t, false); expect(quad.names[f.s]).toBe('eat') }
    f.step(2.3, 1.3, false)
    expect(quad.names[f.s]).toBe('stand')
  })

  it('a hit plays once and hands back to the state it interrupted; the route goes on from there (no shortcut)', () => {
    const f = fsm(vamp, 'sleep')
    f.request(vamp.ids.hit, 0)
    expect(drive(f, 120).seen).toEqual(['sleep', 'hit', 'sleep'])
    expect(f.target).toBe(vamp.ids.sleep)
    const g = fsm(vamp, 'sleep')
    g.request(vamp.ids.run, 0)
    g.step(0.01, 0, false) // get-up starts
    g.request(vamp.ids.hit, 0.02)
    const r = drive(g, 600, 0.02)
    expect(r.seen).toEqual(['get-up', 'hit', 'get-up', 'idle', 'run'])
  })

  it('a death never waits (mid get-up, mid hit) and a dead actor stays dead: only snap leaves', () => {
    const f = fsm(vamp, 'get-up')
    f.step(0, 0.2, false)
    f.request(vamp.ids.die, 0.1)
    f.step(0.11, 0.3, false)
    expect(vamp.names[f.s]).toBe('die')
    expect(f.fade).toBeLessThanOrEqual(CUT_FADE)
    f.request(vamp.ids.run, 0.2)
    for (let i = 0; i < 100; i++) f.step(0.2 + i / 60, i / 60, true)
    expect(vamp.names[f.s]).toBe('die')
    f.snap(vamp.ids.idle, 3)
    expect([vamp.names[f.s], f.changed, f.fade]).toEqual(['idle', true, 0])
  })

  it('snap: no transition, whatever the graph says', () => {
    const f = fsm(quad, 'sleep')
    f.snap(quad.ids.gallop, 1)
    expect(f.step(1.01, 0, false)).toBe(quad.clip[quad.ids.gallop])
    expect(f.changed).toBe(false)
  })
})

describe('AG7: the server moves, the drawn body keeps up', () => {
  it('pins the numbers: up to 2.5x, cut past 0.4 s x the time factor, a 0.15 s fade', () => {
    expect([COMPRESS, CUT_S, CUT_FADE]).toEqual([2.5, 0.4, 0.15])
  })

  it('an urgent route plays compressed and is cut by a 0.15 s fade once it would hold the body past 0.4 s', () => {
    const f = fsm(vamp, 'sleep')
    f.request(vamp.ids.run, 0, true)
    const r = drive(f, 600, 0, true)
    expect(r.seen).toEqual(['sleep', 'get-up', 'run']) // get-up at 2.5x, then cut straight to run
    expect(r.fades[r.fades.length - 1]).toBe(CUT_FADE)
    expect(Math.max(...r.rates)).toBe(COMPRESS)
    expect(r.now).toBeLessThanOrEqual(CUT_S + 2 / 60)
  })

  it('a short urgent route finishes inside the window, compressed; slow speed (factor 2) doubles the window', () => {
    const f = fsm(quad, 'standup')
    f.request(quad.ids.stand, 0, true)
    DUR['drop-to-fours'] = 0.6 // 0.24 s at 2.5x: inside 0.4 s
    try {
      expect(drive(f).seen).toEqual(['standup', 'standup~stand', 'stand'])
    } finally { DUR['drop-to-fours'] = 0.8 }
    const g = fsm(vamp, 'sleep')
    g.tf = 2
    g.request(vamp.ids.run, 0, true)
    const r = drive(g)
    expect(r.now).toBeGreaterThan(0.6) // 0.4 x 2 = 0.8 s: get-up (1.5 s / 2.5 = 0.6 s) finishes
    expect(r.seen).toEqual(['sleep', 'get-up', 'idle', 'run'])
  })
})

describe('AG4 (K1): only this viewer\'s rows', () => {
  it('a unit first seen moving draws run on its first frame (no get-up it never saw)', () => {
    const f = fsm(vamp, 'idle')
    expect(f.observe(10, false, vamp.ids.run, 5)).toBe(true)
    expect(f.step(5.01, 0, false)).toBe(vamp.clip[vamp.ids.run])
  })

  it('one that slept behind fog (absent from a view) and walks out draws walk, never get-up', () => {
    const f = fsm(vamp, 'idle')
    f.observe(1, false, vamp.ids.sleep, 0)
    f.observe(2, false, vamp.ids.sleep, 0.05)
    // views 3-40: not in this viewer's rows (fog); view 41: walking
    expect(f.observe(41, false, vamp.ids.walk, 2)).toBe(true)
    expect(vamp.names[f.s]).toBe('walk')
    // in sight the whole time, the same change routes through get-up
    const g = fsm(vamp, 'idle')
    g.observe(1, false, vamp.ids.sleep, 0)
    expect(g.observe(2, false, vamp.ids.walk, 0.05)).toBe(false)
    g.step(0.06, 0, false)
    expect(vamp.names[g.s]).toBe('get-up')
  })

  it('a ghost / last-seen row freezes the FSM; the live row that replaces it snaps; dead -> alive is a new life', () => {
    const f = fsm(vamp, 'idle')
    f.observe(1, false, vamp.ids.idle, 0)
    expect(f.observe(2, true, vamp.ids.idle, 0.05)).toBe(false)
    expect(f.ghost).toBe(true)
    expect(f.observe(3, false, vamp.ids.run, 0.1)).toBe(true) // ghost -> live
    const d = fsm(vamp, 'idle')
    d.observe(1, false, vamp.ids.die, 0)
    d.observe(2, false, vamp.ids.die, 0.05)
    expect(d.observe(3, false, vamp.ids.idle, 0.1)).toBe(true)
    expect(vamp.names[d.s]).toBe('idle')
    const o = fsm(vamp, 'idle')
    o.observe(1, false, vamp.ids.sleep, 0)
    o.forget() // off screen (F1): not stepped
    expect(o.observe(2, false, vamp.ids.walk, 0.05)).toBe(true)
  })
})

describe('budgets (cto AG1, AG2)', () => {
  /** Mixed routes for 60 actors: vampires sleep <-> run, bears standup <-> gallop, a dead row, hits. */
  function crowd() {
    const fs: AnimFsm[] = []
    for (let i = 0; i < 60; i++) fs.push(i % 2 ? fsm(vamp, 'sleep') : fsm(quad, 'standup'))
    const vt = [vamp.ids.run, vamp.ids.sleep, vamp.ids.hit, vamp.ids.walk], qt = [quad.ids.gallop, quad.ids.standup, quad.ids.lie, quad.ids.hit]
    const ts = new Float64Array(60)
    return (k: number, now: number) => {
      const i = k % 60, f = fs[i]
      if (k % 97 === 0) { if (i === 7) f.request(f.g === vamp ? vamp.ids.die : quad.ids.death, now); else f.request((f.g === vamp ? vt : qt)[(k >> 5) & 3], now, (k & 1) === 1) }
      if (k % 4099 === 0 && f.g.terminal[f.s]) f.snap(f.g.entry, now)
      if (f.changed) ts[i] = now
      const t = now - ts[i]
      f.step(now, t, t > 0.5)
    }
  }

  it('AG1: 100k steps of a mixed route set within 20 ms (prints; asserts 40 ms, I2b), best of 5', () => {
    const run = crowd()
    for (let k = 0; k < 100_000; k++) run(k, k / 3600) // warm up
    let best = Infinity
    for (let r = 0; r < 5; r++) {
      const t = performance.now()
      for (let k = 0; k < 100_000; k++) run(k, 30 + k / 3600)
      best = Math.min(best, performance.now() - t)
    }
    console.log(`AG1: 100k FSM steps ${best.toFixed(2)} ms (budget 20 ms; 60 actors a frame = ${(best * 60 / 100_000).toFixed(4)} ms, budget 0.05)`)
    expect(best).toBeLessThan(40)
  })

  it('AG2: request / step / snap / observe make no arrays, objects, closures or strings', () => {
    const src: string = readFileSync(new URL('./animGraph.ts', import.meta.url), 'utf8')
    const cls = src.slice(src.indexOf('export class AnimFsm'))
    for (const m of ['request(', 'snap(', 'step(', 'observe(', 'forget(', 'private go(']) {
      const at = cls.indexOf(`\n  ${m}`)
      expect(at, m).toBeGreaterThan(0)
      const body = cls.slice(cls.indexOf('{', at), cls.indexOf('\n  }\n', at)).replace(/\/\/.*$/gm, '') // code only
      expect(body, m).not.toMatch(/new |=>|\[\]|\{ *\w+:|`|'|"|\.push|\.slice|\.map|\.concat/)
    }
  })

  it('AG2: heap flat over 10k steps of vampire sleep -> run, bear standup -> gallop and a dead row', () => {
    const v = fsm(vamp, 'sleep'), b = fsm(quad, 'standup'), d = fsm(vamp, 'die')
    // the same calls on a stand-in that only stores numbers: the loop's own number boxing (times passed as arguments)
    // is the noise floor; the FSM must add nothing on top of it
    const blank = { s: 0, t: 0, request(x: number, now: number, u = false) { this.s = x + (u ? 1 : 0); this.t = now },
      snap(x: number, now: number) { this.s = x; this.t = now }, step(now: number, t: number, done: boolean) { this.t = now + t; return done ? 1 : 0 },
      observe(q: number, g: boolean, x: number, now: number) { this.s = q + x; this.t = now; return g } }
    const loop = (n: number, t0: number, real: boolean) => {
      const V = real ? v : blank, B = real ? b : blank, D = real ? d : blank
      for (let i = 0; i < n; i++) {
        const now = t0 + i / 60
        if (i % 300 === 0) { V.snap(vamp.ids.sleep, now); B.snap(quad.ids.standup, now); V.request(vamp.ids.run, now, (i & 1) === 1); B.request(quad.ids.gallop, now) }
        V.step(now, (i % 120) / 60, i % 120 === 119)
        B.step(now, (i % 60) / 60, i % 60 === 59)
        D.observe(i + 1, false, vamp.ids.die, now)
        D.step(now, 1, true)
      }
    }
    const heap = (real: boolean) => {
      let grew = Infinity // best of 40 runs with no collection inside (a negative figure: a GC ran, the run says nothing)
      for (let r = 0; r < 40; r++) {
        const before = (globalThis as any).process.memoryUsage().heapUsed
        loop(10_000, 1000 * (r + 1), real)
        const d = (globalThis as any).process.memoryUsage().heapUsed - before
        if (d >= 0) grew = Math.min(grew, d)
      }
      return grew
    }
    // warm up (JIT): until it is compiled the loop boxes its numbers, and a busy Pi compiles late (CI 2026-12-26: 310 KB
    // in the best of 8 runs). A step that allocates does so in every run, however many there are
    for (let r = 0; r < 10; r++) { loop(10_000, 0, true); loop(10_000, 0, false) }
    const floor = heap(false), grew = heap(true) - floor
    expect(floor).toBeLessThan(Infinity)
    console.log(`AG2: heap over 10k steps ${(grew / 1024).toFixed(0)} KB above the loop's own ${(floor / 1024).toFixed(0)} KB`)
    expect(grew).toBeLessThan(256 * 1024) // an allocating step (one small object each) would be ~1 MB+
  })
})
