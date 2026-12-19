// @vitest-environment jsdom
// "Feedback on this" beside every art item (§12b): sends what shows at Send, re-tags on item change without losing
// the text, stays open after a send, renders names as text and never re-renders the page that owns the renderer.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ArtFeedback from './ArtFeedback'
import type { ArtRef } from './artRef'

const posts: unknown[] = []
let gets = 0
beforeEach(() => {
  posts.length = 0
  gets = 0
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.replace(/^.*\/api\/v2/, '')
    if (init?.method === 'POST') posts.push(JSON.parse(String(init.body)))
    else gets++
    if (path === '/identity/me') return new Response(JSON.stringify({ identity_id: 'a1', name: 'Ann', kind: 'alias' }), { status: 200 })
    if (path === '/feedback') return new Response(JSON.stringify({ id: 'f1' }), { status: 201 })
    return new Response('{}', { status: 404 })
  }))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

/** A stand-in for an art page: owns the item and what shows, counts its own renders. */
let pageRenders = 0
let setPage: (s: { item: string; name: string; clip: string | null }) => void = () => {}
const refCalls: ArtRef[] = []
function Page({ start = { item: 'fang-soldier-pike', name: 'Soldier with a pike', clip: null as string | null } }) {
  pageRenders++
  const [s, set] = useState(start)
  setPage = set
  return (
    <div>
      <div className="mng-view" />
      <aside className="mng-side">
        <ArtFeedback item={s.item} name={s.name} artRef={() => {
          const r: ArtRef = { page: 'menagerie', item: s.item, view: s.clip ? `clip=${s.clip}` : '' }
          refCalls.push(r)
          return r
        }} />
      </aside>
    </div>
  )
}
function renderPage(ui = <Page />) {
  pageRenders = 0
  refCalls.length = 0
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(<QueryClientProvider client={qc}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>)
}
const openIt = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Feedback on this' }))
  return (await screen.findByLabelText('Feedback')) as HTMLTextAreaElement
}

describe('ArtFeedback', () => {
  it('closed: one button, no request and no artRef call on load', () => {
    renderPage()
    expect(screen.getByRole('button', { name: 'Feedback on this' })).toBeTruthy()
    expect(screen.queryByLabelText('Feedback')).toBeNull()
    expect(gets).toBe(0)
    expect(refCalls).toHaveLength(0)
  })

  it('sends what shows at Send (art kind, page, item, view)', async () => {
    renderPage()
    const box = await openIt()
    expect(screen.getByText('Feedback on Soldier with a pike')).toBeTruthy()
    act(() => setPage({ item: 'fang-soldier-pike', name: 'Soldier with a pike', clip: 'pike-thrust' }))
    fireEvent.change(box, { target: { value: ' legs bend wrong ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }))
    await screen.findByText(/Thanks, Ann/)
    expect(posts).toEqual([{ kind: 'art', body: 'legs bend wrong', art_page: 'menagerie', art_item: 'fang-soldier-pike', art_view: 'clip=pike-thrust' }])
    expect(screen.getByText('Showing: clip=pike-thrust')).toBeTruthy()
  })

  it('stays open after a send, empty, and sends another', async () => {
    renderPage()
    const box = await openIt()
    fireEvent.change(box, { target: { value: 'one' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }))
    await screen.findByText(/Thanks, Ann/)
    const again = screen.getByLabelText('Feedback') as HTMLTextAreaElement
    expect(again.value).toBe('')
    fireEvent.change(again, { target: { value: 'two' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }))
    await waitFor(() => expect(posts).toHaveLength(2))
    expect((posts[1] as { body: string }).body).toBe('two')
  })

  it('switching item keeps the form open and the text, and re-tags it', async () => {
    renderPage()
    const box = await openIt()
    fireEvent.change(box, { target: { value: 'half typed' } })
    act(() => setPage({ item: 'fang-soldier-axe', name: 'Soldier with an axe', clip: null }))
    expect(screen.getByText('Feedback on Soldier with an axe')).toBeTruthy()
    expect((screen.getByLabelText('Feedback') as HTMLTextAreaElement).value).toBe('half typed')
    expect(refCalls[refCalls.length - 1]?.item).toBe('fang-soldier-axe')
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }))
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0]).toMatchObject({ art_item: 'fang-soldier-axe', body: 'half typed' })
  })

  it('typing 20 keys never re-renders the page (the renderer owner) nor asks it what shows', async () => {
    renderPage()
    const box = await openIt()
    const renders = pageRenders, calls = refCalls.length
    for (let i = 1; i <= 20; i++) fireEvent.change(box, { target: { value: 'x'.repeat(i) } })
    expect(box.value).toHaveLength(20)
    expect(pageRenders).toBe(renders)
    expect(refCalls).toHaveLength(calls)
  })

  it('a hostile item name is shown as text', async () => {
    const evil = '<img src=x onerror="window.__pwned=1">'
    const { container } = renderPage(<Page start={{ item: 'x', name: evil, clip: null }} />)
    await openIt()
    expect(screen.getByText(`Feedback on ${evil}`)).toBeTruthy()
    expect(container.querySelector('img')).toBeNull()
  })

  it('Cancel folds it back to the button', async () => {
    renderPage()
    await openIt()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Feedback on this' })).toBeTruthy()
  })

  it('a page report button (openKey) opens the form with the frame, and hears back after the send', async () => {
    let frame: string | null = null
    let sent = 0
    let bump: () => void = () => {}
    function Reporter() {
      const [k, setK] = useState(0)
      bump = () => { frame = 'frame=run:0.5 cam=1,2,3,0,1,0'; setK((n) => n + 1) }
      return <ArtFeedback item="werewolf" name="Werewolf" openKey={k} onSent={() => { sent++; frame = null }}
        artRef={() => ({ page: 'menagerie', item: 'werewolf', view: frame ?? '' })} />
    }
    renderPage(<Reporter />)
    expect(screen.getByRole('button', { name: 'Feedback on this' })).toBeTruthy()
    act(() => bump())
    const box = (await screen.findByLabelText('Feedback')) as HTMLTextAreaElement
    expect(screen.getByText('Showing: frame=run:0.5 cam=1,2,3,0,1,0')).toBeTruthy()
    fireEvent.change(box, { target: { value: 'elbow bends backwards' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }))
    await screen.findByText(/Thanks, Ann/)
    expect(posts).toEqual([{ kind: 'art', body: 'elbow bends backwards', art_page: 'menagerie', art_item: 'werewolf', art_view: 'frame=run:0.5 cam=1,2,3,0,1,0' }])
    expect(sent).toBe(1)
  })
})
