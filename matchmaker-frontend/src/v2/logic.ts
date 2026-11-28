// Pure launcher rules (docs/matchmaker-spec.md §1). Unit-tested in logic.test.ts.
import type { GameDetail, SessionInfo, SettingField } from './api'

export type ButtonKind = 'resume' | 'join' | 'watch'
export interface SessionButton { kind: ButtonKind; label: string; disabled: boolean; hint?: string }

/** Buttons for one session row: Resume (rostered player who left) / Join / (full) / Watch. */
export function sessionButtons(s: SessionInfo, hasIdentity: boolean, mode: GameDetail['mode']): {
  buttons: SessionButton[]
  status: string | null
} {
  const buttons: SessionButton[] = []
  let status: string | null = null
  if (s.actions.resume) {
    buttons.push({ kind: 'resume', label: 'Resume', disabled: false })
  } else if (s.actions.full) {
    status = mode === 'singleton' ? 'Server is full' : 'Full'
  } else if (!hasIdentity) {
    buttons.push({ kind: 'join', label: 'Join', disabled: true, hint: 'Pick a name to play' })
  } else if (s.actions.join) {
    buttons.push({ kind: 'join', label: 'Join', disabled: false })
  }
  if (s.actions.watch) buttons.push({ kind: 'watch', label: 'Watch', disabled: false })
  return { buttons, status }
}

export function stateLabel(s: SessionInfo): string {
  return s.state === 'waiting' ? 'Waiting for players' : s.state === 'in_progress' ? 'In progress' : 'Finished'
}

export function defaultSettings(schema: SettingField[]): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const f of schema) {
    if (f.default !== undefined) out[f.key] = f.default
    else if (f.type === 'choice' && f.choices?.length) out[f.key] = f.choices[0]
    else if (f.type === 'boolean') out[f.key] = false
    else if (f.type === 'number') out[f.key] = f.min ?? 0
  }
  return out
}

/** Client-side check before submitting the create form; the matchmaker validates again. */
export function settingsError(schema: SettingField[], values: Record<string, unknown>): string | null {
  for (const f of schema) {
    const v = values[f.key]
    const label = f.label ?? f.key
    if (f.type === 'number') {
      if (typeof v !== 'number' || Number.isNaN(v)) return `${label} must be a number`
      if (f.min !== undefined && v < f.min) return `${label} must be at least ${f.min}`
      if (f.max !== undefined && v > f.max) return `${label} must be at most ${f.max}`
    } else if (f.type === 'choice' && !f.choices?.includes(v as string)) {
      return `Pick a ${label}`
    }
  }
  return null
}

export function aliasError(name: string): string | null {
  const n = name.trim().replace(/\s+/g, ' ')
  if (!n) return 'Pick a name'
  if (n.length > 24) return 'Names are at most 24 characters'
  return null
}
