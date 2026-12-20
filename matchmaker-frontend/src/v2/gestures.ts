import type { MouseEvent as ReactMouseEvent } from 'react'

/** Text fields keep their own right-click menu (paste); everything else on the lobby view doesn't get one. */
function isTextField(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null
  if (!el || typeof el.closest !== 'function') return false
  return !!el.closest('input, textarea, [contenteditable="true"]')
}

/**
 * Feedback ec8f6c14 / CTO L1: Opera's mouse gestures start with a right-button drag (right-drag left = Back), which
 * kicked players out of a lobby. On the lobby view the right button does nothing: its mousedown and the context menu
 * are default-prevented. Text fields are left alone.
 */
export function blockRightButton(e: ReactMouseEvent | MouseEvent): void {
  if (isTextField(e.target)) return
  if (e.type === 'contextmenu' || e.button === 2) e.preventDefault()
}
