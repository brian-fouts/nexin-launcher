// @vitest-environment jsdom
// Sounds page (docs/matchmaker-spec.md §16 step 4, docs/tech/sounds-page.md S1-S4, B1, X1, X2): every game's sounds by
// game, one shared <audio> that loads nothing until a play, review flags + "To be replaced" tags in the side list,
// "Could not load" in the row and the stage panel (never over the page).
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from 'node:fs'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Sounds from './Sounds'
import { groupByGame, SOUND_HOSTS, SOUNDS, soundUrl, type Sound } from './soundsLogic'

// @ts-ignore: Node global (vitest runs from matchmaker-frontend/)
const src = (p: string): string => readFileSync(`${process.cwd()}/src/${p}`, 'utf8')

let playResult: () => Promise<void> | undefined
let play: ReturnType<typeof vi.fn>
let pause: ReturnType<typeof vi.fn>
let fetchSpy: ReturnType<typeof vi.fn>

beforeEach(() => {
  playResult = () => Promise.resolve()
  play = vi.fn(() => playResult())
  pause = vi.fn()
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (this: HTMLMediaElement) { return play() as Promise<void> })
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => pause())
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
  fetchSpy = vi.fn(async () => new Response('{}', { status: 404 }))
  vi.stubGlobal('fetch', fetchSpy)
  window.history.replaceState(null, '', '/sounds')
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

function show(path = '/sounds', props: { sounds?: Sound[] } = {}) {
  window.history.replaceState(null, '', path)
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}><MemoryRouter><Sounds {...props} /></MemoryRouter></QueryClientProvider>)
}
const audioEl = (c: HTMLElement) => c.querySelector('audio') as HTMLAudioElement
const row = (c: HTMLElement, id: string) => c.querySelector(`.mng-side .mng-pick[data-sound="${id}"]`) as HTMLElement
const bigButton = () => within(screen.getByTestId('snd-panel')).getAllByRole('button')[0]
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })

const flagged = SOUNDS.find((s) => s.review?.length)!
const replaced = SOUNDS.find((s) => s.replace && !s.review)!
// a sound whose game has other sounds, so the stage shows them
const pickable = SOUNDS.find((s) => s.games.length && groupByGame().find((g) => g.game === s.games[0])!.sounds.length > 2)!

const gameRow = (game: string) => screen.getByTestId(`snd-group-${game}`).querySelector('button.snd-game-row') as HTMLButtonElement

