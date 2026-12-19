// Art-director 9314d451: the Menagerie's "Graze, head up" pressed on its own nodded (idle -> the cut's head-down first
// frame in ~0.15 s, then the lift). The button plays Graze for 1.0 s first, then graze-up; the clip itself is unchanged.
import { describe, expect, it } from 'vitest'
import { LEAD_IN, label, pressAction } from './menagerieLogic'

describe('action buttons with a lead-in', () => {
  it('Graze, head up: graze for 1.0 s, then graze-up', async () => {
    expect(LEAD_IN['graze-up']).toEqual({ verb: 'graze', seconds: 1.0 })
    expect(label('graze-up')).toBe('Graze, head up')
    const log: string[] = []
    const r = await pressAction(async (v) => { log.push(v); return 'done' }, 'graze-up', async (s) => { log.push(`wait ${s}`) }, () => true)
    expect(log).toEqual(['graze', 'wait 1', 'graze-up'])
    expect(r).toBe('done')
  })
  it('another button in the lead-in drops the action', async () => {
    const log: string[] = []
    const r = await pressAction(async (v) => { log.push(v); return 'done' }, 'graze-up', async () => {}, () => false)
    expect(log).toEqual(['graze'])
    expect(r).toBe('interrupted')
  })
  it('other buttons play at once', async () => {
    const log: string[] = []
    let waited = false
    const r = await pressAction(async (v) => { log.push(v); return 'refused' }, 'drop', async () => { waited = true }, () => true)
    expect(log).toEqual(['drop'])
    expect(waited).toBe(false)
    expect(r).toBe('refused')
  })
})
