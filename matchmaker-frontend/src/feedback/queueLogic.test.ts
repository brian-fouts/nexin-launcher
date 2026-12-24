import { describe, expect, it } from 'vitest'
import { parseQueue, preview, queueStatusLabel, queueTarget, type QueueItem } from './queueLogic'

const base: QueueItem = {
  kind: 'platform', status: 'pending', target: 'Nexin', game_name: '', title: '', art_page: '', art_item: '',
  headline: '', name: 'Ann', body: 'Dark mode', created_at: '2026-12-20',
}

describe('parseQueue', () => {
  it('keeps well-formed items and only the known keys', () => {
    const p = parseQueue({ total: 1, offset: 0, limit: 20, items: [{ ...base, identity_id: 'secret', id: 'x' }] })
    expect(p?.items).toEqual([base])
  })
  it('drops malformed items', () => {
    const bad = [null, 'x', { ...base, status: 'hidden' }, { ...base, kind: 'evil' }, { ...base, body: 3 },
      { ...base, created_at: '<b>' }, { ...base, name: undefined }]
    expect(parseQueue({ total: 7, offset: 0, items: bad })?.items).toEqual([])
  })
  it('refuses a body that is not a page', () => {
    for (const raw of [null, [], 'x', { items: 'no', total: 1, offset: 0 }, { items: [], offset: 0 }]) {
      expect(parseQueue(raw)).toBeNull()
    }
  })
})

describe('labels', () => {
  it('names what each kind is about', () => {
    expect(queueTarget(base)).toBe('Nexin')
    expect(queueTarget({ ...base, kind: 'game', game_name: 'Checkers', target: 'Checkers' })).toBe('Checkers')
    expect(queueTarget({ ...base, kind: 'pitch', title: 'Dice Chess' })).toBe('New game: Dice Chess')
    expect(queueTarget({ ...base, kind: 'art', art_page: 'menagerie', art_item: 'fang-wolf' })).toBe('Menagerie: fang-wolf')
    expect(queueTarget({ ...base, kind: 'art', art_page: 'nope', art_item: '' })).toBe('Art')
  })
  it('status words', () => {
    expect(queueStatusLabel('pending')).toBe('Waiting for review')
    expect(queueStatusLabel('accepted')).toBe('Planned')
  })
})

describe('preview', () => {
  it('leaves short text alone', () => {
    expect(preview('short')).toEqual({ text: 'short', cut: false })
  })
  it('cuts long text at a space with an ellipsis', () => {
    const p = preview('word '.repeat(100))
    expect(p.cut).toBe(true)
    expect(p.text.endsWith('word…')).toBe(true)
    expect(Array.from(p.text).length).toBeLessThanOrEqual(281)
  })
  it('never splits an emoji', () => {
    const p = preview('😀'.repeat(300), 10)
    expect(p.text).toBe('😀'.repeat(10) + '…')
  })
})
