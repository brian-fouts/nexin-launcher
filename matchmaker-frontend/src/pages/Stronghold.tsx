// Stronghold: the towers and buildings our games use, one at a time (owner: a quick look, for feedback).
import { useEffect, useRef, useState } from 'react'
import { BUILDINGS, GROUPS, LEVELS, SQUABBLE_LEVELS, STAGES, startBuilding, type Building } from './strongholdLogic'
import { PLAYER_COLORS } from './menagerieLogic'
import type { StrongholdScene } from './strongholdScene'
import { showInAddress } from './shareLink'
import './menagerie.css'

export default function Stronghold() {
  const host = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<StrongholdScene | null>(null)
  const [b, setB] = useState<Building>(() => startBuilding(window.location.search, window.location.pathname))
  const [level, setLevel] = useState(1)
  const [stage, setStage] = useState(0)
  const [burning, setBurning] = useState(false)
  const [firing, setFiring] = useState(false)
  const [loading, setLoading] = useState<string | null>('Loading…')
  const [color, setColor] = useState<string>(PLAYER_COLORS[0])
  const [gameCam, setGameCam] = useState(false)
  const camHost = useRef<HTMLDivElement>(null)
  const live = b.kind === 'squabble' || b.kind === 'shop' // built live from a game recipe

  // a Castle Squabble building's "game camera" view: its baked sprite on grass at 1x (full map) and 3x, per colour
  useEffect(() => {
    const el = camHost.current
    if (!gameCam || !live || loading || !el) return
    let on = true
    void sceneRef.current?.gameView().then((c) => { if (on && c) el.replaceChildren(c) })
    return () => { on = false }
  }, [gameCam, b, color, loading, live])

  useEffect(() => {
    let disposed = false
    import('./strongholdScene').then(({ StrongholdScene }) => {
      if (disposed || !host.current) return
      const s = new StrongholdScene(host.current)
      sceneRef.current = s
      void s.show(b, level, stage, burning).then(() => { if (!disposed) setLoading(null) })
    }).catch((e) => setLoading('Could not start 3D: ' + String(e)))
    return () => { disposed = true; sceneRef.current?.dispose(); sceneRef.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function pick(x: Building) {
    setB(x)
    showInAddress('stronghold', BUILDINGS, x)
    rebuild(x, level)
  }

  /** (Re)builds `x` at level `l` (a Castle Squabble building's level adds its tier pieces). */
  function rebuild(x: Building, l: number) {
    const s = sceneRef.current
    if (!s) return
    setLoading(`Building ${x.name}…`)
    s.show(x, l, stage, burning).then(() => setLoading(null), (e) => setLoading(`Could not build ${x.name}: ${String(e)}`))
  }

  return (
    <div className="mng">
      <div className="mng-head">
        <h1>Stronghold <a className="mng-link" href="/terrain">Terrain →</a></h1>
        <p>The towers and buildings our games use. Pick one; drag to look around.</p>
      </div>
      <div className="mng-body">
        <aside className="mng-list">
          {GROUPS.map(([k, heading]) => (
            <div className="mng-group" key={k}>
              <h2>{heading}</h2>
              {BUILDINGS.filter((x) => x.kind === k).map((x) => (
                <button key={x.id} className={'mng-pick' + (x.id === b.id ? ' on' : '')} onClick={() => pick(x)}>
                  <span>{x.name}{x.review && <em className="mng-flag">Review</em>}</span>
                  <small>{x.usedIn}</small>
                  {x.review && <small className="mng-review">{x.review}</small>}
                </button>
              ))}
            </div>
          ))}
        </aside>
        <section className="mng-stage">
          <div className="mng-view" ref={host}>
            {loading && <div className="mng-loading">{loading}</div>}
            <div className="mng-caption"><b>{b.name}</b> · {b.blurb}{b.review && <div className="mng-review">For review: {b.review}</div>}</div>
            <div className="mng-hint">drag to orbit · scroll to zoom</div>
            {live && gameCam && <div className="mng-gamecam" ref={camHost} aria-label="baked sprite at the game camera" />}
          </div>
          <div className="mng-detail">
            {live ? (<>
              View:
              <button className={'mng-btn' + (!gameCam ? ' on' : '')} onClick={() => setGameCam(false)}>3D (orbit)</button>
              <button className={'mng-btn' + (gameCam ? ' on' : '')} disabled={!!loading} onClick={() => setGameCam(true)}>Game camera (baked sprite, 1x)</button>
            </>) : b.kind === 'model' ? (<span>A realistic building up for review: pick the ones you like for Bling My Grunt and Castle Squabble.</span>) : b.kind === 'tower' ? (<>
              Level:
              {LEVELS.map((l) => (
                <button key={l} className={'mng-btn' + (level === l ? ' on' : '')} onClick={() => { setLevel(l); sceneRef.current?.setLevel(l) }}>{l}</button>
              ))}
              <button className={'mng-btn' + (firing ? ' on' : '')} onClick={() => { const f = !firing; setFiring(f); if (sceneRef.current) sceneRef.current.firing = f }}>Firing</button>
            </>) : (<>
              {STAGES.map(([s, name]) => (
                <button key={s} className={'mng-btn' + (stage === s ? ' on' : '')} onClick={() => { setStage(s); sceneRef.current?.setStage(s) }}>{name}</button>
              ))}
              <button className={'mng-btn' + (burning ? ' on' : '')} onClick={() => { const f = !burning; setBurning(f); sceneRef.current?.setBurning(f) }}>Burning</button>
            </>)}
          </div>
          {b.kind === 'squabble' && (
            <div className="mng-detail">
              Level:
              {SQUABBLE_LEVELS.map((l) => (
                <button key={l} className={'mng-btn' + (level === l ? ' on' : '')} disabled={!!loading} onClick={() => { setLevel(l); rebuild(b, l) }}>{l}</button>
              ))}
            </div>
          )}
          {b.colors && (
            <div className="mng-detail mng-colors">
              Player colour:
              {PLAYER_COLORS.map((css) => (
                <button key={css} title={css} aria-label={`colour ${css}`} className={'mng-swatch' + (color === css ? ' on' : '')}
                  style={{ background: css }} onClick={() => { setColor(css); sceneRef.current?.setColor(css) }} />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
