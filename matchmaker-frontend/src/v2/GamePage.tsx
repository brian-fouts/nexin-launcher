import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { v2, type GameDetail, type SettingField } from './api'
import { REFRESH_MS } from './GamesPage'
import { AliasPrompt, IdentityBadge, useIdentity } from './Identity'
import { synopsis } from './synopsis'
import { defaultSettings, sessionButtons, settingsError, stateLabel } from './logic'
import { UpdatesPanel } from '../updates/Updates'
import { gamePath, gameUrl, inviteUrl, shareLink, type ShareResult } from './share'
import FeedbackForm from '../feedback/FeedbackForm'

function go(url: string) {
  window.location.assign(url)
}

export default function GamePage() {
  const { gameId = '' } = useParams()
  const me = useIdentity()
  const game = useQuery({ queryKey: ['v2', 'game', gameId], queryFn: () => v2.game(gameId), refetchInterval: REFRESH_MS })
  const [creating, setCreating] = useState(false)
  const [giving, setGiving] = useState(false)
  const ticket = useMutation({
    mutationFn: (a: { sessionId: string; role: 'player' | 'watcher' }) => v2.ticket(a.sessionId, a.role),
    onSuccess: (r) => go(r.url),
  })
  const hasIdentity = !!me.data
  const g = game.data
  const how = g ? synopsis(g.name) : undefined
  const navigate = useNavigate()
  const slug = g?.slug
  useEffect(() => {
    // An old link by game id (or other casing): show the friendly URL instead.
    if (slug && slug !== gameId) navigate(gamePath(slug), { replace: true })
  }, [slug, gameId, navigate])
  return (
    <div className="v2-page">
      <div className="v2-row">
        <Link to="/" className="v2-link">← All games</Link>
        <IdentityBadge />
      </div>
      {game.isError && <p className="v2-error">This game isn't running right now.</p>}
      {g && (
        <>
          <div className="v2-row">
            <h1 style={{ margin: 0 }}>{g.name}</h1>
            <ShareButton label="Share" url={gameUrl(window.location.origin, g.slug)} title={`Play ${g.name} on Nexin`} />
            <button type="button" onClick={() => setGiving((v) => !v)} aria-expanded={giving}>Give feedback</button>
            {g.mode === 'creatable' && (
              <button
                type="button"
                disabled={!hasIdentity}
                title={hasIdentity ? undefined : 'Pick a name to create a game'}
                onClick={() => setCreating(true)}
              >
                Create game
              </button>
            )}
          </div>
          {how && <p className="v2-synopsis">{how}</p>}
          {me.isSuccess && !me.data && <AliasPrompt />}
          {giving && <FeedbackForm kind="game" gameName={g.name} namePromptOnPage onClose={() => setGiving(false)} />}
          {creating && <CreateForm game={g} onCancel={() => setCreating(false)} />}
          {ticket.error && <p role="alert" className="v2-error">{(ticket.error as Error).message}</p>}
          {g.sessions.length === 0 && (
            <p className="v2-muted">{g.mode === 'singleton' ? 'The world is starting…' : 'No games yet. Create one!'}</p>
          )}
          <ul className="v2-list" aria-label="Sessions">
            {g.sessions.map((s) => {
              const { buttons, status } = sessionButtons(s, hasIdentity, g.mode)
              return (
                <li key={s.session_id} className="v2-card" data-testid="session">
                  <span>{g.mode === 'singleton' ? 'World' : stateLabel(s)}</span>
                  <span className="v2-muted">
                    {s.players.count}/{s.players.max} players
                    {s.watchers_allowed && s.watchers.max > 0 ? ` · ${s.watchers.count}/${s.watchers.max} watching` : ''}
                  </span>
                  <span data-testid="roster" style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                    {(s.roster ?? []).map((p, i) => (
                      <span key={i} className="v2-chip">{p.host ? '👑 ' : ''}{p.name}</span>
                    ))}
                    {settingsSummary(g.settings_schema, s.settings).map((t) => (
                      <span key={t} className="v2-muted" style={{ fontSize: '0.85em' }}>{t}</span>
                    ))}
                  </span>
                  <span style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginLeft: 'auto' }}>
                    {status && <span className="v2-muted">({status})</span>}
                    {buttons.map((b) => (
                      <button
                        key={b.kind}
                        type="button"
                        disabled={b.disabled || ticket.isPending}
                        title={b.hint}
                        onClick={() =>
                          ticket.mutate({ sessionId: s.session_id, role: b.kind === 'watch' ? 'watcher' : 'player' })
                        }
                      >
                        {b.label}
                      </button>
                    ))}
                    {g.mode === 'creatable' && s.state !== 'complete' && (
                      <ShareButton label="Invite" url={inviteUrl(window.location.origin, s.session_id)} title={`Join my ${g.name} game on Nexin`} />
                    )}
                  </span>
                </li>
              )
            })}
          </ul>
          <UpdatesPanel name={g.name} />
        </>
      )}
    </div>
  )
}