describe('lists every game as a nested menu (owner 2026-12-19)', () => {
  it('one row per game in order, with its count; only the picked sound\'s game is open', () => {
    const { container } = show()
    const groups = groupByGame()
    const rows = [...container.querySelectorAll('.mng-side .snd-game')]
    expect(rows.map((r) => r.querySelector('.snd-game-name')!.textContent)).toEqual(groups.map((g) => g.game))
    for (const g of groups.filter((x) => x.sounds.length)) expect(gameRow(g.game).querySelector('.snd-count')!.textContent, g.game).toBe(String(g.sounds.length))
    const first = groups.find((g) => g.sounds.length)!
    const open = rows.filter((r) => r.querySelector('button')?.getAttribute('aria-expanded') === 'true')
    expect(open.length).toBe(1)
    expect(open[0].getAttribute('data-testid')).toBe(`snd-group-${first.game}`)
    expect(container.querySelectorAll('.mng-side .mng-pick').length).toBe(first.sounds.length)
    expect(container.querySelector('.mng-side h2')).toBeNull()
  })

  it('a click opens a game (closing the other), a second click closes it; every sound is reachable', () => {
    const { container } = show()
    const seen = new Set<string>()
    for (const g of groupByGame().filter((x) => x.sounds.length)) {
      fireEvent.click(gameRow(g.game))
      if (gameRow(g.game).getAttribute('aria-expanded') !== 'true') fireEvent.click(gameRow(g.game)) // it was already open
      expect(gameRow(g.game).getAttribute('aria-expanded')).toBe('true')
      expect(container.querySelectorAll('.snd-game.open').length).toBe(1)
      const picks = [...screen.getByTestId(`snd-group-${g.game}`).querySelectorAll('.mng-pick')]
      expect(picks.length, g.game).toBe(g.sounds.length)
      for (const b of picks) seen.add(b.getAttribute('data-sound')!)
    }
    expect(seen.size).toBe(SOUNDS.length)
    const last = [...container.querySelectorAll('.snd-game.open button.snd-game-row')][0] as HTMLButtonElement
    fireEvent.click(last)
    expect(last.getAttribute('aria-expanded')).toBe('false')
    expect(container.querySelectorAll('.snd-game.open').length).toBe(0)
    expect(container.querySelectorAll('.mng-side .mng-pick').length).toBe(0)
  })

  it('the stage follows the open game: fresh load, and opening a game picks its first sound and sets ?sound=', () => {
    const { container } = show()
    const groups = groupByGame().filter((g) => g.sounds.length)
    const openName = () => container.querySelector('.snd-game.open .snd-game-name')?.textContent
    expect(openName()).toBe(groups[0].game)
    expect(within(screen.getByTestId('snd-panel')).getByText(`More from ${groups[0].game}`)).toBeTruthy()
    expect(screen.getByTestId('mng-title').textContent).toContain(groups[0].sounds[0].name)
    for (const g of groups.slice(1, 4)) {
      fireEvent.click(gameRow(g.game))
      expect(openName()).toBe(g.game)
      expect(screen.getByTestId('mng-title').textContent).toContain(g.sounds[0].name)
      expect(row(container, g.sounds[0].id).classList.contains('on')).toBe(true)
      expect(window.location.search).toBe(`?sound=${encodeURIComponent(g.sounds[0].id)}`)
      expect(within(screen.getByTestId('snd-panel')).getByText(`More from ${g.game}`)).toBeTruthy()
      expect([...container.querySelectorAll('.snd-others button')].map((b) => b.getAttribute('data-sound')))
        .toEqual(g.sounds.slice(1).map((s) => s.id))
    }
    // closing the open game keeps the stage as it was
    const title = screen.getByTestId('mng-title').textContent
    fireEvent.click(container.querySelector('.snd-game.open button.snd-game-row')!)
    expect(screen.getByTestId('mng-title').textContent).toBe(title)
  })

  it('a sound in several games: "More from" names the game it was picked in and lists that game\'s sounds', () => {
    const shared = SOUNDS.find((s) => s.games.length >= 2)!
    const { container } = show(`/sounds?sound=${shared.id}`)
    const [g0, g1] = shared.games
    expect(container.querySelector('.snd-game.open .snd-game-name')!.textContent).toBe(g0)
    expect(within(screen.getByTestId('snd-panel')).getByText(`More from ${g0}`)).toBeTruthy()
    fireEvent.click(gameRow(g1))
    fireEvent.click(screen.getByTestId(`snd-group-${g1}`).querySelector(`.mng-pick[data-sound="${shared.id}"]`)!)
    expect(screen.getByTestId('mng-title').textContent).toContain(shared.name)
    expect(within(screen.getByTestId('snd-panel')).getByText(`More from ${g1}`)).toBeTruthy()
    const g1Others = groupByGame().find((g) => g.game === g1)!.sounds.filter((s) => s.id !== shared.id).map((s) => s.id)
    expect([...container.querySelectorAll('.snd-others button')].map((b) => b.getAttribute('data-sound'))).toEqual(g1Others)
  })

  it('a game with no sounds (Checkers) is a plain row with "no sounds yet" inline: nothing to open', () => {
    const { container } = show()
    const el = screen.getByTestId('snd-group-Checkers')
    expect(el.classList.contains('empty')).toBe(true)
    expect(el.querySelector('button, [aria-expanded]')).toBeNull()
    expect(el.querySelector('.snd-game-meta')!.textContent).toBe('no sounds yet')
    expect(el.querySelector('.snd-count')).toBeNull()
    const before = container.querySelectorAll('.snd-game.open').length
    fireEvent.click(el.querySelector('.snd-game-row')!)
    expect(container.querySelectorAll('.snd-game.open').length).toBe(before)
    expect(el.querySelector('.snd-game-sounds, .mng-pick')).toBeNull()
  })

  it('badges never split over two lines: Review and To be replaced are nowrap chips', () => {
    const css = src('pages/menagerie.css')
    const rules = css.match(/\n[^{}\n]*\.mng-(flag|replace)\b[^{]*\{[^}]*\}/g) ?? []
    for (const cls of ['.mng-flag', '.mng-replace']) {
      const own = rules.filter((r) => new RegExp(`\\${cls}\\b`).test(r.split('{')[0]))
      expect(own.some((r) => /white-space: nowrap/.test(r)), cls).toBe(true)
      expect(own.some((r) => /display: inline-block/.test(r)), cls).toBe(true)
      for (const r of own) expect(r, cls).not.toMatch(/white-space: (normal|pre-wrap)|overflow-wrap: anywhere/)
    }
  })

  it('game names never break mid-word: the name is its own element, styled to wrap only at spaces', () => {
    show()
    const longest = groupByGame().map((g) => g.game).sort((a, b) => b.length - a.length)[0]
    const name = screen.getByTestId(`snd-group-${longest}`).querySelector('.snd-game-name')!
    expect(name.textContent).toBe(longest)
    expect(name.childNodes.length).toBe(1)
    expect(name.textContent).not.toMatch(/[\u00ad\u200b]/)
    // the markers and count are siblings of the title, so they never squeeze the name
    expect(name.closest('.snd-game-meta')).toBeNull()
    const css = src('pages/menagerie.css')
    const rule = (sel: string) => (css.match(new RegExp(`\\n\\${sel} \\{([^}]*)\\}`)) ?? [])[1] ?? ''
    expect(rule('.snd-game-name')).toMatch(/word-break: normal/)
    expect(rule('.snd-game-name')).toMatch(/overflow-wrap: normal/)
    expect(rule('.snd-game-name')).toMatch(/hyphens: manual/)
    expect(rule('.snd-game-row')).toMatch(/flex-wrap: wrap/)
    expect(rule('.snd-game-meta')).toMatch(/margin-left: auto/)
    for (const r of css.match(/\n\.snd-game[^{]*\{[^}]*\}/g) ?? []) expect(r).not.toMatch(/overflow-wrap: (anywhere|break-word)|word-break: break-all|hyphens: auto/)
  })

  it('?sound= opens that sound\'s game, with its row on', () => {
    const s = SOUNDS.find((x) => x.games.length && x.games[0] !== groupByGame().find((g) => g.sounds.length)!.game)!
    const { container } = show(`/sounds?sound=${s.id}`)
    expect(gameRow(s.games[0]).getAttribute('aria-expanded')).toBe('true')
    expect(container.querySelectorAll('.snd-game.open').length).toBe(1)
    expect(row(container, s.id).classList.contains('on')).toBe(true)
  })

  it('game rows carry a Review flag / To be replaced tag when any of their sounds do', () => {
    show()
    for (const g of groupByGame()) {
      const r = screen.getByTestId(`snd-group-${g.game}`).querySelector('.snd-game-row')!
      expect(!!r.querySelector('.mng-flag'), g.game).toBe(g.sounds.some((s) => s.review?.length))
      expect(!!r.querySelector('.mng-replace'), g.game).toBe(g.sounds.some((s) => s.replace))
    }
    // flagged sounds sit in Needs review at the top (owner 2026-12-20), so that row carries the flag
    expect(gameRow('Needs review').querySelector('.mng-flag')!.textContent).toBe('Review')
    expect(screen.getAllByTestId(/^snd-group-/)[0].dataset.testid).toBe('snd-group-Needs review')
    expect(screen.getByTestId('snd-group-Checkers').querySelector('.mng-flag, .mng-replace')).toBeNull()
    cleanup()
    show('/sounds', { sounds: SOUNDS.map((x) => ({ ...x, review: undefined, replace: undefined })) })
    expect(document.querySelectorAll('.snd-game-row .mng-flag, .snd-game-row .mng-replace').length).toBe(0)
  })
})

