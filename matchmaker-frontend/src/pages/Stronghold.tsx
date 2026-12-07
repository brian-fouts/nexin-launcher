// Stronghold: the towers and buildings our games use, one at a time (owner: a quick look, for feedback).
import { useEffect, useRef, useState } from 'react'
import { BUILDINGS, LEVELS, STAGES, type Building } from './strongholdLogic'
import type { StrongholdScene } from './strongholdScene'
import './menagerie.css'

export default function Stronghold() {
  const host = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<StrongholdScene | null>(null)
  const [b, setB] = useState<Building>(BUILDINGS[0])
  const [level, setLevel] = useState(1)
  const [stage, setStage] = useState(0)
  const [burning, setBurning] = useState(false)
  const [firing, setFiring] = useState(false)
  const [loading, setLoading] = useState<string | null>('Loading…')

  useEffect(() => {
    let disposed = false
    import('./strongholdScene').then(({ StrongholdScene }) => {
      if (disposed || !host.current) return
      const s = new StrongholdScene(host.current)
      sceneRef.current = s
      void s.show(b, level, stage, burning)
      setLoading(null)
    }).catch((e) => setLoading('Could not start 3D: ' + String(e)))
    return () => { disposed = true; sceneRef.current?.dispose(); sceneRef.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function pick(x: Building) { setB(x); void sceneRef.current?.show(x, level, stage, burning) }

  return (
    <div className="mng">
      <div className="mng-head">
        <h1>Stronghold <a className="mng-link" href="/terrain">Terrain →</a></h1>
        <p>The towers and buildings our games use. Pick one; drag to look around.</p>
      </div>
      <div className="mng-body">
        <aside className="mng-list">
          {(['model', 'castle', 'tower'] as const).map((k) => (
            <div className="mng-group" key={k}>
              <h2>{k === 'model' ? 'New buildings (for review)' : k === 'castle' ? 'Castles' : 'Towers'}</h2>
              {BUILDINGS.filter((x) => x.kind === k).map((x) => (
                <button key={x.id} className={'mng-pick' + (x.id === b.id ? ' on' : '')} onClick={() => pick(x)}>
                  <span>{x.name}</span>
                  <small>{x.usedIn}</small>
                </button>
              ))}
            </div>
          ))}
        </aside>
        <section className="mng-stage">
          <div className="mng-view" ref={host}>
            {loading && <div className="mng-loading">{loading}</div>}
            <div className="mng-caption"><b>{b.name}</b> · {b.blurb}</div>
            <div className="mng-hint">drag to orbit · scroll to zoom</div>
          </div>
          <div className="mng-detail">
            {b.kind === 'model' ? (<span>A realistic building up for review: pick the ones you like for Bling My Grunt and Castle Squabble.</span>) : b.kind === 'tower' ? (<>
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
        </section>
      </div>
    </div>
  )
}
