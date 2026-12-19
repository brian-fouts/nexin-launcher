// Frame-budget tests (performance.now / process.cpuUsage) were set on the owner's Mac. CI tests on Raspberry Pis,
// about 3x slower per core and shared with other builds, so there a budget failed on speed, not on a regression
// (2026-12-19: 0.65 vs 0.6 ms, 1.9 vs 1.5 ms). NEXIN_PERF_SCALE (CI sets it) slows the clock tests read by that
// factor: a budget still fails when code gets that much slower. Unset (the Mac): budgets stand as written.
type Cpu = { user: number; system: number }

/** A clock that runs `scale` times slower than `now`, from the moment it is made. */
export function scaledNow(now: () => number, scale: number): () => number {
  const t0 = now()
  return () => t0 + (now() - t0) / scale
}

/** process.cpuUsage with every reading divided by `scale` (differences against an earlier reading too). */
export function scaledCpuUsage(cpu: () => Cpu, scale: number): (prev?: Cpu) => Cpu {
  return (prev?: Cpu) => {
    const c = cpu()
    const u = { user: c.user / scale, system: c.system / scale }
    return prev ? { user: u.user - prev.user, system: u.system - prev.system } : u
  }
}

const g = globalThis as any
const scale = Number(g.process?.env?.NEXIN_PERF_SCALE || 1)
if (scale > 1) {
  for (const p of new Set([g.performance, g.window?.performance].filter(Boolean))) {
    p.now = scaledNow(p.now.bind(p), scale)
  }
  if (g.process?.cpuUsage) {
    const real = g.process.cpuUsage.bind(g.process)
    g.process.cpuUsage = scaledCpuUsage(() => real(), scale)
  }
}
