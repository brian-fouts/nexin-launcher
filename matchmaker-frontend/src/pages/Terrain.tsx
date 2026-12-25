// Terrain: the trees, rocks, snow, ice and water our games are built from, one piece at a time (owner: a quick way to
// see how each looks and give feedback; not whole levels).
import { useEffect, useRef, useState } from 'react'
import { PIECES, type Piece } from './terrainLogic'
import { RIPPLE_SLIDERS, withSliders } from './iceRipples'
import type { TerrainScene } from './terrainScene'
import { EMPTY_VIEW, FRAMES, TERRAIN_ENTRIES, TO_PREVIEW, artRef, frameUrl, gameOrigin, initialTerrain, readPreview, toggleState, type FrameEntry, type FrameView } from './terrainFrames'
import { showInAddress } from './shareLink'
import { FANG_TIMES, startTime, type FangTime } from './fangLogic'
import './menagerie.css'
import { ReviewNote, reviewTip } from './ReviewNote'
import ArtFeedback from '../feedback/ArtFeedback'
import ApproveButton from '../feedback/ApproveButton'

/** Groups with pieces waiting for the owner's review come first (like the flagged frames). */
const GROUPS = [...new Set([...PIECES.filter((p) => p.review), ...PIECES].map((p) => p.group))]
const TIME_NAMES: Record<FangTime, string> = { dawn: 'Dawn', morning: 'Morning', noon: 'Noon', afternoon: 'Afternoon', dusk: 'Dusk', night: 'Night' }

/** The game-drawn entries' groups (2D art in a frame), listed first: flagged ones wait for the owner's review. */
const FRAME_GROUPS = [...new Set([...FRAMES.filter((f) => f.review), ...FRAMES].map((f) => f.group))]
/** A rippled piece's slider start: its first source's amplitude and intensity. */
const ripOf = (p: Piece) => ({ amp: p.ripples?.[0]?.amp ?? 0, freq: p.ripples?.[0]?.freq ?? 1 })

const HINT = <div className="mng-hint">drag to orbit · scroll to zoom</div>

