import type { MouseEvent } from 'react'
import { InviteButton } from '../InviteButton'
import { chipText, startButton, waitingNote, type LobbyModel } from '../game/lobby'
import type { Color } from '../game/protocol'

const SIDE_COLOR: Record<Color, string> = { black: '#e8e8ed', red: '#ef4444' }

/** The pre-game lobby (arcade style "sides" lobby): plain DOM, no board, re-rendered on state messages and the
 *  host's once-a-second Start countdown only (docs/tech/checkers-lobby.md F1). Names are JSX text only (S8). */
export function CheckersLobby({
  model, waitMs, confirming, invite, onSide, onStart, onBack,
}: {
  model: LobbyModel
  waitMs: number
  confirming: boolean
  invite: string | null
  onSide: (side: Color) => void
  onStart: (ev: MouseEvent<HTMLButtonElement>) => void
  onBack: () => void
}) {
  const sb = model.isHost ? startButton(model, waitMs, confirming) : null
  return (
    <div data-testid="checkers-lobby">
      <h2 style={{ fontSize: '1.1rem', margin: '0 0 0.75rem' }}>Lobby: players</h2>
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: '1rem' }}>
        {model.sides.map((s) => (
          <div key={s.color} data-side={s.color}
            style={{ flex: 1, minWidth: 180, background: 'rgba(255,255,255,.04)', borderRadius: 8, padding: 8,
              display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start' }}>
            <b style={{ color: SIDE_COLOR[s.color] }}>{s.label}</b>
            {s.player ? (
              <span className="badge" style={{ background: 'rgba(255,255,255,.08)' }}>
                <span style={{ color: SIDE_COLOR[s.color] }}>●</span> {chipText(s.player)}
              </span>
            ) : (
              <span className="badge" style={{ opacity: 0.6 }}>{model.isHost ? 'Open (a bot if you start)' : 'Open'}</span>
            )}
            {s.canSit && <button type="button" onClick={() => onSide(s.color)}>Sit here</button>}
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
        {sb ? (
          <>
            <button type="button" tabIndex={-1} disabled={!sb.enabled} onClick={onStart} style={{ fontWeight: 600 }}>
              {sb.label}
            </button>
            {confirming && sb.enabled && model.open > 0 && (
              <button type="button" onClick={onBack}>Wait for a player</button>
            )}
            {sb.note && <span style={{ color: 'var(--text-muted)' }}>{sb.note}</span>}
          </>
        ) : (
          <span style={{ color: 'var(--text-muted)' }}>{waitingNote(model)}</span>
        )}
        {invite && <InviteButton url={invite} title="Play Checkers with me" />}
      </div>
    </div>
  )
}
