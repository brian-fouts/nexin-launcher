// Stronghold: the towers and buildings our games use, one at a time (owner: a quick look, for feedback).
import { useEffect, useRef, useState } from 'react'
import { BUILDINGS, GROUPS, LEVELS, SQUABBLE_LEVELS, STAGES, artRef, startBuilding, type Building } from './strongholdLogic'
import { PLAYER_COLORS } from './menagerieLogic'
import type { FangView, StrongholdScene } from './strongholdScene'
import { FANG_TIMES, startTime, type FangTime } from './fangLogic'
import { BERRY_STEPS, FANG_STATES, STONE_TIER, type FangState, type FangTier } from './fangBuildings'
import { PLAN_PICTURES } from './fangPlanPictures'
import { showInAddress } from './shareLink'
import './menagerie.css'
import { ReviewNote, reviewTip } from './ReviewNote'
import ArtFeedback from '../feedback/ArtFeedback'
import ApproveButton from '../feedback/ApproveButton'

const TIME_NAMES: Record<FangTime, string> = { dawn: 'Dawn', morning: 'Morning', noon: 'Noon', afternoon: 'Afternoon', dusk: 'Dusk', night: 'Night' }
const STATE_NAMES: Record<FangState, string> = { site1: 'Site', site2: 'Half built', built: 'Built', battered: 'Battered', damaged: 'Damaged', rubble: 'Rubble' }
/** The looks of a standing building: the ones whose bar can break or bowl come down. */
const STANDS: FangState[] = ['built', 'battered', 'damaged']
const hasStone = (b: Building) => b.yard === 'run' || (!!b.yard && b.yard !== 'bush' && b.yard !== 'plan' && STONE_TIER[b.yard])