describe('playback (S1-S4)', () => {
  it('S1/S2/S3: one <audio preload="none">, no crossorigin, no src and no /sfx/ request on load', () => {
    const { container } = show()
    expect(container.querySelectorAll('audio').length).toBe(1)
    const a = audioEl(container)
    expect(a.getAttribute('preload')).toBe('none')
    expect(a.hasAttribute('crossorigin')).toBe(false)
    expect(a.hasAttribute('src')).toBe(false)
    expect(container.querySelectorAll('source').length).toBe(0)
    expect(play).not.toHaveBeenCalled()
    expect(fetchSpy.mock.calls.some(([u]) => String(u).includes('/sfx/'))).toBe(false)
    expect(src('pages/Sounds.tsx')).not.toMatch(/AudioContext|new Audio\(|fetch\(|crossOrigin|crossorigin=/)
  })

  it('play sets the src to the sound URL; the button reads Stop; Stop pauses and clears the src', async () => {
    const { container } = show(`/sounds?sound=${pickable.id}`)
    expect(bigButton().textContent).toContain('Play')
    expect(bigButton().getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(bigButton())
    const a = audioEl(container)
    expect(a.getAttribute('src')).toBe(soundUrl(pickable, window.location))
    expect(play).toHaveBeenCalledTimes(1)
    expect(bigButton().textContent).toContain('Stop')
    expect(bigButton().getAttribute('aria-pressed')).toBe('true')
    expect(bigButton().classList.contains('on')).toBe(true)
    fireEvent.click(bigButton())
    expect(pause).toHaveBeenCalled()
    expect(a.hasAttribute('src')).toBe(false)
    expect(bigButton().textContent).toContain('Play')
    await flush()
  })

  it('a second play stops the first and plays the new one', async () => {
    const { container } = show(`/sounds?sound=${pickable.id}`)
    fireEvent.click(bigButton())
    const other = container.querySelector('.snd-others button') as HTMLButtonElement
    const otherId = other.getAttribute('data-sound')!
    pause.mockClear()
    fireEvent.click(other)
    const a = audioEl(container)
    expect(pause).toHaveBeenCalled()
    expect(a.getAttribute('src')).toBe(soundUrl(SOUNDS.find((s) => s.id === otherId)!, window.location))
    expect(bigButton().textContent).toContain('Play')
    expect(other.getAttribute('aria-pressed')).toBe('true')
    await flush()
  })

  it('the end of the sound clears the src; leaving the page too', async () => {
    const { container, unmount } = show(`/sounds?sound=${pickable.id}`)
    const a = audioEl(container)
    fireEvent.click(bigButton())
    fireEvent(a, new Event('ended'))
    expect(a.hasAttribute('src')).toBe(false)
    expect(bigButton().textContent).toContain('Play')
    fireEvent.click(bigButton())
    expect(a.hasAttribute('src')).toBe(true)
    pause.mockClear()
    unmount()
    expect(pause).toHaveBeenCalled()
    expect(a.hasAttribute('src')).toBe(false)
    await flush()
  })

  it('S4: an error event says "Could not load" in that row and the stage panel only, never over the page', async () => {
    const { container } = show(`/sounds?sound=${pickable.id}`)
    fireEvent.click(bigButton())
    fireEvent(audioEl(container), new Event('error'))
    const msgs = screen.getAllByText('Could not load')
    for (const m of msgs) expect(m.closest('.snd-panel, .mng-pick')).toBeTruthy()
    expect(within(screen.getByTestId('snd-panel')).getByText('Could not load')).toBeTruthy()
    expect(within(row(container, pickable.id)).getByText('Could not load')).toBeTruthy()
    const otherRows = [...container.querySelectorAll('.mng-side .mng-pick')].filter((b) => b.getAttribute('data-sound') !== pickable.id)
    expect(otherRows.some((b) => b.textContent!.includes('Could not load'))).toBe(false)
    expect(audioEl(container).hasAttribute('src')).toBe(false)
    expect(bigButton().textContent).toContain('Play')
    // a new play clears the mark
    fireEvent.click(bigButton())
    expect(screen.queryAllByText('Could not load').length).toBe(0)
    await flush()
  })

  it('S4: a rejected play() (autoplay blocked) marks only that sound, no unhandled rejection', async () => {
    const unhandled = vi.fn()
    // @ts-ignore: Node global
    process.on('unhandledRejection', unhandled)
    playResult = () => Promise.reject(new DOMException('blocked', 'NotAllowedError'))
    const { container } = show(`/sounds?sound=${pickable.id}`)
    fireEvent.click(bigButton())
    await flush()
    expect(within(row(container, pickable.id)).getByText('Could not load')).toBeTruthy()
    expect(within(screen.getByTestId('snd-panel')).getByText('Could not load')).toBeTruthy()
    await flush()
    // @ts-ignore: Node global
    process.off('unhandledRejection', unhandled)
    expect(unhandled).not.toHaveBeenCalled()
  })

  it('a play cut short by a second play (its promise rejects) does not mark it', async () => {
    let reject!: (e: unknown) => void
    playResult = () => new Promise((_, r) => { reject = r })
    const { container } = show(`/sounds?sound=${pickable.id}`)
    fireEvent.click(bigButton())
    const first = reject
    playResult = () => Promise.resolve()
    fireEvent.click(container.querySelector('.snd-others button')!)
    first(new DOMException('interrupted', 'AbortError'))
    await flush()
    expect(screen.queryAllByText('Could not load').length).toBe(0)
  })
})

describe('review flags and "To be replaced"', () => {
  it('a flagged row shows Review + its bullets in the side list; the title line has the flag first', () => {
    const { container } = show(`/sounds?sound=${flagged.id}`)
    const r = row(container, flagged.id)
    expect(r.querySelector('em.mng-flag')!.textContent).toBe('Review')
    expect([...r.querySelectorAll('ul.mng-review li')].map((li) => li.textContent)).toEqual(flagged.review)
    const title = screen.getByTestId('mng-title')
    expect(title.firstElementChild!.classList.contains('mng-flag')).toBe(true)
    expect(title.textContent).toContain(flagged.name)
    expect(title.textContent).toContain(flagged.usedFor)
  })

  it('removing review removes the flag and the bullets', () => {
    const { container } = show(`/sounds?sound=${flagged.id}`, { sounds: SOUNDS.map((s) => ({ ...s, review: undefined })) })
    expect(container.querySelectorAll('.mng-flag').length).toBe(0)
    expect(container.querySelectorAll('ul.mng-review').length).toBe(0)
  })

  it('a to-be-replaced row has its own .mng-replace tag (not the Review flag); the stage shows the reason', () => {
    const { container } = show(`/sounds?sound=${replaced.id}`)
    const tag = row(container, replaced.id).querySelector('.mng-replace')!
    expect(tag.textContent).toBe('To be replaced')
    expect(tag.classList.contains('mng-flag')).toBe(false)
    expect(row(container, replaced.id).querySelector('.mng-flag')).toBeNull()
    expect(within(screen.getByTestId('snd-panel')).getByText(replaced.replace!)).toBeTruthy()
    const css = src('pages/menagerie.css')
    const rule = (sel: string) => (css.match(new RegExp(`\\n\\${sel} \\{([^}]*)\\}`)) ?? [])[1] ?? ''
    expect(rule('.mng-replace')).toMatch(/background/)
    expect(rule('.mng-replace')).not.toBe(rule('.mng-flag'))
    expect(rule('.mng-replace')).not.toMatch(/var\(--warning\)/)
  })
})

describe('shown text is plain words for a human (art review 2026-12-19)', () => {
  const shown = (x: Sound) => [x.usedFor, x.source, x.replace ?? '', ...(x.review ?? [])]
  it('no file names, script paths or commit hashes in use, source, reasons or review bullets', () => {
    for (const x of SOUNDS) for (const t of shown(x)) {
      expect(t, x.id).not.toMatch(/\.(ts|tsx|js|mjs|py|json|sh|wav|mp3|m4a)\b/)
      expect(t, x.id).not.toContain('/')
      expect(t, x.id).not.toMatch(/\b[0-9a-f]{7,8}\b/)
      expect(t, x.id).not.toMatch(/copy of the|soft_set|\bFILES\b/)
      expect(t, x.id).not.toMatch(/\blayer|\bCtF\b|\(pitched/)
    }
  })
  it('review bullets do not repeat the caption; replace reasons are one short sentence, not owner quotes', () => {
    for (const x of SOUNDS) {
      for (const b of x.review ?? []) {
        expect(b, x.id).not.toMatch(/^new:/)
        expect(b, x.id).not.toBe(x.usedFor)
      }
      if (x.replace) {
        expect(x.replace.length, x.id).toBeLessThanOrEqual(80)
        expect(x.replace, x.id).not.toMatch(/owner:|"/)
      }
    }
  })
  it('the guard catches the old style', () => {
    for (const t of ['game starts (main.ts)', 'cut and tuned by tools/sfx/soft_set.py', 'gone (9826b80d)']) {
      expect(/\.(ts|py)\b|\/|\b[0-9a-f]{7,8}\b/.test(t), t).toBe(true)
    }
  })
})

describe('layout', () => {
  it('mng header with h1 "Sounds" and a next-page link; stage = title line, then the panel', () => {
    const { container } = show(`/sounds?sound=${pickable.id}`)
    const h1 = container.querySelector('.mng-head h1')!
    expect(h1.firstChild!.textContent!.trim()).toBe('Sounds')
    expect(h1.querySelector('a.mng-link')!.textContent).toMatch(/→$/)
    const stage = container.querySelector('.mng-body > section.mng-stage')!
    expect(stage.children[0].getAttribute('data-testid')).toBe('mng-title')
    expect(stage.children[1].getAttribute('data-testid')).toBe('snd-panel')
  })

  it('the panel: big play button, games, use, source; then the game\'s other sounds (never empty)', () => {
    const { container } = show(`/sounds?sound=${pickable.id}`)
    const panel = screen.getByTestId('snd-panel')
    expect(bigButton().classList.contains('snd-play')).toBe(true)
    const text = panel.textContent!
    for (const t of [pickable.games.join(', '), pickable.usedFor, pickable.source]) expect(text).toContain(t)
    const game = pickable.games[0]
    const others = groupByGame().find((g) => g.game === game)!.sounds.filter((s) => s.id !== pickable.id)
    const minis = [...container.querySelectorAll('.snd-others button')].map((b) => b.getAttribute('data-sound'))
    expect(minis).toEqual(others.map((s) => s.id))
    expect(within(panel).getByText(`More from ${game}`)).toBeTruthy()
  })

  it('picking a row in another game shows that game\'s other sounds and puts ?sound= in the address', () => {
    const { container } = show()
    const g = groupByGame().find((x) => x.sounds.length > 1 && x.game !== groupByGame()[0].game)!
    const s = g.sounds[1]
    fireEvent.click(gameRow(g.game))
    fireEvent.click(screen.getByTestId(`snd-group-${g.game}`).querySelector(`.mng-pick[data-sound="${s.id}"]`)!)
    expect(screen.getByTestId('mng-title').textContent).toContain(s.name)
    expect(within(screen.getByTestId('snd-panel')).getByText(`More from ${g.game}`)).toBeTruthy()
    expect(container.querySelectorAll('.snd-others button').length).toBe(g.sounds.length - 1)
    expect(window.location.search).toBe(`?sound=${encodeURIComponent(s.id)}`)
  })

  it('nothing is drawn over the stage: no overlay elements, no absolute/fixed Sounds styles', () => {
    const { container } = show()
    expect(container.querySelector('.mng-loading, .mng-hint, .mng-view')).toBeNull()
    const css = src('pages/menagerie.css')
    const rules = css.match(/\n\.(snd-[\w-]+|mng-replace)[^{]*\{[^}]*\}/g) ?? []
    expect(rules.length).toBeGreaterThan(3)
    for (const r of rules) expect(r).not.toMatch(/position:\s*(absolute|fixed)/)
  })

  it('review sits with the sound (owner 2026-12-20): what to listen for and "Feedback on this" in the stage panel, right after Play', () => {
    const { container } = show(`/sounds?sound=${flagged.id}`)
    const panel = screen.getByTestId('snd-panel')
    const review = screen.getByTestId('snd-review')
    expect(review.parentElement).toBe(panel)
    expect(within(review).getByTestId('art-feedback')).toBeTruthy()
    expect(container.querySelector('.mng-side [data-testid="art-feedback"]')).toBeNull()
    // before the facts and "More from", so it is on screen without scrolling
    expect(review.compareDocumentPosition(panel.querySelector('.snd-facts')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(panel.querySelector('.snd-actions .snd-play')).toBeTruthy()
    for (const b of flagged.review!) expect(within(review).getByText(b)).toBeTruthy()
  })

  it('an unflagged sound has no "Listen for" note but keeps its feedback box', () => {
    show(`/sounds?sound=${replaced.id}`)
    const review = screen.getByTestId('snd-review')
    expect(review.querySelector('.snd-listen')).toBeNull()
    expect(within(review).getByTestId('art-feedback')).toBeTruthy()
  })
})

describe('Approve (owner 2026-12-20: "there should be an approve button")', () => {
  const asStaff = (staff: boolean) => fetchSpy.mockImplementation(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/identity/me')) return new Response(JSON.stringify({ identity_id: 'alias-1', name: 'Owner', kind: 'alias', ...(staff ? { staff: true } : {}) }), { status: 200 })
    if (url.endsWith('/art/approvals')) return new Response('[]', { status: 200 })
    if (url.endsWith('/art/approve') && init?.method === 'POST') return new Response(JSON.stringify({ id: 'x', created: true }), { status: 201 })
    return new Response('{}', { status: 404 })
  })

  it('staff see Approve next to Play on a flagged sound; a press approves that sound', async () => {
    asStaff(true)
    show(`/sounds?sound=${flagged.id}`)
    const btn = await within(screen.getByTestId('snd-panel')).findByRole('button', { name: 'Approve' })
    expect(btn.closest('.snd-actions')).toBeTruthy()
    fireEvent.click(btn)
    await within(screen.getByTestId('snd-panel')).findByRole('button', { name: '✓ Approved' })
    const post = fetchSpy.mock.calls.find(([u, i]) => String(u).endsWith('/art/approve') && i?.method === 'POST')!
    expect(JSON.parse(post[1].body)).toEqual({ art_page: 'sounds', art_item: flagged.id })
    expect(within(screen.getByTestId('snd-panel')).getByRole('button', { name: '✓ Approved' })).toHaveProperty('disabled', true)
  })

  it('no Approve on an unflagged sound, nor for non-staff', async () => {
    asStaff(true)
    show(`/sounds?sound=${replaced.id}`)
    await flush()
    expect(screen.queryByTestId('approve')).toBeNull()
    cleanup()
    asStaff(false)
    show(`/sounds?sound=${flagged.id}`)
    await flush()
    expect(screen.queryByTestId('approve')).toBeNull()
  })
})

describe('deep links and hosts (X1, X2)', () => {
  it('?sound= scrolls the picked row into view; a plain open does not scroll', () => {
    const scroll = vi.fn()
    // @ts-ignore: jsdom has no scrollIntoView
    HTMLElement.prototype.scrollIntoView = scroll
    try {
      show()
      expect(scroll).not.toHaveBeenCalled()
      cleanup()
      const { container } = show(`/sounds?sound=${replaced.id}`)
      expect(scroll).toHaveBeenCalledTimes(1)
      expect(scroll.mock.contexts[0]).toBe(container.querySelector(`.mng-side .mng-pick[data-sound="${replaced.id}"]`))
      expect(scroll.mock.calls[0][0]).toEqual({ block: 'nearest' })
    } finally {
      // @ts-ignore
      delete HTMLElement.prototype.scrollIntoView
    }
  })

  it('?sound= opens a catalogue id; an unknown or hostile id opens the default', () => {
    show(`/sounds?sound=${replaced.id}`)
    expect(screen.getByTestId('mng-title').textContent).toContain(replaced.name)
    cleanup()
    const first = groupByGame().find((g) => g.sounds.length)!.sounds[0]
    for (const q of ['nope', '<img src=x onerror=alert(1)>', 'arcade.anvil.mp3']) {
      const { container } = show(`/sounds?sound=${encodeURIComponent(q)}`)
      expect(screen.getByTestId('mng-title').textContent).toContain(first.name)
      expect(container.querySelector('img')).toBeNull()
      cleanup()
    }
  })

  it('every sound URL points at one of the three game hosts, live and local', () => {
    const live = new Set(Object.values(SOUND_HOSTS).map((h) => `${h.sub}.loki-console.com`))
    const local = new Set(Object.values(SOUND_HOSTS).map((h) => `localhost:${h.devPort}`))
    for (const s of SOUNDS) {
      expect(live.has(new URL(soundUrl(s, { protocol: 'https:', hostname: 'matchmaker.loki-console.com' })).host), s.id).toBe(true)
      expect(local.has(new URL(soundUrl(s, { protocol: 'http:', hostname: 'localhost' })).host), s.id).toBe(true)
    }
  })
})

describe('route (B1)', () => {
  it('Sounds is a lazy route right after Effects in the Art menu', () => {
    const app = src('App.tsx')
    const nav = src('navMenus.ts')
    expect(app).toMatch(/const Sounds = lazy\(\(\) => import\('\.\/pages\/Sounds'\)\)/)
    expect(app).not.toMatch(/import Sounds from/)
    expect(app).toMatch(/path="\/sounds"/)
    expect(nav.indexOf("label: 'Sounds'")).toBeGreaterThan(nav.indexOf("label: 'Effects'"))
    expect(nav.indexOf("label: 'Sounds'")).toBeLessThan(nav.indexOf("label: 'Credits'"))
  })
})
