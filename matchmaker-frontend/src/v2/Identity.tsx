import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { getDiscordAuthorizeUrl } from '../api/authUrls'
import { v2 } from './api'
import { aliasError } from './logic'
import { rememberReturnTo } from './returnTo'

export function useIdentity() {
  return useQuery({ queryKey: ['v2', 'me'], queryFn: v2.me, staleTime: 60_000 })
}

/** Shown while the visitor has no identity: pick an alias (no password) or sign in with Discord. Watching works without. */
export function AliasPrompt() {
  const qc = useQueryClient()
  const [name, setName] = useState('')
  const [touched, setTouched] = useState(false)
  const save = useMutation({
    mutationFn: (n: string) => v2.alias(n),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['v2'] }),
  })
  const err = aliasError(name)
  return (
    <form
      aria-label="Pick a name"
      className="v2-card"
      onSubmit={(e) => {
        e.preventDefault()
        setTouched(true)
        if (!err) save.mutate(name.trim())
      }}
    >
      <h2 style={{ marginTop: 0 }}>Pick a name to play</h2>
      <p className="v2-muted">No password. You can watch games without one.</p>
      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        <input aria-label="Name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
        <button type="submit" disabled={save.isPending}>Play as this name</button>
        <a className="v2-link" href={getDiscordAuthorizeUrl()} onClick={() => rememberReturnTo(window.location.pathname)}>
          or sign in with Discord
        </a>
      </div>
      {touched && err && <p role="alert" className="v2-error">{err}</p>}
      {save.error && <p role="alert" className="v2-error">{(save.error as Error).message}</p>}
    </form>
  )
}

export function IdentityBadge() {
  const qc = useQueryClient()
  const { data } = useIdentity()
  if (!data) return null
  return (
    <span className="v2-muted">
      Playing as <strong>{data.name}</strong>{' '}
      <button
        type="button"
        className="v2-small"
        onClick={() => v2.logout().then(() => qc.invalidateQueries({ queryKey: ['v2'] }))}
      >
        Forget me
      </button>
    </span>
  )
}
