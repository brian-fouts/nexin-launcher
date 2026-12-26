// AS3 (plan "Animation state graphs", docs/arcade/of-fire-and-fang.md): the graph data per character kind, checked
// against the real clip lists (menagerieModelClips.json for the GLBs, the library's actions / gaits for the beasts,
// the Fang beasts loaded from their bakes as fangBeastClips.test.ts does), and the Menagerie's buttons driven through
// GraphDriver on a recording fake body: every button pair plays only legal edges and ends in the second button.
import { beforeAll, describe, expect, it } from 'vitest'
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from 'node:fs'
import { createAnimal } from 'procedural-animals'
import * as THREE from 'three'
import modelClips from './menagerieModelClips.json'
import feet from './menagerieDragFeet.json'
import { CHARACTERS, CREATURES, MONSTERS, buttons } from './menagerieLogic'
import { Beast, type BeastKind } from './fangBeasts'
import { CURL, CUT_CLIPS, LIE_HIP, installDrop } from './fangBeastClips'
import { weaponClips, type SoldierWeapon } from './soldierWeapon'
import { PENDING_VIA, VIA_FALLBACK_S, route, type AnimGraph, type GraphKind } from './animGraph'
import { DIRECT_VERBS, GraphDriver, graphFor, graphKind, type GraphActor } from './menagerieGraph'