export default function Terrain() {
  const host = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<TerrainScene | null>(null)
  const [start] = useState(() => initialTerrain(window.location.search, window.location.pathname))
  const [piece, setPiece] = useState<Piece>(start.piece)
  const [loading, setLoading] = useState<string | null>('Loading…')
  const [rip, setRip] = useState(() => ripOf(start.piece))
  const [frame, setFrame] = useState<FrameEntry | null>(start.frame)
  const [toggles, setToggles] = useState<Record<string, boolean>>(() => (frame ? toggleState(frame) : {}))
  const [time, setTime] = useState<FangTime>(() => startTime(window.location.search))
  // a game-drawn entry's caption, buttons and framerate, sent by the preview in the frame (shown around the view)
  const frameEl = useRef<HTMLIFrameElement>(null)
  const [view, setView] = useState<FrameView>(EMPTY_VIEW)
  const src = frame ? frameUrl(frame, toggles, window.location) : null
  useEffect(() => { setView(EMPTY_VIEW) }, [src]) // a new page in the frame sends its own
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (!frameEl.current || e.source !== frameEl.current.contentWindow) return
      setView((v) => readPreview(v, e.data) ?? v)
    }
    window.addEventListener('message', on)
    return () => window.removeEventListener('message', on)
  }, [])
  function press(id: string) {
    if (frame) frameEl.current?.contentWindow?.postMessage({ source: TO_PREVIEW, press: id }, gameOrigin(frame.game, window.location))
  }

  useEffect(() => {
    let disposed = false
    import('./terrainScene').then(({ TerrainScene }) => {
      if (disposed || !host.current) return
      const s = new TerrainScene(host.current)
      sceneRef.current = s
      s.setTime(time)
      s.show(piece)
      setLoading(null)
    }).catch((e) => setLoading('Could not start 3D: ' + String(e)))
    return () => { disposed = true; sceneRef.current?.dispose(); sceneRef.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function pickFrame(f: FrameEntry) {
    setFrame(f)
    setToggles(toggleState(f))
    showInAddress('terrain', TERRAIN_ENTRIES, f)
  }
  function pick(p: Piece) {
    setFrame(null)
    setPiece(p)
    showInAddress('terrain', TERRAIN_ENTRIES, p)
    sceneRef.current?.show(p)
    setRip(ripOf(p))
  }
  function light(p: FangTime) {
    setTime(p)
    sceneRef.current?.setTime(p)
  }
  function tune(k: 'amp' | 'freq', v: number) {
    const next = { ...rip, [k]: v }
    setRip(next)
    if (piece.ripples) sceneRef.current?.setRipples(withSliders(piece.ripples, next.amp, next.freq))
  }

  return (
    <div className="mng">
      <div className="mng-head">
        <h1>Terrain <a className="mng-link" href="/effects">Effects →</a></h1>
        <p>The trees, rocks, snow, ice and water our games are built from. Pick one; drag to look around.</p>
      </div>
      <div className="mng-body">
        <aside className="mng-side">
          <div className="mng-list">
            {FRAME_GROUPS.map((g) => (
              <div className="mng-group" key={g}>
                <h2>{g}</h2>
                {FRAMES.filter((f) => f.group === g).map((f) => (
                  <button key={f.id} className={'mng-pick' + (f.id === frame?.id ? ' on' : '')} onClick={() => pickFrame(f)}>
                    <span>{f.name}{f.review && <em className="mng-flag">Review</em>}</span>
                    <ReviewNote review={f.review} />
                  </button>
                ))}
              </div>
            ))}
            {GROUPS.map((g) => (
              <div className="mng-group" key={g}>
                <h2>{g}</h2>
                {PIECES.filter((p) => p.group === g).map((p) => (
                  <button key={p.id} className={'mng-pick' + (!frame && p.id === piece.id ? ' on' : '')} onClick={() => pick(p)}>
                    <span>{p.name}{p.review && <em className="mng-flag">Review</em>}</span>
                    <ReviewNote review={p.review} />
                  </button>
                ))}
              </div>
            ))}
          </div>
          <ArtFeedback item={(frame ?? piece).id} name={(frame ?? piece).name} artRef={() => artRef({ frame, piece, time, toggles })} />
        </aside>
        <section className="mng-stage">
          {/* the name line sits above the view, the review note in the side list (owner rule: nothing over the view) */}
          {(() => { const t = frame ?? piece; return (
            <div className="mng-title" data-testid="mng-title" title={reviewTip(t.review, 'Review: ')}>
              {t.review && <em className="mng-flag mng-flag-first">Review</em>}<ApproveButton page="terrain" item={t.id} flagged={!!t.review?.length} /><b>{t.name}</b> · <span>{frame && view.caption ? view.caption : t.blurb}</span>
            </div>) })()}
          <div className="mng-view" ref={host}>
            {loading && <div className="mng-loading">{loading}</div>}
            {/* with the bottom panel (light bar or sliders) the hint is its last line: never side by side, so they can't overlap */}
            {piece.fang && !frame ? (
              <div className="mng-sliders mng-light" role="group" aria-label="Light">
                <div className="mng-buttons">
                  {FANG_TIMES.map((p) => (
                    <button key={p} className={'mng-pick' + (p === time ? ' on' : '')} aria-pressed={p === time} onClick={() => light(p)}>{TIME_NAMES[p]}</button>
                  ))}
                </div>
                {HINT}
              </div>
            ) : piece.ripples?.length ? null : HINT}
            {piece.ripples?.length ? (
              <div className="mng-sliders">
                <label>Amplitude <input type="range" aria-label="Amplitude" {...RIPPLE_SLIDERS.amp} value={rip.amp}
                  onChange={(e) => tune('amp', +e.target.value)} /> <span>{rip.amp.toFixed(2)} m</span></label>
                <label>Intensity <input type="range" aria-label="Intensity" {...RIPPLE_SLIDERS.freq} value={rip.freq}
                  onChange={(e) => tune('freq', +e.target.value)} /> <span>{rip.freq.toFixed(2)} rings / tile</span></label>
                {HINT}
              </div>
            ) : null}
            {frame && (
              <div className="mng-frame">
                <iframe ref={frameEl} title={frame.name} src={src!} />
              </div>
            )}
          </div>
          {frame && (
            <div className="mng-detail mng-frame-panel" data-testid="frame-panel">
              {view.buttons.map((b) => (
                <button key={b.id} className={'mng-btn' + (view.on === b.id ? ' on' : '')} onClick={() => press(b.id)}>{b.label}</button>
              ))}
              {frame.toggles.map((t) => (
                <label key={t.key} className="mng-frame-toggle"><input type="checkbox" aria-label={t.label} checked={toggles[t.key] ?? t.on}
                  onChange={(e) => setToggles({ ...toggles, [t.key]: e.target.checked })} /> {t.label}</label>
              ))}
              {view.fps !== null && <span className="mng-fps" data-testid="frame-fps">{view.fps} FPS</span>}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
