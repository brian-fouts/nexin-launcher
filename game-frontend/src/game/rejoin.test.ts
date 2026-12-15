// Rejoin standard item 9 for Checkers (docs/tech/rejoin.md R3, R5): reload with a used ticket -> exactly one hop; no
// `ticket` in the URL after the first state but `session_id` kept; the guard blocks a second hop within 30 s; notices
// land in the status line above the board, nothing over it, no "resume" text; nginx sends Referrer-Policy.
import { beforeAll, describe, expect, it } from 'vitest'
import { LAUNCHER_URL } from './protocol'
import {
  ENDED_TEXT, HOP_FAILED_TEXT, HOP_GUARD_MS, LOST_TEXT, afterNoTicket, bootRejoin, dropTicket, hopUrl, isEnded,
  stripTicket,
} from './rejoin'

let fs: { readFileSync: (p: URL, e: string) => string }
beforeAll(async () => {
  // @ts-ignore: @types/node isn't installed here; vitest runs in node
  fs = await import('node:fs')
})
const read = (rel: string): string => fs.readFileSync(new URL(rel, import.meta.url), 'utf8')

const SID = '0b6f3c1e-8a2d-4f5e-9c7b-1d2e3f4a5b6c'
const HOP = `https://matchmaker.loki-console.com/rejoin/${SID}`

class Store {
  m = new Map<string, string>()
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null }
  setItem(k: string, v: string) { this.m.set(k, v) }
}

describe('R3: the ticket leaves the URL on the first state, session_id stays', () => {
  it('stripTicket keeps the path and session_id', () => {
    expect(stripTicket(`https://game.loki-console.com/checkers?ticket=abc.def&session_id=${SID}`))
      .toBe(`/checkers?session_id=${SID}`)
    expect(stripTicket(`https://game.loki-console.com/checkers?session_id=${SID}`)).toBeNull()
  })

  it("dropTicket replaces the URL once and keeps react-router's history state", () => {
    const calls: unknown[][] = []
    const hist = { state: { key: 'k1', idx: 0 }, replaceState: (...a: unknown[]) => { calls.push(a) } }
    expect(dropTicket({ href: `https://game.loki-console.com/checkers?ticket=t&session_id=${SID}` }, hist)).toBe(true)
    expect(dropTicket({ href: `https://game.loki-console.com/checkers?session_id=${SID}` }, hist)).toBe(false)
    expect(calls).toEqual([[{ key: 'k1', idx: 0 }, '', `/checkers?session_id=${SID}`]])
  })

  it('Checkers.tsx drops the ticket first thing on the first state and reads the socket URL once', () => {
    const page = read('../pages/Checkers.tsx')
    const at = page.indexOf("if (msg.type === 'state' && !welcomed) {")
    expect(at).toBeGreaterThan(0)
    expect(page.slice(at).split('\n')[1].trim().startsWith('dropTicket()')).toBe(true)
    expect(page).toContain('const [{ url, sessionId }] = useState(() => ({')
  })
})

describe("R5: one hop to the launcher's /rejoin/<id>, guarded", () => {
  it('the hop URL is the launcher origin + /rejoin/ + a UUID, nothing else', () => {
    expect(hopUrl(LAUNCHER_URL, SID)).toBe(HOP)
    for (const bad of ['', 'abc', `${SID}/../x`, 'https://evil.com', SID.toUpperCase(), `${SID}?x=1`]) {
      expect(hopUrl(LAUNCHER_URL, bad)).toBeNull()
    }
  })

  it('reload with a used ticket -> exactly one hop; a second within 30 s -> the notice', () => {
    const s = new Store()
    expect(afterNoTicket(SID, 'Ticket already used.', LAUNCHER_URL, s, 1_000_000)).toEqual({ kind: 'hop', url: HOP })
    expect(afterNoTicket(SID, 'Ticket already used.', LAUNCHER_URL, s, 1_000_000 + HOP_GUARD_MS - 1))
      .toEqual({ kind: 'notice', text: HOP_FAILED_TEXT })
    expect(afterNoTicket(SID, '', LAUNCHER_URL, s, 1_000_000 + HOP_GUARD_MS).kind).toBe('hop')
  })

  it('a load with session_id and no ticket hops once (main.tsx); with a ticket or a bad id it does not', () => {
    const s = new Store()
    expect(bootRejoin(`?ticket=t&session_id=${SID}`, LAUNCHER_URL, s, 5)).toEqual({ kind: 'none' })
    expect(bootRejoin('', LAUNCHER_URL, s, 5)).toEqual({ kind: 'none' })
    expect(bootRejoin('?session_id=https://evil.com', LAUNCHER_URL, s, 5)).toEqual({ kind: 'none' })
    expect(bootRejoin(`?session_id=${SID}`, LAUNCHER_URL, s, 5)).toEqual({ kind: 'hop', url: HOP })
    expect(bootRejoin(`?session_id=${SID}`, LAUNCHER_URL, s, 6)).toEqual({ kind: 'notice', text: HOP_FAILED_TEXT })
    const main = read('../main.tsx')
    expect(main).toContain('bootRejoin(window.location.search, LAUNCHER_URL, sessionStorage, Date.now())')
    expect(main).toContain("if (next.kind === 'hop') nav.replace(next.url)")
  })

  it('an ended game never hops', () => {
    const s = new Store()
    for (const m of ['This session is over.', 'This game is gone.', 'This game has ended.']) {
      expect(isEnded(m)).toBe(true)
      expect(afterNoTicket(SID, m, LAUNCHER_URL, s, 5)).toEqual({ kind: 'notice', text: ENDED_TEXT })
    }
    expect(s.m.size).toBe(0)
  })

  it('only an error before the first state is a refused ticket (later errors are shown, never hop)', () => {
    const page = read('../pages/Checkers.tsx')
    expect(page).toContain("if (msg.type === 'error' && !welcomed) {")
    expect(page).toContain('afterNoTicket(sessionId, msg.message, LAUNCHER_URL, sessionStorage, Date.now())')
  })
})

describe('notices land in the status line above the board, nothing over it', () => {
  it('every notice is inside the .hud-status line, which comes before the board', () => {
    const page = read('../pages/Checkers.tsx')
    const at = page.indexOf('<p className="hud-status" role="status"')
    const end = page.indexOf('</p>', at)
    const slot = page.slice(at, end)
    for (const s of ['{boot.notice}', '{error}', '{LOST_TEXT}', 'Connecting…']) expect(slot).toContain(s)
    expect(at).toBeLessThan(page.indexOf('<canvas'))
    expect(page.match(/badge-error/g)!.length).toBe(slot.match(/badge-error/g)!.length) // no notice elsewhere
    expect(LOST_TEXT).toBe('Connection lost.')
  })

  it('no Resume/Rejoin inside the game (the launcher offers it)', () => {
    const page = read('../pages/Checkers.tsx')
    expect(page).not.toMatch(/to resume|>Resume|>Rejoin/)
  })
})

describe('R3: no ticket in a Referer', () => {
  it('every nginx location sends Referrer-Policy strict-origin-when-cross-origin', () => {
    const blocks = read('../../nginx.conf').split(/\n\s*location\s/).slice(1)
    expect(blocks.length).toBeGreaterThanOrEqual(5)
    for (const b of blocks) {
      expect(b.slice(0, b.indexOf('\n    }'))).toContain('add_header Referrer-Policy "strict-origin-when-cross-origin" always;')
    }
  })

  it('index.html sets the same policy', () => {
    expect(read('../../index.html')).toContain('<meta name="referrer" content="strict-origin-when-cross-origin" />')
  })
})
