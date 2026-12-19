import type { KeyboardEvent } from 'react'
import { pauseIcon } from './menageriePause'

// Inline icons built from constants (docs/tech/feedback-2026-12-19.md FB4): two bars = Pause, a triangle = Play.
const BARS = <><rect x="2" y="1" width="3" height="10" rx="0.5" /><rect x="7" y="1" width="3" height="10" rx="0.5" /></>
const TRIANGLE = <path d="M3 1 L11 6 L3 11 Z" />

/**
 * The Menagerie's pause/play toggle (feedback a18a52d6): an icon only, first in the top row, left of its label.
 * The same button node stays mounted across toggles (only its icon changes). Space and Enter toggle it once: the key
 * is handled here and the browser's own click from the key is cancelled.
 */
export default function PauseToggle({ paused, onToggle }: { paused: boolean; onToggle: () => void }) {
  const { icon, label } = pauseIcon(paused)
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    e.preventDefault()
    if (!e.repeat) onToggle()
  }
  const onKeyUp = (e: KeyboardEvent<HTMLButtonElement>) => { if (e.key === ' ') e.preventDefault() }
  return (
    <button type="button" className={'mng-btn mng-pause' + (paused ? ' on' : '')} data-testid="mng-pause"
      data-icon={icon} aria-pressed={paused} aria-label={label} title={label}
      onClick={onToggle} onKeyDown={onKeyDown} onKeyUp={onKeyUp}>
      <svg aria-hidden="true" focusable="false" width="11" height="11" viewBox="0 0 12 12" fill="currentColor">
        {icon === 'bars' ? BARS : TRIANGLE}
      </svg>
    </button>
  )
}
