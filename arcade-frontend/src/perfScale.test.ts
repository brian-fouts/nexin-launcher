import { describe, expect, it } from 'vitest'
import { scaledCpuUsage, scaledNow } from './perfScale'

describe('NEXIN_PERF_SCALE: CI frame budgets on slower Pis', () => {
  it('a scaled clock runs that many times slower from when it is made', () => {
    let t = 100
    const now = scaledNow(() => t, 4)
    expect(now()).toBe(100)
    t = 140
    expect(now()).toBe(110)
  })
  it('scaled cpuUsage divides readings and differences against an earlier reading', () => {
    let c = { user: 4000, system: 800 }
    const cpu = scaledCpuUsage(() => c, 4)
    const t0 = cpu()
    expect(t0).toEqual({ user: 1000, system: 200 })
    c = { user: 8000, system: 1600 }
    expect(cpu(t0)).toEqual({ user: 1000, system: 200 })
  })
})
