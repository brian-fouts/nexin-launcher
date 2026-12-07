import { describe, expect, it } from 'vitest'
describe('life drain wisps (owner: Bloodreaver glows green while life draining)', () => {
  it('leave the victim, spiral, and arrive exactly at the drainer', async () => {
    const THREE = await import('three')
    const { drainPath, DRAIN_COLOR } = await import('./menagerieProps')
    const from = new THREE.Vector3(0, 1.2, 2.3), to = new THREE.Vector3(0, 1.3, 0)
    const start = drainPath(0, from, to, 0), end = drainPath(1, from, to, 0)
    expect(end.distanceTo(to)).toBeLessThan(1e-6)
    expect(start.distanceTo(from)).toBeCloseTo(0.45, 5) // starts on the wide part of the spiral
    const mid = drainPath(0.5, from, to, 0)
    expect(mid.z).toBeGreaterThan(0.2); expect(mid.z).toBeLessThan(2.1) // on its way
    expect(drainPath(0.5, from, to, 1).distanceTo(mid)).toBeGreaterThan(0.05) // the phase spreads wisps around the line
    expect(DRAIN_COLOR).toBe('#5dff7a')
  })
})