/** Share/Invite: share sheet, else clipboard ("Link copied" for 2 s), else a box with the link to copy by hand. */
export function ShareButton({ label, url, title }: { label: string; url: string; title: string }) {
  const [result, setResult] = useState<ShareResult | null>(null)
  useEffect(() => {
    if (result !== 'copied') return
    const t = setTimeout(() => setResult(null), 2000)
    return () => clearTimeout(t)
  }, [result])
  return (
    <span style={{ display: 'inline-flex', gap: '0.35rem', alignItems: 'center' }}>
      <button type="button" onClick={() => void shareLink(url, title).then(setResult)}>{label}</button>
      {result === 'copied' && <span role="status" className="v2-muted">Link copied</span>}
      {result === 'manual' && (
        <input readOnly aria-label={`${label} link`} value={url} size={Math.min(url.length, 40)} autoFocus
          onFocus={(e) => e.currentTarget.select()} />
      )}
    </span>
  )
}

export function CreateForm({ game, onCancel }: { game: GameDetail; onCancel: () => void }) {
  const [values, setValues] = useState<Record<string, unknown>>(() => defaultSettings(game.settings_schema))
  const [watchers, setWatchers] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const create = useMutation({
    mutationFn: () => v2.create(game.game_id, values, watchers),
    onSuccess: (r) => go(r.url),
    onError: (e) => setErr((e as Error).message),
  })
  return (
    <form
      aria-label="Create game"
      className="v2-card"
      onSubmit={(e) => {
        e.preventDefault()
        const problem = settingsError(game.settings_schema, values)
        setErr(problem)
        if (!problem) create.mutate()
      }}
    >
      {game.settings_schema.map((f) => (
        <Field key={f.key} field={f} value={values[f.key]} onChange={(v) => setValues({ ...values, [f.key]: v })} />
      ))}
      {game.watchers.max > 0 && (
        <label>
          <input type="checkbox" checked={watchers} onChange={(e) => setWatchers(e.target.checked)} /> Allow watchers
        </label>
      )}
      <div style={{ display: 'flex', gap: '0.5rem' }}>
        {/* "Create", not "Start": it opens the game's lobby; the host starts from there (owner 2026-12-09) */}
        <button type="submit" disabled={create.isPending}>Create</button>
        <button type="button" onClick={onCancel}>Cancel</button>
      </div>
      {err && <p role="alert" className="v2-error">{err}</p>}
    </form>
  )
}

function Field({ field, value, onChange }: { field: SettingField; value: unknown; onChange: (v: unknown) => void }) {
  const label = field.label ?? field.key
  if (field.type === 'boolean') {
    return (
      <label>
        <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} /> {label}
      </label>
    )
  }
  if (field.type === 'choice') {
    return (
      <label>
        {label}{' '}
        <select value={String(value ?? '')} onChange={(e) => onChange(e.target.value)}>
          {field.choices?.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </label>
    )
  }
  return (
    <label>
      {label}{' '}
      <input
        type="number"
        min={field.min}
        max={field.max}
        value={value === undefined ? '' : String(value)}
        onChange={(e) => onChange(e.target.value === '' ? NaN : Number(e.target.value))}
      />
    </label>
  )
}

/** A session's settings in a few words (the schema's label up to any parenthesis, then the value). */
export function settingsSummary(schema: { key: string; label?: string }[] | undefined, settings: Record<string, unknown> | undefined): string[] {
  if (!schema || !settings) return []
  return schema.filter((f) => settings[f.key] !== undefined && settings[f.key] !== '')
    .map((f) => `${(f.label ?? f.key).split('(')[0].trim()}: ${settings[f.key] === true ? 'yes' : settings[f.key] === false ? 'no' : String(settings[f.key])}`)
}
