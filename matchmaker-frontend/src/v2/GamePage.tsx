import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useId, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { v2, type GameDetail, type SettingField } from './api'
import { REFRESH_MS } from './GamesPage'
import { AliasPrompt, IdentityBadge, useIdentity } from './Identity'
import OperaNotice from './OperaNotice'
import { synopsis } from './synopsis'
import { choiceText, defaultSettings, fieldText, isMine, lobbyRowLabel, sessionButtons, settingsError, stateLabel, YOU_ARE_IN, type ButtonKind } from './logic'
import { pickTicket } from './InvitePage'
import { UpdatesPanel } from '../updates/Updates'
import { gamePath, gameUrl, inviteUrl, shareLink, type ShareResult } from './share'
import FeedbackForm from '../feedback/FeedbackForm'

function go(url: string) {
  window.location.assign(url)
}

export default function GamePage() {
  const { gameId = '' } = useParams()
  const me = useIdentity()
  // paused while the tab is hidden (rejoin.md P3)
  const game = useQuery({ queryKey: ['v2', 'game', gameId], queryFn: () => v2.game(gameId), refetchInterval: REFRESH_MS,
    refetchIntervalInBackground: false })
  const [creating, setCreating] = useState(false)
  const [giving, setGiving] = useState(false)
  const ticket = useMutation({
    mutationFn: (a: { sessionId: string; kind: ButtonKind }) => pickTicket(a.sessionId, a.kind),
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
      <OperaNotice />
      {game.isError && <p className="v2-error">This game isn't running right now.</p>}
      {g && (
        <>
          {/* Header: name left, Share icon far right; Create game directly under name + synopsis (owner 2026-12-13) */}
          <div className="v2-row v2-game-head">
            <h1 className="v2-game-name">{g.name}</h1>
            <span className="v2-head-actions">
              {/* text on wide screens, a compact icon below 480 px so the actions stay on the name row */}
              <button type="button" className="v2-fb-btn" aria-label="Give feedback" title="Give feedback"
                onClick={() => setGiving((v) => !v)} aria-expanded={giving}>
                <span className="v2-fb-text">Give feedback</span>
                <FeedbackIcon />
              </button>
              <ShareButton icon label="Share" url={gameUrl(window.location.origin, g.slug)} title={`Play ${g.name} on Nexin`} />
            </span>
          </div>
          {how && <p className="v2-synopsis">{how}</p>}
          {g.mode === 'creatable' && !creating && (
            <div>
              <button
                type="button"
                disabled={!hasIdentity}
                title={hasIdentity ? undefined : 'Pick a name to create a game'}
                onClick={() => setCreating(true)}
              >
                Create game
              </button>
            </div>
          )}
          {creating && <CreateForm game={g} onCancel={() => setCreating(false)} />}
          {me.isSuccess && !me.data && <AliasPrompt />}
          {giving && <FeedbackForm kind="game" gameName={g.name} namePromptOnPage onClose={() => setGiving(false)} />}
          {ticket.error && <p role="alert" className="v2-error">{(ticket.error as Error).message}</p>}
          {(g.lobbies ?? []).length > 0 && (
            <ul className="v2-list" aria-label="Lobbies">
              {(g.lobbies ?? []).map((lb) => (
                <li key={lb.lobby_id} className="v2-card" data-testid="lobby-row">
                  <span>{lobbyRowLabel(lb)}</span>
                  <span data-testid="lobby-host" style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                    {lb.host && <span className="v2-chip">👑 {lb.host}</span>}
                    {settingsSummary(g.settings_schema, lb.settings).map((t) => (
                      <span key={t} className="v2-muted" style={{ fontSize: '0.85em' }}>{t}</span>
                    ))}
                  </span>
                  <span style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginLeft: 'auto' }}>
                    {/* Join opens the launcher lobby: seats are picked there, nobody is sent into the game yet */}
                    <button type="button" onClick={() => navigate(`/join/${lb.lobby_id}`)}>Join</button>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {g.sessions.length === 0 && (g.lobbies ?? []).length === 0 && (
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
                    {isMine(s) && <span className="v2-chip v2-chip-mine" data-testid="you-are-in">{YOU_ARE_IN}</span>}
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
                          ticket.mutate({ sessionId: s.session_id, kind: b.kind })
                        }
                      >
                        {b.label}
                      </button>
                    ))}
                    {g.mode === 'creatable' && s.state !== 'complete' && (
                      <ShareButton label="Invite" url={inviteUrl(window.location.origin, s.session_id, g.slug)} title={`Join my ${g.name} game on Nexin`} />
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

/** Share/Invite: share sheet, else clipboard ("Link copied" for 2 s), else a box with the link to copy by hand.
 * `icon`: the classic share glyph (three dots joined by two lines) instead of text; the label stays as aria-label/title
 * and the feedback goes left of it, so the icon keeps its place at the far right. */
export function ShareButton({ label, url, title, icon }: { label: string; url: string; title: string; icon?: boolean }) {
  const [result, setResult] = useState<ShareResult | null>(null)
  useEffect(() => {
    if (result !== 'copied') return
    const t = setTimeout(() => setResult(null), 2000)
    return () => clearTimeout(t)
  }, [result])
  const onClick = () => void shareLink(url, title).then(setResult)
  return (
    <span className={icon ? 'v2-share v2-share-icon' : 'v2-share'}>
      {/* icon mode: the feedback floats under the icon (v2-share-pop) so the header row never grows */}
      {result === 'copied' && <span role="status" className={icon ? 'v2-muted v2-share-pop' : 'v2-muted'}>Link copied</span>}
      {result === 'manual' && (
        <input readOnly aria-label={`${label} link`} value={url} size={Math.min(url.length, 40)} autoFocus
          className={icon ? 'v2-share-box v2-share-pop' : 'v2-share-box'} onFocus={(e) => e.currentTarget.select()} />
      )}
      {icon ? (
        <button type="button" className="v2-icon-btn" aria-label={label} title={label} onClick={onClick}>
          <ShareIcon />
        </button>
      ) : (
        <button type="button" onClick={onClick}>{label}</button>
      )}
    </span>
  )
}

/** Speech bubble for Give feedback on phones (hidden by CSS on wide screens). Inline, currentColor. */
export function FeedbackIcon() {
  return (
    <svg className="v2-fb-icon" data-testid="feedback-icon" width="20" height="20" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M4 5h16v11H9l-5 4z" />
    </svg>
  )
}

/** Classic share glyph: three dots joined by two lines. Inline, currentColor, no dependency. */
export function ShareIcon() {
  return (
    <svg data-testid="share-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" aria-hidden="true" focusable="false">
      <line x1="8.6" y1="13.5" x2="15.4" y2="17.5" />
      <line x1="15.4" y1="6.5" x2="8.6" y2="10.5" />
      <circle cx="18" cy="5" r="3" fill="currentColor" />
      <circle cx="6" cy="12" r="3" fill="currentColor" />
      <circle cx="18" cy="19" r="3" fill="currentColor" />
    </svg>
  )
}

export function CreateForm({ game, onCancel }: { game: GameDetail; onCancel: () => void }) {
  const [values, setValues] = useState<Record<string, unknown>>(() => defaultSettings(game.settings_schema))
  const [watchers, setWatchers] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const navigate = useNavigate()
  const create = useMutation({
    mutationFn: () => v2.create(game.game_id, values, watchers),
    // lobby-capable games open the launcher lobby (spec §13); the others go straight into the game, as before
    onSuccess: (r) => ('lobby_id' in r ? navigate(`/join/${r.lobby_id}`) : go(r.url)),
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
      {/* one table for every game: label left, value right, explanations in tooltips (feedback d22db96f) */}
      <table className="v2-settings">
        <tbody>
          {game.settings_schema.map((f) => (
            <Field key={f.key} field={f} value={values[f.key]} onChange={(v) => setValues({ ...values, [f.key]: v })} />
          ))}
          {game.watchers.max > 0 && (
            <SettingRow label="Allow watchers">
              {(id) => <input id={id} type="checkbox" checked={watchers} onChange={(e) => setWatchers(e.target.checked)} />}
            </SettingRow>
          )}
        </tbody>
      </table>
      <div style={{ display: 'flex', gap: '0.5rem' }}>
        {/* "Create", not "Start": it opens the game's lobby; the host starts from there (owner 2026-12-09) */}
        <button type="submit" disabled={create.isPending}>Create</button>
        <button type="button" className="secondary" onClick={onCancel}>Cancel</button>
      </div>
      {err && <p role="alert" className="v2-error">{err}</p>}
    </form>
  )
}

function SettingRow({ label, help, children }: { label: string; help?: string; children: (id: string, tipId?: string) => ReactNode }) {
  const id = useId()
  const tipId = help ? `${id}tip` : undefined
  return (
    <tr>
      <th scope="row">
        <label htmlFor={id}>{label}</label>
        {help && (
          // hover, keyboard focus or a tap opens it (CSS)
          <span className="v2-tip">
            <button type="button" className="v2-tip-btn" aria-label={`About ${label}`} aria-describedby={tipId}>?</button>
            <span role="tooltip" id={tipId} className="v2-tip-text">{help}</span>
          </span>
        )}
      </th>
      <td>{children(id, tipId)}</td>
    </tr>
  )
}

function Field({ field, value, onChange }: { field: SettingField; value: unknown; onChange: (v: unknown) => void }) {
  const { label, help } = fieldText(field)
  return (
    <SettingRow label={label} help={help}>
      {(id, tipId) => field.type === 'boolean' ? (
        <input id={id} aria-describedby={tipId} type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} />
      ) : field.type === 'choice' ? (
        <select id={id} aria-describedby={tipId} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)}>
          {field.choices?.map((c) => <option key={c} value={c}>{choiceText(c)}</option>)}
        </select>
      ) : (
        <>
          <input
            id={id}
            aria-describedby={tipId}
            type="number"
            min={field.min}
            max={field.max}
            value={value === undefined || Number.isNaN(value) ? '' : String(value)}
            onChange={(e) => onChange(e.target.value === '' ? NaN : Number(e.target.value))}
          />
          {field.unit && <span className="v2-unit">{field.unit}</span>}
        </>
      )}
    </SettingRow>
  )
}

/** A session's settings in a few words: "Time limit: 20 minutes". A 0 that means something shows its meaning (`zero`),
 *  never a bare 0 (live check 98b7ec50: Chonk's "Team kills to win: 0" read as a bug); servers on an older release say
 *  it in the label, as "(0 = 10 + 10 per seat a side)". */
export function settingsSummary(schema: Pick<SettingField, 'key' | 'label' | 'type' | 'unit' | 'zero'>[] | undefined, settings: Record<string, unknown> | undefined): string[] {
  if (!schema || !settings) return []
  return schema.filter((f) => settings[f.key] !== undefined && settings[f.key] !== '')
    .map((f) => {
      const v = settings[f.key]
      const means = /\(\s*([^=()]+?)\s*=\s*([^()]+?)\s*\)/.exec(f.label ?? '')
      const shown = v === true ? 'yes' : v === false ? 'no' : v === 0 && f.zero ? f.zero
        : means && means[1] === String(v) ? `auto (${means[2]})`
        : f.type === 'choice' ? choiceText(String(v)) : f.unit ? `${v} ${f.unit}` : String(v)
      return `${fieldText(f).label}: ${shown}`
    })
}
