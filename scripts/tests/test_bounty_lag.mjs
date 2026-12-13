#!/usr/bin/env node
// scripts/bounty-lag.mjs's pure parts (Bounty Hunters plan step 3): the stamp replay matches util.ts Snapshots, and the
// per-tap breakdown on a scripted log. Usage: node scripts/tests/test_bounty_lag.mjs
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { analyse, quantiles, SLACK, PULL, DRAW_DELAY, stamps } from '../bounty-lag.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
let fails = 0
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails++ }
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e

const util = readFileSync(join(ROOT, 'arcade-frontend/src/util.ts'), 'utf8')
const bounty = readFileSync(join(ROOT, 'arcade-frontend/src/games/bounty.ts'), 'utf8')
check(util.includes(`static SLACK = ${SLACK};`) && util.includes(`static PULL = ${PULL};`), 'SLACK and PULL match util.ts Snapshots')
check(bounty.includes(`new Snapshots<any>(${DRAW_DELAY})`), 'DRAW_DELAY matches bounty.ts')

// steady 66 ms views: stamps equal arrivals; one late view is pulled back toward the even timeline, within SLACK
const even = Array.from({ length: 10 }, (_, i) => 1000 + i * 66)
check(stamps(even).every((t, i) => near(t, even[i])), 'steady views: stamp = arrival')
const late = [...even, 1000 + 10 * 66 + 60]
const st = stamps(late)
check(st[10] < late[10] && late[10] - st[10] <= SLACK, 'a late view stamps earlier than it arrived, within SLACK')
check(stamps([0, 66, 1000]).at(-1) === 1000, 'a stall (>= 500 ms) restarts the timeline')

// one tap: key at 100, packet at 130, the view that moved you at 330 (views every 66 ms from 0, x moves at 330)
const views = []
for (let t = 0; t <= 660; t += 66) views.push([t, t >= 330 ? 5 : 0, true])
const log = { keys: [[100, 'd', 'keydown'], [450, 'd', 'keyup']], sends: [[110, 0], [130, 1]], views, rtts: [180, 190] }
const r = analyse(log)
check(r.taps.length === 1, 'one tap found')
const tap = r.taps[0]
check(near(tap.input, 30) && near(tap.net, 330 - 130), `input ${tap.input} = 30, net ${tap.net} = 200`)
check(near(tap.draw, Math.max(0, 264 + DRAW_DELAY - 330)), `draw ${tap.draw} = 34 (previous stamp + delay)`)
check(near(tap.total, tap.input + tap.net + tap.draw), 'total = input + net + draw')
check(analyse({ ...log, views: views.map(([t, x]) => [t, x, false]) }).taps.length === 0, 'dead: no tap counted')
check(quantiles([3, 1, 2]).median === 2, 'quantiles')
console.log(fails ? `${fails} failed` : 'all ok')
process.exit(fails ? 1 : 0)
