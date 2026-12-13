// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../v2/api'
import FeedbackForm from './FeedbackForm'
import FeedbackPage from './FeedbackPage'
import { feedbackErrorMessage, feedbackFormError, feedbackInput } from './feedbackLogic'

const HOSTILE = '<img src=x onerror=alert(1)>'
let identity: unknown
let feedbackStatus: number
let feedbackDetail: string
const posts: { path: string; body: unknown; headers: Record<string, string> }[] = []

beforeEach(() => {
  posts.length = 0
  identity = { identity_id: 'alias-1', name: 'Ann', kind: 'alias' }
  feedbackStatus = 201
  feedbackDetail = ''
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.replace(/^.*\/api\/v2/, '')
    if (init?.method === 'POST') posts.push({ path, body: JSON.parse(String(init.body)), headers: init.headers as Record<string, string> })
    if (path === '/identity/me') return identity ? new Response(JSON.stringify(identity), { status: 200 }) : new Response(null, { status: 204 })
    if (path === '/identity/alias') {
      identity = { identity_id: 'alias-2', name: 'Bo', kind: 'alias' }
      return new Response(JSON.stringify(identity), { status: 201 })
    }
    if (path === '/feedback') {
      return new Response(JSON.stringify(feedbackStatus === 201 ? { id: 'f1' } : { detail: feedbackDetail }), { status: feedbackStatus })
    }
    return new Response('{}', { status: 404 })
  }))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function renderIt(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(<QueryClientProvider client={qc}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>)
}

const feedbackPosts = () => posts.filter((p) => p.path === '/feedback')

describe('FeedbackForm', () => {
  it('platform: posts kind + body only as JSON and thanks the player by name', async () => {
    renderIt(<FeedbackPage />)
    fireEvent.change(await screen.findByLabelText('Feedback'), { target: { value: '  Dark mode please  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }))
    expect(await screen.findByText('Thanks, Ann! We read every one.')).toBeTruthy()
    expect(feedbackPosts()).toEqual([{ path: '/feedback', body: { kind: 'platform', body: 'Dark mode please' },
      headers: expect.objectContaining({ 'Content-Type': 'application/json' }) }])
  })

  it('game: sends the game name', async () => {
    renderIt(<FeedbackForm kind="game" gameName="Checkers" />)
    expect(await screen.findByText('Feedback on Checkers')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Feedback'), { target: { value: 'Flying kings' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }))
    await screen.findByText(/Thanks, Ann/)
    expect(feedbackPosts()[0].body).toEqual({ kind: 'game', body: 'Flying kings', game_name: 'Checkers' })
  })

  it('pitch: needs a game name and an idea, then sends both', async () => {
    renderIt(<FeedbackForm kind="pitch" />)
    fireEvent.change(await screen.findByLabelText('Idea'), { target: { value: 'Chess with dice' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send pitch' }))
    expect(await screen.findByText('Give your game a name.')).toBeTruthy()
    expect(feedbackPosts()).toHaveLength(0)
    fireEvent.change(screen.getByLabelText('Game name'), { target: { value: 'Dice Chess' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send pitch' }))
    await screen.findByText(/Thanks, Ann/)
    expect(feedbackPosts()[0].body).toEqual({ kind: 'pitch', body: 'Chess with dice', title: 'Dice Chess' })
  })

  it('empty feedback is not sent', async () => {
    renderIt(<FeedbackForm kind="platform" />)
    fireEvent.change(await screen.findByLabelText('Feedback'), { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }))
    expect(await screen.findByText('Write something first.')).toBeTruthy()
    expect(feedbackPosts()).toHaveLength(0)
  })

  it('without a name, the alias prompt comes first, then the form', async () => {
    identity = null
    renderIt(<FeedbackPage />)
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Bo' } })
    expect(screen.queryByLabelText('Feedback')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Play as this name' }))
    fireEvent.change(await screen.findByLabelText('Feedback'), { target: { value: 'Hi' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }))
    expect(await screen.findByText('Thanks, Bo! We read every one.')).toBeTruthy()
  })

  it.each([
    [429, '', "You've sent a lot of feedback lately. Try again in a few minutes."],
    [400, 'Pick a game that is running right now.', 'Pick a game that is running right now.'],
    [503, 'Feedback is full, try later.', 'Feedback is full right now. Please try again later.'],
    [413, '', "That's too long. Keep it under 2000 characters."],
    [403, '', 'Feedback can only be sent from the Nexin launcher.'],
    [415, '', "Couldn't send that. Reload the page and try again."],
  ])('%i shows a friendly message and keeps the text', async (status, detail, message) => {
    feedbackStatus = status
    feedbackDetail = detail
    renderIt(<FeedbackForm kind="platform" />)
    fireEvent.change(await screen.findByLabelText('Feedback'), { target: { value: 'Hello' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }))
    expect((await screen.findByRole('alert')).textContent).toBe(message)
    expect((screen.getByLabelText('Feedback') as HTMLTextAreaElement).value).toBe('Hello')
  })

  it('hostile names and game names render as text', async () => {
    identity = { identity_id: 'alias-1', name: HOSTILE + '‮', kind: 'alias' }
    const { container } = renderIt(<FeedbackForm kind="game" gameName={HOSTILE} />)
    expect(await screen.findByText(`Feedback on ${HOSTILE}`)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Feedback'), { target: { value: HOSTILE } })
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }))
    await waitFor(() => expect(container.textContent).toContain(`Thanks, ${HOSTILE}‮!`))
    expect(container.querySelector('img')).toBeNull()
  })
})

describe('feedbackLogic', () => {
  it('only sends the keys each kind uses', () => {
    expect(feedbackInput('platform', ' a ', 'T', 'G')).toEqual({ kind: 'platform', body: 'a' })
    expect(feedbackInput('game', 'a', 'T', 'G')).toEqual({ kind: 'game', body: 'a', game_name: 'G' })
    expect(feedbackInput('pitch', 'a', ' T ', 'G')).toEqual({ kind: 'pitch', body: 'a', title: 'T' })
  })
  it('checks lengths', () => {
    expect(feedbackFormError('platform', 'x'.repeat(2000))).toBeNull()
    expect(feedbackFormError('platform', 'x'.repeat(2001))).toMatch(/2000/)
    expect(feedbackFormError('pitch', 'x', 'T'.repeat(81))).toMatch(/80/)
  })
  it('network errors get a message too', () => {
    expect(feedbackErrorMessage(new TypeError('Failed to fetch'))).toMatch(/connection/)
    expect(feedbackErrorMessage(new ApiError(401, 'x'))).toBe('Pick a name first.')
    expect(feedbackErrorMessage(new ApiError(500, 'Traceback...'))).not.toContain('Traceback')
  })
})
