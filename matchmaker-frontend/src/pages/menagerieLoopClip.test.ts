import { describe, expect, it } from 'vitest'
import { loopClip } from './menagerieCharacter'

describe('loopClip (no creature ends in its T-pose)', () => {
  it('plays the clip asked for when the model has it', () => {
    expect(loopClip('idle', ['idle', 'walk', 'die'])).toBe('idle')
    expect(loopClip('run', ['idle', 'walk', 'run'])).toBe('run')
  })
  it('falls back to idle for a missing loop', () => {
    expect(loopClip('run', ['idle', 'walk'])).toBe('idle')
  })
  it('loops walk in place when the model has no idle', () => {
    expect(loopClip('idle', ['attack', 'die', 'hit', 'walk'])).toBe('walk')
  })
  it('else the first clip that is not die, and die only as the last resort', () => {
    expect(loopClip('idle', ['die', 'attack'])).toBe('attack')
    expect(loopClip('idle', ['die'])).toBe('die')
    expect(loopClip('idle', [])).toBeUndefined()
  })
})
