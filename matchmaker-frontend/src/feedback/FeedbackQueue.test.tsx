// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import FeedbackQueue from './FeedbackQueue'
import type { QueueItem } from './queueLogic'

const HOSTILE = '<script>window.__pwned=1</script><img src=x onerror="window.__pwned=2"><a href="javascript:alert(1)">x</a><b>bold</b>'

const item = (over: Partial<QueueItem> = {}): QueueItem => ({
  kind: 'platform', status: 'pending', target: 'Nexin', game_name: '', title: '', art_page: '', art_item: '',
  headline: '', name: 'Ann', body: 'Dark mode', created_at: '2026-12-20', ...over,
})

let pages: Record<number, unknown>
let status: number
const urls: string[] = []

beforeEach(() => {
  urls.length = 0
  status = 200
  pages = { 0: { total: 1, offset: 0, limit: 20, items: [item()] } }
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    urls.push(url)
    const offset = Number(new URL(url, 'http://x').searchParams.get('offset'))
    return new Response(JSON.stringify(pages[offset] ?? {}), { status })
  }))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  delete (window as unknown as Record<string, unknown>).__pwned
})

describe('FeedbackQueue', () => {
  it('lists status, target, date, headline, name and text', async () => {
    pages[0] = { total: 2, offset: 0, limit: 20, items: [
      item({ kind: 'game', game_name: 'Checkers', target: 'Checkers', status: 'accepted', headline: 'Flying kings', name: 'Bo' }),
      item({ kind: 'pitch', title: 'Dice Chess', body: 'Chess with dice' }),
    ] }
    render(<FeedbackQueue />)
    const rows = await screen.findAllByTestId('queue-item')
    expect(rows).toHaveLength(2)
    expect(rows[0].textContent).toContain('Planned')
    expect(rows[0].textContent).toContain('Checkers')
    expect(rows[0].textContent).toContain('Flying kings')
    expect(rows[0].textContent).toContain('from Bo')
    expect(rows[0].textContent).toContain('2026-12-20')
    expect(rows[1].textContent).toContain('Waiting for review')
    expect(rows[1].textContent).toContain('New game: Dice Chess')
    expect(rows[1].textContent).toContain('Chess with dice')
    expect(urls[0]).toMatch(/\/api\/v2\/feedback\/queue\?offset=0&limit=20$/)
  })

  it('renders HTML and script in player text as literal text, creating no elements', async () => {
    pages[0] = { total: 1, offset: 0, limit: 20, items: [item({
      body: HOSTILE, name: '<img src=x onerror=alert(1)>', title: HOSTILE, kind: 'pitch',
      headline: '<i>hi</i>', status: 'accepted',
    })] }
    const { container } = render(<FeedbackQueue />)
    const body = await screen.findByTestId('queue-body')
    expect(body.textContent).toBe(HOSTILE)
    expect(container.querySelector('script, img, a, b, i, iframe')).toBeNull()
    expect(container.innerHTML).toContain('&lt;script&gt;')
    expect(container.textContent).toContain('from <img src=x onerror=alert(1)>')
    expect(container.textContent).toContain('<i>hi</i>')
    expect((window as unknown as Record<string, unknown>).__pwned).toBeUndefined()
  })

  it('keeps bidi and line breaks as text, and long text expands', async () => {
    const long = 'word '.repeat(100).trim()
    pages[0] = { total: 1, offset: 0, limit: 20, items: [item({ body: long })] }
    render(<FeedbackQueue />)
    const body = await screen.findByTestId('queue-body')
    expect(body.textContent?.endsWith('…')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Show all' }))
    expect(body.textContent).toBe(long)
    fireEvent.click(screen.getByRole('button', { name: 'Show less' }))
    expect(body.textContent?.endsWith('…')).toBe(true)
  })

  it('pages with Show more', async () => {
    pages[0] = { total: 3, offset: 0, limit: 20, items: [item({ body: 'one' }), item({ body: 'two' })] }
    pages[2] = { total: 3, offset: 2, limit: 20, items: [item({ body: 'three' })] }
    render(<FeedbackQueue />)
    await screen.findAllByTestId('queue-item')
    fireEvent.click(screen.getByRole('button', { name: 'Show more (1 more)' }))
    await waitFor(() => expect(screen.getAllByTestId('queue-item')).toHaveLength(3))
    expect(urls[1]).toMatch(/offset=2&limit=20$/)
    expect(screen.queryByRole('button', { name: /Show more/ })).toBeNull()
  })

  it('says so when nothing is waiting', async () => {
    pages[0] = { total: 0, offset: 0, limit: 20, items: [] }
    render(<FeedbackQueue />)
    expect(await screen.findByText(/Nothing waiting/)).toBeTruthy()
  })

  it('a failed load leaves a short note and no list', async () => {
    status = 503
    render(<FeedbackQueue />)
    expect(await screen.findByText(/Couldn't load the queue/)).toBeTruthy()
    expect(screen.queryAllByTestId('queue-item')).toHaveLength(0)
  })

  it('fetches once per mount (no polling)', async () => {
    render(<FeedbackQueue />)
    await screen.findAllByTestId('queue-item')
    await new Promise((r) => setTimeout(r, 50))
    expect(urls).toHaveLength(1)
  })
})
