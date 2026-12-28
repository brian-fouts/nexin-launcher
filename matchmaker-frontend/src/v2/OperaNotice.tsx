import { useState } from 'react'
import { isOpera, type NavigatorLike } from '../gestures'

/** The two settings to turn off, as Opera's settings name them (help.opera.com/en/latest/shortcuts). */
export const OPERA_SETTINGS: readonly [where: string, name: string][] = [
  ['Settings > Features > Shortcuts', 'Enable mouse gestures'],
  ['Settings > Advanced > Browser > Shortcuts', 'Enable rocker gestures'],
]
const KEY = 'nexin.operaNotice'
let closed = false // storage may be blocked: then "Got it" holds until the page is loaded again

function wasClosed(): boolean {
  try {
    return closed || localStorage.getItem(KEY) === 'closed'
  } catch {
    return closed
  }
}

function rememberClosed(): void {
  closed = true
  try {
    localStorage.setItem(KEY, 'closed')
  } catch {
    // Storage blocked: `closed` has it.
  }
}

/** Phones have no mouse gestures, nor these settings. */
export function onDesktopOpera(nav: NavigatorLike): boolean {
  return isOpera(nav) && !/Android|Mobile/.test(nav.userAgent ?? '')
}

/**
 * Feedback ec8f6c14: Opera's gestures (hold the right button and drag) go back or reload, and a page can't turn them
 * off, so players in Opera are told which settings do, on every page a game is started or joined from, until "Got it".
 */
export default function OperaNotice() {
  const [show, setShow] = useState(() => onDesktopOpera(navigator) && !wasClosed())
  if (!show) return null
  return (
    <section aria-label="Playing in Opera" className="v2-card" data-testid="opera-notice">
      <div className="v2-card-body">
        <span className="v2-title">Playing in Opera?</span>
        <span>Opera's mouse gestures can interrupt a match. Turn these two off before you play:</span>
        <ul className="v2-opera-list">
          {OPERA_SETTINGS.map(([where, name]) => <li key={name}><span className="v2-muted">{where} &gt;</span> <strong>{name}</strong></li>)}
        </ul>
      </div>
      <button type="button" onClick={() => { rememberClosed(); setShow(false) }}>Got it</button>
    </section>
  )
}