const bake = (k: BeastKind) => { const b = readFileSync(new URL(`../../public/models/fang/fang-${k}.animal`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }
const CLIPS = modelClips as unknown as Record<string, string[]>

type Body = { id: string; kind: GraphKind; gaits: string[]; actions: string[]; labels?: Record<string, string> }

/** A GLB's lists as CharacterActor makes them: gaits = walk / run / gallop and carry loops, actions = the rest. */
function glbBody(id: string, kind: GraphKind, clips: string[], labels?: Record<string, string>): Body {
  const gaits = [...['walk', 'run', 'march', 'gallop'].filter((g) => clips.includes(g)), ...clips.filter((c) => c.startsWith('carry_'))]
  return { id, kind, gaits, actions: clips.filter((c) => !gaits.includes(c) && c !== 'idle'), labels }
}

const glbBodies: Body[] = CHARACTERS.filter((c) => c.model && graphKind(c)).map((c) => {
  const names = [...CLIPS[c.model!], ...(CUT_CLIPS[c.model!] ?? []).filter((k) => CLIPS[c.model!].includes(k.from)).map((k) => k.name)] // + the cut graze-up
  const clips = c.weapon ? weaponClips(names.map((name) => ({ name })), c.weapon as SoldierWeapon, (_, name) => ({ name })).map((x) => x.name) : names
  return glbBody(c.id, graphKind(c)!, clips, c.labels)
})
const beastBodies: Body[] = []

beforeAll(async () => {
  for (const c of [...MONSTERS, ...CREATURES]) {
    const a = await createAnimal(c.species, { seed: c.seed, variant: c.variant, overrides: c.overrides, quality: 'crowd' })
    installDrop(a) // as the Menagerie shows it (AS5 T1 on a species that rears)
    beastBodies.push({ id: c.id, kind: 'beast', gaits: [...a.gaits], actions: [...a.actions] })
  }
  for (const k of ['bear', 'boar', 'wolf'] as BeastKind[]) {
    const b = await Beast.create(k, { baked: bake(k), heading: 0 })
    beastBodies.push({ id: `fang-${k}`, kind: 'beast', gaits: [...b.animal.gaits], actions: [...b.animal.actions] })
    b.dispose()
  }
}, 120000)

const graphOf = (b: Body) => graphFor(b.kind, b.gaits, b.actions)
const byId = (id: string) => [...glbBodies, ...beastBodies].find((b) => b.id === id)!

/** Every graph rule that does not depend on the button order. */
function checkGraph(b: Body, g: AnimGraph) {
  const n = g.n, own = new Set([...b.gaits, ...b.actions, 'idle'])
  // every state reachable from the entry
  for (let j = 0; j < n; j++) expect(g.cost[g.entry * n + j], `${b.id}: ${g.names[j]} unreachable`).toBeLessThan(Infinity)
  // no edge out of die
  for (let t = 0; t < n; t++) if (g.terminal[t]) for (let j = 0; j < n; j++) if (j !== t) {
    expect(g.next[t * n + j], `${b.id}: a way out of ${g.names[t]}`).toBe(-1)
    expect(g.fade[t * n + j]).toBeNaN()
  }
  // every state's clip is the body's own; a via clip is its own or an AS5 clip still being made
  for (let s = 0; s < n; s++) {
    const clip = g.clips[g.clip[s]]
    if (g.names[s].includes('~')) expect(own.has(clip) || PENDING_VIA.includes(clip), `${b.id}: via ${clip}`).toBe(true)
    else expect(own.has(clip), `${b.id}: ${g.names[s]} plays ${clip}`).toBe(true)
  }
  // every button routes through the graph (or is a layer / demo, played as before)
  const d = new GraphDriver(g, new Fake(), b.gaits, () => true)
  for (const x of buttons(b.gaits, b.actions, b.labels)) expect(d.routes(x.verb) || DIRECT_VERBS.includes(x.verb), `${b.id}: button ${x.verb} is no state`).toBe(true)
}

describe('graph per character kind (AS3)', () => {
  it('every Of Fire and Fang GLB body: reachable, die terminal, own clips, every button a state', () => {
    expect(glbBodies.map((b) => b.id)).toEqual(expect.arrayContaining(['fang-vampire', 'fang-hero', 'fang-worker', 'fang-worker-girl',
      'fang-soldier-bow', 'fang-soldier-sword', 'fang-soldier-axe', 'fang-soldier-pike', 'red-deer', 'red-deer-hind']))
    for (const b of glbBodies) checkGraph(b, graphOf(b))
  })

  it('every procedural beast (the Fang bear, boar, wolf from their bakes too): the same rules', () => {
    expect(beastBodies.length).toBeGreaterThanOrEqual(15)
    for (const b of beastBodies) checkGraph(b, graphOf(b))
  })

  it('each kind keeps the states its design needs', () => {
    const has = (id: string, ...names: string[]) => expect(Object.keys(graphOf(byId(id)).ids)).toEqual(expect.arrayContaining(names))
    has('fang-vampire', 'idle', 'walk', 'run', 'lie-down', 'sleep', 'get-up', 'feed', 'idle~feed', 'feed~idle',
      'hide-drag', 'hide-drag-hold', 'hide-release', 'hide-cover', 'attack', 'hit', 'die', 'tear', 'idle~tear', 'walk~tear', 'run~tear', 'tear~idle')
    has('fang-worker', ...['chop', 'mine', 'pick', 'build', 'repair', 'smith', 'fill', 'butcher', 'carry_wood', 'carry_meat'])
    has('fang-soldier-sword', 'guard', 'attack')
    has('red-deer', 'graze', 'graze~idle', 'gallop', 'run')
    has('fang-bear', 'stand', 'standup', 'standup~stand', 'lie~stand', 'sleep', 'sit', 'gallop', 'death')
    has('fang-wolf', 'lie~stand', 'trot', 'canter')
    for (const b of beastBodies) { // every way up from lying is the get-up (T2), never lying -> sit or a gait
      const g = graphOf(b)
      if ('lie' in g.ids) for (const to of g.names) if (to !== 'lie' && to !== 'sleep' && !g.ret[g.ids[to]] && !g.terminal[g.ids[to]]) expect(route(g, 'lie', to)[1], `${b.id} lie -> ${to}`).toBe('lie~stand')
    }
    // a tear is stepped into from standing or a gait, ends through tear-end, and breaks off straight into a gait, a hit or a death
    const vg = graphOf(byId('fang-vampire'))
    expect(route(vg, 'idle', 'tear')).toEqual(['idle', 'idle~tear', 'tear'])
    for (const gait of ['walk', 'run']) {
      expect(route(vg, gait, 'tear')).toEqual([gait, `${gait}~tear`, 'tear'])
      expect(route(vg, 'tear', gait)).toEqual(['tear', gait])
    }
    expect(route(vg, 'tear', 'idle')).toEqual(['tear', 'tear~idle', 'idle'])
    expect(route(vg, 'tear', 'hide-drag')).toEqual(['tear', 'tear~idle', 'idle', 'hide-drag'])
    for (const end of ['hit', 'die']) expect(route(vg, 'tear', end)).toEqual(['tear', end])
    for (const [to, max] of [['walk', 0.2], ['run', 0.2], ['hit', 0.2], ['die', 0.2]] as const) expect(vg.fade[vg.ids.tear * vg.n + vg.ids[to]]).toBeLessThanOrEqual(max + 1e-6)
    for (const id of ['fang-worker', 'fang-worker-girl']) for (const work of ['repair', 'smith']) { // a repair or the smith's work is stepped into, from standing or a gait; it ends by a step back, or walks straight off
      const g = graphOf(byId(id))
      for (const from of ['idle', 'walk', 'run']) expect(route(g, from, work), id).toEqual([from, `${from}~${work}`, work])
      expect(route(g, 'chop', work), id).toEqual(['chop', 'idle', `idle~${work}`, work])
      expect(route(g, 'walk', 'idle'), id).toEqual(['walk', 'idle'])
      expect(route(g, `idle~${work}`, 'die'), id).toEqual([`idle~${work}`, 'die'])
      expect(route(g, work, 'idle'), id).toEqual([work, `${work}~idle`, 'idle'])
      expect(route(g, work, 'chop'), id).toEqual([work, `${work}~idle`, 'idle', 'chop'])
      for (const to of ['walk', 'run', 'hit', 'die']) expect(route(g, work, to), id).toEqual([work, to])
    }
    // the via edges wait for AS5's clips: drop, getup, graze-up, feed-kneel, feed-rise; the tear's, the repair's and the smith's ways in and out
    const viaClips = new Set([...glbBodies, ...beastBodies].flatMap((b) => { const g = graphOf(b); return g.names.filter((x) => x.includes('~')).map((x) => g.clips[g.clip[g.ids[x]]]) }))
    expect([...viaClips].sort()).toEqual([...PENDING_VIA].sort())
  })
})

/** The fake body: records what it is asked; a clip "plays" for 3 frames. */
class Fake implements GraphActor {
  log: string[] = []
  private open: { resolve: (r: string) => void; left: number }[] = []
  gait(name: string) { this.log.push(`gait:${name}`) }
  rest() { this.log.push('rest') }
  play(clip: string) { this.log.push(`play:${clip}`); return new Promise<string>((resolve) => this.open.push({ resolve, left: 3 })) }
  fallback(clip: string) { this.log.push(`fallback:${clip}`) }
  tick() { for (const o of this.open) if (--o.left === 0) o.resolve('done'); this.open = this.open.filter((o) => o.left > 0) }
}

const DT = 0.05
function rig(b: Body) {
  const g = graphOf(b), body = new Fake(), own = new Set([...b.gaits, ...b.actions])
  const d = new GraphDriver(g, body, b.gaits, (c) => own.has(c))
  const clock = { t: 0 }
  const trace: { name: string; t: number }[] = []
  d.onEnter = (name) => trace.push({ name, t: clock.t })
  const run = async (steps = 140) => {
    for (let i = 0; i < steps; i++) {
      clock.t += DT
      body.tick()
      await Promise.resolve(); await Promise.resolve()
      d.step(clock.t)
    }
  }
  const press = async (verb: string) => { let res = 'pending'; void d.request(verb, clock.t).then((x) => { res = x }); await run(); return res }
  return { g, d, body, trace, clock, run, press }
}

/** Every hop in the trace is a direct edge of the graph (a hit hands back to where it came from; a replayed loop). */
function legal(g: AnimGraph, from: string, trace: string[]): string | null {
  let a = g.ids[from]
  for (const name of trace) {
    const b = g.ids[name]
    if (a !== b && !g.ret[a] && Number.isNaN(g.fade[a * g.n + b])) return `${g.names[a]} -> ${name}`
    a = b
  }
  return null
}

const PAIR_BODIES = ['fang-bear', 'fang-boar', 'fang-wolf', 'grunt', 'snake-corn', 'rat-hooded', 'fang-vampire', 'red-deer', 'red-deer-hind', 'fang-worker', 'fang-soldier-sword', 'fang-hero']

describe('Menagerie buttons through the graph (AS3)', () => {
  it('every button pair (a, b): only legal edges, ends in b; dead refuses all but Stand and Die', async () => {
    for (const id of PAIR_BODIES) {
      const b = byId(id)
      const probe = rig(b)
      const verbs = buttons(b.gaits, b.actions, b.labels).map((x) => x.verb).filter((v) => probe.d.routes(v) && !DIRECT_VERBS.includes(v))
      const state = (v: string) => probe.g.names[probe.d.stateOf(v)]
      for (const va of verbs) for (const vb of verbs) {
        const r = rig(b)
        await r.press(va)
        const from = r.d.state
        r.trace.length = 0
        const wasDead = r.d.dead
        const res = await r.press(vb)
        const names = r.trace.map((x) => x.name)
        const tag = `${id}: ${va} then ${vb} (${[from, ...names].join(' > ')})`
        if (wasDead) {
          if (state(vb) === state('still')) { expect(res, tag).toBe('done'); expect(r.d.state, tag).toBe(state('still')); expect(r.d.dead).toBe(false) }
          else if (r.g.terminal[r.d.stateOf(vb)]) { expect(res, tag).toBe('done'); expect(names, tag).toEqual([]); expect(r.d.dead, tag).toBe(true) }
          else { expect(res, tag).toBe('refused'); expect(names, tag).toEqual([]) }
          continue
        }
        expect(legal(r.g, from, names), tag).toBeNull()
        if (from !== state(vb)) expect(names, tag).toContain(state(vb))
        expect(res, tag).toBe('done')
        expect(r.d.state, tag).toBe(r.d.target) // settled
      }
    }
  }, 120000)

  it('bear Stand up -> Gallop: stand up, drop, stand, gallop; the gait waits for the drop (or its stand-in)', async () => {
    const bear = byId('fang-bear')
    expect(bear.actions).toContain('drop') // AS5 T1 landed
    const r = rig(bear)
    await r.press('standup')
    r.trace.length = 0; r.body.log.length = 0
    await r.press('gallop')
    expect(r.trace.map((x) => x.name)).toEqual(['standup~stand', 'stand', 'gallop'])
    expect(r.body.log.slice(0, 3)).toEqual(['play:drop', 'rest', 'gait:gallop']) // the gait only once the drop ended
    expect(r.trace[2].t - r.trace[0].t).toBeGreaterThanOrEqual(3 * DT - 1e-9)
    // a species that rears but has no drop clip: the posture fade stands in for VIA_FALLBACK_S.drop
    const f = rig({ ...bear, id: 'bear-no-drop', actions: bear.actions.filter((a) => a !== 'drop') })
    await f.press('standup')
    f.trace.length = 0; f.body.log.length = 0
    const t0 = f.clock.t
    await f.press('gallop')
    expect(f.trace.map((x) => x.name)).toEqual(['standup~stand', 'stand', 'gallop'])
    expect(f.body.log[0]).toBe('fallback:drop')
    expect(f.trace[2].t - t0).toBeGreaterThanOrEqual(VIA_FALLBACK_S.drop - 1e-9)
    expect([...r.body.log, ...f.body.log]).not.toContain('gait:walk') // a bolt from standing, no gait while up
  })

  it('art review 9314d451: bear Stand up while walking stops first; wolf Lie -> Gallop gets up (getup) before the gait', async () => {
    const r = rig(byId('fang-bear'))
    await r.press('walk')
    r.trace.length = 0; r.body.log.length = 0
    await r.press('standup')
    expect(r.trace.map((x) => x.name)).toEqual(['stand', 'standup'])
    expect(r.body.log.slice(0, 2)).toEqual(['rest', 'play:standup']) // the walk ends before the rear
    const w = rig(byId('fang-wolf'))
    await w.press('lie')
    w.trace.length = 0; w.body.log.length = 0
    await w.press('gallop')
    expect(w.trace.map((x) => x.name)).toEqual(['lie~stand', 'stand', 'gallop'])
    expect(w.body.log.slice(0, 3)).toEqual(['play:getup', 'rest', 'gait:gallop']) // the gait only once the getup ended
  })

  it('a transition clip\'s own button (AS5 review) plays it the legal way: rear, drop, stand', async () => {
    const r = rig(byId('fang-bear'))
    await r.press('drop')
    expect(r.trace.map((x) => x.name)).toEqual(['standup', 'standup~stand', 'stand'])
    const v = rig(byId('fang-vampire'))
    await v.press('feed-kneel')
    expect(v.trace.map((x) => x.name)).toEqual(['idle~feed', 'feed']) // kneels, then feeds until another button (feedback 2026-12-19)
  })

  it('every beast: Lie / Sleep -> Walk / Run / Gallop (every gait) plays the getup (T2) first, the gait only once it ended (AD d3f64cb0)', async () => {
    let checked = 0
    for (const b of beastBodies) {
      const g = graphOf(b)
      for (const from of ['lie', 'sleep'].filter((p) => p in g.ids)) for (const gait of b.gaits) {
        const r = rig(b)
        await r.press(from)
        expect(r.d.state, `${b.id} ${from}`).toBe(from)
        r.trace.length = 0; r.body.log.length = 0
        await r.press(gait)
        const tag = `${b.id}: ${from} -> ${gait} (${r.trace.map((x) => x.name).join(' > ')}; ${r.body.log.join(' ')})`
        const names = r.trace.map((x) => x.name)
        expect(names.slice(0, from === 'sleep' ? 3 : 2), tag).toEqual([...(from === 'sleep' ? ['lie'] : []), 'lie~stand', 'stand']) // waking lies first, then T2
        expect(names[names.length - 1], tag).toBe(gait)
        const plays = r.body.log.filter((x) => !x.startsWith('play:lie')) // (the sleeper's lie hop is the posture it is in)
        expect(plays[0], tag).toBe(b.actions.includes('getup') ? 'play:getup' : 'fallback:getup')
        expect(plays.indexOf('rest'), tag).toBe(1) // the gait only once the getup ended
        expect(plays.findIndex((x) => x.startsWith('gait:')), tag).toBe(2)
        checked++
      }
    }
    for (const id of ['fang-bear', 'fang-boar', 'fang-wolf']) expect(byId(id).actions, id).toContain('getup')
    expect(checked).toBeGreaterThan(20)
  })

  it('step 6 review: Drag body -> Kneel to feed cuts from the let-go crouch straight into the drink (no stand, no second kneel)', async () => {
    for (const verb of ['feed-kneel', 'feed']) {
      const r = rig(byId('fang-vampire')), cuts: string[] = []
      // the Fake's clips last 3 frames (0.15 s): the window sits inside the release as FEED_CUT sits in the real one
      r.d.cuts = [{ from: 'hide-release', to: 'feed', at: 0.05, until: 0.12 }]
      r.d.onCut = (from, to) => cuts.push(`${from}>${to}`)
      const play = r.body.play.bind(r.body)
      r.body.play = (c) => (c === 'feed' ? new Promise<string>(() => {}) : play(c)) // drinking until another button
      await r.press('hide-drag')
      r.trace.length = 0
      const res = await r.press(verb)
      expect(r.trace.map((x) => x.name), verb).toEqual(['hide-release', 'feed'])
      expect(cuts, verb).toEqual(['hide-release>feed'])
      expect(res, verb).toBe('done') // the button asked for is reached (lit)
      expect(r.d.state, verb).toBe('feed')
      expect(r.body.log, verb).not.toContain('play:feed-kneel')
    }
  })
  it('step 6 review: the cut only from inside its window; Drop body, then Kneel to feed later kneels from standing', async () => {
    const r = rig(byId('fang-vampire'))
    r.d.cuts = [{ from: 'hide-release', to: 'feed', at: 0.05, until: 0.12 }]
    await r.press('hide-drag')
    await r.press('hide-release')
    r.trace.length = 0
    const play = r.body.play.bind(r.body)
    r.body.play = (c) => (c === 'feed' ? new Promise<string>(() => {}) : play(c))
    await r.press('feed-kneel')
    expect(r.trace.map((x) => x.name)).toEqual(['idle~feed', 'feed'])
  })

  it('vampire: Sleep from standing lies down first; Sleep -> Run gets up first; Feed kneels and rises; Drag hold -> Run lets go', async () => {
    const r = rig(byId('fang-vampire'))
    await r.press('sleep')
    expect(r.trace.map((x) => x.name)).toEqual(['lie-down', 'sleep'])
    r.trace.length = 0
    await r.press('run')
    expect(r.trace.map((x) => x.name)).toEqual(['get-up', 'idle', 'run'])
    r.trace.length = 0
    const play = r.body.play.bind(r.body)
    r.body.play = (c) => (c === 'feed' ? new Promise<string>(() => {}) : play(c)) // kneeling over the body until Run
    await r.press('feed')
    expect(r.trace.map((x) => x.name)).toEqual(['idle', 'idle~feed', 'feed'])
    expect(r.body.log).toContain('play:feed-kneel') // AS5 T3 pinned 2026-12-19: the real kneel, no fade
    expect(r.body.log).not.toContain('fallback:feed-kneel')
    r.trace.length = 0
    await r.press('run')
    r.body.play = play
    expect(r.trace.map((x) => x.name)).toEqual(['feed~idle', 'idle', 'run'])
    await r.press('hide-drag-hold')
    r.trace.length = 0
    await r.press('run')
    expect(r.trace.map((x) => x.name)).toEqual(['hide-release', 'idle', 'run'])
  })

  it('deer: Flee during Graze lifts the head (graze-up) at once, not after the graze', async () => {
    const r = rig(byId('red-deer'))
    const play = r.body.play.bind(r.body)
    r.body.play = (c) => (c === 'graze' ? new Promise<string>(() => {}) : play(c)) // a graze that would run 10.67 s
    r.d.request('graze', r.clock.t)
    await r.run(10)
    expect(r.d.state).toBe('graze')
    r.trace.length = 0
    r.d.request('gallop', r.clock.t)
    await r.run(6)
    expect(r.trace.map((x) => x.name)).toEqual(['graze~idle', 'idle', 'gallop'])
    expect(r.body.log).toContain('play:graze-up') // AS5 T6, cut from the deer's own graze
  })

  it('a one-shot button ends back at rest; a dead body takes only Stand still / Stand', async () => {
    const r = rig(byId('fang-hero'))
    await r.press('attack')
    expect(r.d.state).toBe('idle')
    expect(await r.press('die')).toBe('done')
    expect(r.d.dead).toBe(true)
    for (const v of ['walk', 'run', 'attack', 'hit']) expect(await r.press(v)).toBe('refused')
    expect(r.d.state).toBe('die')
    expect(await r.press('still')).toBe('done')
    expect(r.d.state).toBe('idle')
    const w = rig(byId('fang-wolf'))
    await w.press('death')
    expect(await w.press('gallop')).toBe('refused')
    expect(await w.press('stand')).toBe('done')
    expect(w.d.dead).toBe(false)
  })
})

describe('Die from every state (AG: a death never waits; step 11 artist: the wolf\'s Die was refused while lying)', () => {
  it('every body: Die from every graph state goes straight to death (one hop) and resolves done; Die on the dead is done too', async () => {
    const tested: string[] = []
    for (const b of [...glbBodies, ...beastBodies]) {
      const g = graphOf(b)
      const die = g.names.find((x) => g.terminal[g.ids[x]])
      if (!die) { expect(b.actions, `${b.id} has a die clip but no Die state`).not.toContain('die'); continue } // a stage model with no die clip: no Die button
      tested.push(b.id)
      for (const from of g.names) {
        if (g.terminal[g.ids[from]]) continue
        const r = rig(b)
        r.d.quiet(from, r.clock.t) // the body is in `from` (a posture, a via mid-way, a hit, a loop ...)
        r.trace.length = 0
        const res = await r.press(b.kind === 'beast' ? 'death' : die)
        const tag = `${b.id}: ${from} -> Die (${r.trace.map((x) => x.name).join(' > ')})`
        expect(res, tag).toBe('done')
        expect(r.trace.map((x) => x.name), tag).toEqual([die])
        expect(r.d.dead, tag).toBe(true)
        expect(await r.press(b.kind === 'beast' ? 'death' : die), `${tag}, pressed again`).toBe('done')
        expect(r.d.dead, tag).toBe(true)
      }
    }
    for (const id of PAIR_BODIES) expect(tested, id).toContain(id)
  }, 120000)

  it('the real creatures die from every posture they hold (lie, sleep, sit, rear) as the Menagerie plays it (stop, then death)', async () => {
    const bodies: { id: string; make: () => Promise<{ animal: import('procedural-animals').Animal; dispose(): void }> }[] = [
      ...(['bear', 'boar', 'wolf'] as BeastKind[]).map((k) => ({ id: `fang-${k}`, make: async () => { const x = await Beast.create(k, { baked: bake(k), heading: 0, ground: () => 0 }); return { animal: x.animal, dispose: () => x.dispose() } } })),
      ...[...MONSTERS, ...CREATURES].filter((c) => ['wolf', 'bear'].some((s) => c.species.includes(s))).map((c) => ({ id: c.id, make: async () => {
        const a = await createAnimal(c.species, { seed: c.seed, variant: c.variant, overrides: c.overrides, quality: 'crowd' }); installDrop(a); return { animal: a, dispose: () => a.dispose() } } })),
    ]
    expect(bodies.some((x) => x.id === 'fang-wolf')).toBe(true)
    for (const body of bodies) {
      const probe = await body.make()
      const postures = ['lie', 'sleep', 'sit', 'standup'].filter((p) => probe.animal.actions.includes(p))
      probe.dispose()
      for (const p of postures) {
        const x = await body.make()
        for (let i = 0; i < 30; i++) x.animal.update(1 / 30)
        void x.animal.play(p)
        for (let i = 0; i < 60; i++) x.animal.update(1 / 30)
        x.animal.stop()
        let res = 'pending'
        void x.animal.play('death').then((r) => { res = r })
        for (let i = 0; i < 120; i++) x.animal.update(1 / 30)
        await Promise.resolve(); await Promise.resolve()
        expect(res, `${body.id} ${p} -> death`).toBe('done')
        expect(x.animal.state.action, `${body.id} ${p}`).toBe('death')
        x.dispose()
      }
    }
  }, 120000)
})

describe('Sleep -> Walk on the real bodies (AD d3f64cb0)', () => {
  it('the calls the route makes (sleep, its lie hop, getup) roll the Fang beasts up through the getup clip', async () => {
    const sideY = (b: Beast) => {
      ;(b.animal as unknown as { render: { update(): void } }).render.update()
      const lat = new THREE.Vector3()
      ;(b.animal as unknown as { motion: { sk: { byName: Record<string, THREE.Bone> } } }).motion.sk.byName.spine2.matrixWorld.extractBasis(lat, new THREE.Vector3(), new THREE.Vector3())
      return Math.abs(lat.normalize().y)
    }
    for (const k of ['bear', 'boar', 'wolf'] as BeastKind[]) {
      const b = await Beast.create(k, { baked: bake(k), heading: 0, ground: () => 0 })
      for (let i = 0; i < 30; i++) b.animal.update(1 / 30)
      void b.animal.play('sleep')
      for (let i = 0; i < 150; i++) b.animal.update(1 / 30)
      // (the wolf sleeps curled on its flank, owner 2026-12-19: it rolls from there to Lie's hip; the others from the side)
      const s0 = sideY(b), C = CURL[k], hip = Math.sin(LIE_HIP[k]?.roll ?? 0)
      const [hi, lo, half] = C ? [s0 - 0.1 * (s0 - hip), s0 - 0.9 * (s0 - hip), (s0 + hip) / 2] : [0.9, 0.1, 0.5]
      expect(s0, `${k} asleep on its side (curled: on its flank)`).toBeGreaterThan(C ? Math.sin(0.8 * C.roll) : 0.9)
      b.animal.stop(); void b.animal.play('lie'); b.animal.update(1 / 60) // the graph's lie hop, one frame
      b.animal.stop(); void b.animal.play('getup')
      const shots = () => (b.animal as unknown as { motion: { actionsLayer: { oneshots: { name: string }[] } } }).motion.actionsLayer.oneshots
      let from = -1, to = -1, mid = ''
      for (let t = 0; t < 2; t += 1 / 60) {
        b.animal.update(1 / 60)
        const y = sideY(b)
        if (from < 0 && y < hi) from = t
        if (!mid && y < half) mid = shots().map((x) => x.name).join(',')
        if (to < 0 && y < lo) to = t
      }
      expect(mid, `${k}: what rolls it onto its belly`).toContain('getup')
      expect(to, `${k} ends belly down`).toBeGreaterThan(0)
      console.log(`AD d3f64cb0: ${k} getup roll side -> belly (90% -> 10%) ${(to - from).toFixed(2)} s`)
      b.dispose()
    }
  }, 60000)
})

/** A body that plays clips for their real lengths (the vampire's from the fixture; a beast's 1 s) on a 60 fps clock;
 *  `loops`: it has the held-loop play (CharacterActor.play(clip, true)), else the driver replays the loop itself. */
const SECONDS = (feet as unknown as { clips: Record<string, number> }).clips
class Timed implements GraphActor {
  log: string[] = []
  t = 0
  private open: { resolve: (r: string) => void; at: number }[] = []
  loop?: (clip: string) => Promise<string>
  constructor(loops: boolean) { if (loops) this.loop = (clip) => { this.log.push(`loop:${clip}`); return this.after(clip) } }
  private after(clip: string) { return new Promise<string>((resolve) => this.open.push({ resolve, at: this.t + (SECONDS[clip] ?? 1) })) }
  gait(name: string) { this.log.push(`gait:${name}`) }
  rest() { this.log.push('rest') }
  play(clip: string) { this.log.push(`play:${clip}`); return this.after(clip) }
  fallback(clip: string) { this.log.push(`fallback:${clip}`) }
  tick(dt: number) { this.t += dt; for (const o of this.open) if (o.at <= this.t) o.resolve('done'); this.open = this.open.filter((o) => o.at > this.t) }
}
function timed(b: Body, loops: boolean) {
  const body = new Timed(loops), own = new Set([...b.gaits, ...b.actions])
  const d = new GraphDriver(graphOf(b), body, b.gaits, (c) => own.has(c))
  const trace: string[] = []
  d.onEnter = (name) => trace.push(name)
  const run = async (s: number) => {
    for (let i = 0; i < Math.round(s * 60); i++) { body.tick(1 / 60); await Promise.resolve(); await Promise.resolve(); d.step(body.t) }
  }
  const press = async (verb: string, s = 5) => { void d.request(verb, body.t); await run(s) }
  return { d, body, trace, run, press }
}

describe('held states (feedback 2026-12-19 c11f1f2e / ce5f1713, cto FB6 / FB7)', () => {
  it('the fixture\'s clip lengths are the vampire\'s clips (feed a 2.2-3.3 s drinking loop, art brief 12.2)', () => {
    expect(Object.keys(SECONDS)).toEqual(expect.arrayContaining(CLIPS['fang-vampire']))
    expect(SECONDS.feed).toBeGreaterThanOrEqual(2.2)
    expect(SECONDS.feed).toBeLessThanOrEqual(3.3)
  })
  for (const loops of [true, false]) {
    const how = loops ? 'a body that loops' : 'a body that replays'
    it(`${how}: Feed, Kneel to feed, Sleep, Drag body, Drag hold are still on 30 s later, with no via`, async () => {
      for (const [verb, state] of [['feed', 'feed'], ['feed-kneel', 'feed'], ['sleep', 'sleep'], ['hide-drag', 'hide-drag'], ['hide-drag-hold', 'hide-drag-hold'], ['tear', 'tear']]) {
        const r = timed(byId('fang-vampire'), loops)
        await r.press(verb)
        expect(r.d.state, verb).toBe(state)
        const n = r.trace.length
        await r.run(30)
        expect(r.d.state, verb).toBe(state)
        expect(r.trace.slice(n).filter((x) => x !== state), verb).toEqual([]) // never rest, never feed-rise
      }
    })
    it(`${how}: 30 s at 60 fps after Feed -> enters and plays <= ceil(30 / feed) + 2, never feed-rise / rest`, async () => {
      const r = timed(byId('fang-vampire'), loops)
      await r.press('feed', 0)
      await r.run(30)
      const plays = r.body.log.filter((x) => x === 'play:feed' || x === 'loop:feed').length
      const cap = Math.ceil(30 / SECONDS.feed) + 2
      expect(r.trace.filter((x) => x === 'feed').length).toBeLessThanOrEqual(cap)
      expect(plays).toBeLessThanOrEqual(cap)
      if (loops) expect([r.trace.filter((x) => x === 'feed').length, plays]).toEqual([1, 1]) // entered once (FB6 HOLD)
      expect(r.body.log.join(' ')).not.toMatch(/feed-rise|rest/)
    })
  }
  it('the bear\'s Stand up holds: 0 calls after its entry for 30 s, no drop', async () => {
    const r = timed(byId('fang-bear'), true)
    await r.press('standup')
    expect(r.d.state).toBe('standup')
    const calls = r.body.log.length, n = r.trace.length
    await r.run(30)
    expect(r.d.state).toBe('standup')
    expect([r.body.log.length - calls, r.trace.length - n]).toEqual([0, 0])
  })
  it('Stand still from feed plays feed-rise; Drag body -> Stand still lets go (hide-release); one-shots back at rest within clip + 0.5 s', async () => {
    const r = timed(byId('fang-vampire'), true)
    await r.press('feed')
    r.trace.length = 0
    await r.press('still')
    expect(r.trace).toEqual(['feed~idle', 'idle'])
    expect(r.body.log).toContain('play:feed-rise')
    await r.press('hide-drag')
    r.trace.length = 0
    await r.press('still')
    expect(r.trace).toEqual(['hide-release', 'idle'])
    for (const [verb, clip] of [['attack', 'attack'], ['hit', 'hit'], ['hide-cover', 'hide-cover'], ['hide-release', 'hide-release']]) {
      const q = timed(byId('fang-vampire'), true)
      if (verb === 'hide-release') await q.press('hide-drag')
      await q.press(verb, SECONDS[clip] + 0.5)
      expect(q.d.state, verb).toBe('idle')
    }
  })
  it('Drag body, Drag hold, Drag body again: each Drag body is entered anew (the scene re-anchors his path there)', async () => {
    const r = timed(byId('fang-vampire'), true)
    await r.press('hide-drag')
    await r.press('hide-drag-hold')
    await r.press('hide-drag')
    expect(r.trace).toEqual(['hide-drag', 'hide-drag-hold', 'hide-drag'])
  })
  it('a dead body refuses all but Stand still', async () => {
    const r = timed(byId('fang-vampire'), true)
    await r.press('hide-drag')
    await r.press('die')
    expect(r.d.dead).toBe(true)
    expect(await r.d.request('feed', r.body.t)).toBe('refused')
    expect(await r.d.request('still', r.body.t)).toBe('done')
  })
})