/** An Of Fire and Fang piece's opening settings: ?tier=stone&state=damaged&light=night&cam=game&broken=1&corners=1&next=1 (review shots). */
function fangStart(search: string): FangView {
  const q = new URLSearchParams(search)
  return {
    tier: q.get('tier') === 'stone' ? 'stone' : 'wood',
    state: FANG_STATES.find((st) => st === q.get('state')) ?? 'built',
    sabotaged: q.get('broken') === '1',
    time: startTime(search), gameCam: q.get('cam') === 'game', corners: q.get('corners') === '1', next: q.get('next') === '1',
  }
}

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
  const [fang, setFang] = useState<FangView>(() => fangStart(window.location.search))
  const [boxes, setBoxes] = useState(false)
  const [fill, setFill] = useState(-1) // -1: the bushes side by side, full to picked
  const [pictures, setPictures] = useState(false) // the plan outlines: the three plans' pictures at the sizes the game shows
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
      void s.show(b, level, stage, burning, fang).then(() => { if (!disposed) setLoading(null) })
    }).catch((e) => setLoading('Could not start 3D: ' + String(e)))
    return () => { disposed = true; sceneRef.current?.dispose(); sceneRef.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function pick(x: Building) {
    setB(x)
    showInAddress('stronghold', BUILDINGS, x)
    const f = { ...fang, sabotaged: false, tier: hasStone(x) ? fang.tier : 'wood' as FangTier }
    setFang(f); setFill(-1)
    rebuild(x, level, f)
  }

  /** An Of Fire and Fang setting changed: rebuild in the new tier / state (time and camera need no rebuild). */
  function fangSet(p: Partial<FangView>) {
    const f = { ...fang, ...p }
    setFang(f)
    const s = sceneRef.current
    if (p.time) s?.setFangTime(p.time)
    if (p.gameCam !== undefined) s?.setFangCam(p.gameCam)
    if (p.sabotaged !== undefined) s?.setFangSabotaged(p.sabotaged)
    if (p.tier || p.state || p.corners !== undefined || p.next !== undefined) { setFill(-1); rebuild(b, level, f) }
  }

  /** (Re)builds `x` at level `l` (a Castle Squabble building's level adds its tier pieces). */
  function rebuild(x: Building, l: number, f = fang) {
    const s = sceneRef.current
    if (!s) return
    setLoading(`Building ${x.name}…`)
    s.show(x, l, stage, burning, f).then(() => { setLoading(null); s.setFangBoxes(boxes) }, (e) => setLoading(`Could not build ${x.name}: ${String(e)}`))
  }

  return (
    <div className="mng">
      <div className="mng-head">
        <h1>Stronghold <a className="mng-link" href="/terrain">Terrain →</a></h1>
        <p>The towers and buildings our games use. Pick one; drag to look around.</p>
      </div>
      <div className="mng-body">
        <aside className="mng-side">
          <div className="mng-list">
            {GROUPS.map(([k, heading]) => (
              <div className="mng-group" key={k}>
                <h2>{heading}</h2>
                {BUILDINGS.filter((x) => x.kind === k).map((x) => (
                  <button key={x.id} className={'mng-pick' + (x.id === b.id ? ' on' : '')} onClick={() => pick(x)}>
                    <span>{x.name}{x.review && <em className="mng-flag">Review</em>}</span>
                    <small>{x.usedIn}</small>
                    <ReviewNote review={x.review} />
                  </button>
                ))}
              </div>
            ))}
          </div>
          <ArtFeedback item={b.id} name={b.name} artRef={() => artRef({ b, level, stage, burning, firing, gameCam, fang, fill, pictures })} />
        </aside>
        <section className="mng-stage">
          {/* the name line sits above the view, the review note in the side list (owner rule: nothing over the view) */}
          <div className="mng-title" data-testid="mng-title" title={reviewTip(b.review)}>
            {b.review && <em className="mng-flag mng-flag-first">Review</em>}<ApproveButton page="stronghold" item={b.id} flagged={!!b.review?.length} /><b>{b.name}</b> · <span>{b.blurb}</span>
          </div>
          <div className="mng-view" ref={host}>
            {loading && <div className="mng-loading">{loading}</div>}
            <div className="mng-hint">drag to orbit · scroll to zoom</div>
            {live && gameCam && <div className="mng-gamecam" ref={camHost} aria-label="baked sprite at the game camera" />}
          </div>
          <div className="mng-detail">
            {b.kind === 'fang' ? (<>
              {b.yard !== 'bush' && hasStone(b) && (['wood', 'stone'] as FangTier[]).map((t) => (
                <button key={t} className={'mng-btn' + (fang.tier === t ? ' on' : '')} disabled={!!loading} onClick={() => fangSet({ tier: t })}>{t === 'wood' ? 'Wood' : 'Stone'}</button>
              ))}
              {b.yard !== 'bush' && b.yard !== 'plan' && FANG_STATES.map((st) => (
                <button key={st} className={'mng-btn' + (fang.state === st ? ' on' : '')} disabled={!!loading} onClick={() => fangSet({ state: st })}>{STATE_NAMES[st]}</button>
              ))}
              {b.yard === 'bush' && BERRY_STEPS.slice().reverse().map((v, i) => (
                <button key={v} className={'mng-btn' + (fill === v ? ' on' : '')} onClick={() => { setFill(v); sceneRef.current?.setBushFill(v) }}>{['Full', '2/3', '1/3', 'Picked'][i] ?? v}</button>
              ))}
              {(b.yard === 'gate' || b.yard === 'run') && <button className="mng-btn" disabled={fang.sabotaged && b.yard === 'gate'} onClick={() => sceneRef.current?.toggleGate()}>Open / close gate</button>}
              {(b.yard === 'gate' || b.yard === 'brazier') && <button className={'mng-btn' + (fang.sabotaged ? ' on' : '')} disabled={!!loading || !STANDS.includes(fang.state)} onClick={() => fangSet({ sabotaged: !fang.sabotaged })}>{b.yard === 'gate' ? 'Break the bar' : 'Tear down'}</button>}
              {b.yard === 'run' && <button className={'mng-btn' + (fang.corners ? ' on' : '')} disabled={!!loading} onClick={() => fangSet({ corners: !fang.corners })}>Corners</button>}
              {(b.yard === 'forge' || (b.yard === 'run' && fang.corners)) && <button className="mng-btn" disabled={!!loading} onClick={() => sceneRef.current?.turnFang()}>Turn</button>}
              {b.yard === 'bell' && <button className="mng-btn" onClick={() => sceneRef.current?.ringBell()}>Ring</button>}
              {b.yard === 'plan' && <button className={'mng-btn' + (fang.next ? ' on' : '')} disabled={!!loading} onClick={() => fangSet({ next: !fang.next })}>Next piece</button>}
              {b.yard === 'plan' && <button className={'mng-btn' + (pictures ? ' on' : '')} onClick={() => setPictures(!pictures)}>Pictures</button>}
              {b.yard === 'plan' && pictures && PLAN_PICTURES.map((p) => (
                <span key={p.name} data-testid="plan-picture" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginLeft: 10 }}>
                  <img src={p.url} width={40} height={40} alt={p.name} /><img src={p.url} width={24} height={24} alt="" />{p.name}
                </span>
              ))}
              {b.yard !== 'bush' && b.yard !== 'plan' && <button className={'mng-btn' + (boxes ? ' on' : '')} onClick={() => { setBoxes(!boxes); sceneRef.current?.setFangBoxes(!boxes) }}>Server shade box</button>}
            </>) : live ? (<>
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
          {b.kind === 'fang' && (
            <div className="mng-detail">
              {FANG_TIMES.map((t) => (
                <button key={t} className={'mng-btn' + (fang.time === t ? ' on' : '')} onClick={() => fangSet({ time: t })}>{TIME_NAMES[t]}</button>
              ))}
              View:
              <button className={'mng-btn' + (!fang.gameCam ? ' on' : '')} onClick={() => fangSet({ gameCam: false })}>3D (orbit)</button>
              <button className={'mng-btn' + (fang.gameCam ? ' on' : '')} onClick={() => fangSet({ gameCam: true })}>Game camera</button>
            </div>
          )}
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
