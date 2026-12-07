// Terrain: the landscapes our games are played on, built live in your browser.
import { useEffect, useRef, useState } from 'react'
import { LANDSCAPES, SURFACE_NOTES, type Landscape } from './terrainLogic'
import type { TerrainScene, View } from './terrainScene'
import './menagerie.css'

const SWATCH: Record<string, string> = { drift: '#f4f8fb', water: '#0d3a52', ice: '#bfe3f7', mirror: '#d9c9ff', fast: '#7cc4f5', packed: '#e3e6ea', rock: '#6b6660' }

export default function Terrain() {
  const host = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<TerrainScene | null>(null)
  const [land, setLand] = useState<Landscape>(LANDSCAPES[0])
  const [view, setView] = useState<View>('orbit')
  const [loading, setLoading] = useState<string | null>('Loading…')

  useEffect(() => {
    let disposed = false
    import('./terrainScene').then(({ TerrainScene }) => {
      if (disposed || !host.current) return
      const s = new TerrainScene(host.current)
      sceneRef.current = s
      s.show(land)
      setLoading(null)
    }).catch((e) => setLoading('Could not start 3D: ' + String(e)))
    return () => { disposed = true; sceneRef.current?.dispose(); sceneRef.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function pick(l: Landscape) { setLand(l); sceneRef.current?.show(l) }
  function look(v: View) { setView(v); sceneRef.current?.setView(v) }

  return (
    <div className="mng">
      <div className="mng-head">
        <h1>Terrain <a className="mng-link" href="/menagerie">Menagerie →</a></h1>
        <p>The landscapes our games are played on, built live in your browser.</p>
      </div>
      <div className="mng-body">
        <aside className="mng-list">
          <div className="mng-group">
            {LANDSCAPES.map((l) => (
              <button key={l.id} className={'mng-pick' + (l.id === land.id ? ' on' : '')} onClick={() => pick(l)}>
                <span>{l.name}</span>
                {l.game && <small>{l.game}</small>}
              </button>
            ))}
          </div>
        </aside>
        <section className="mng-stage">
          <div className="mng-view" ref={host}>
            {loading && <div className="mng-loading">{loading}</div>}
            <div className="mng-caption"><b>{land.name}</b> · {land.blurb}</div>
            {view === 'orbit' && <div className="mng-hint">drag to orbit · scroll to zoom</div>}
          </div>
          <div className="mng-detail">
            View:
            {([['orbit', 'Orbit'], ['game', 'Game (top down)']] as const).map(([k, name]) => (
              <button key={k} className={'mng-btn' + (view === k ? ' on' : '')} onClick={() => look(k)}>{name}</button>
            ))}
          </div>
          <ul className="ter-key">
            {Object.entries(SURFACE_NOTES).map(([k, note]) => (
              <li key={k}><i style={{ background: SWATCH[k] }} />{note}</li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}
