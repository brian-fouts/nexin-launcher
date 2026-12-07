// Terrain: the trees, rocks, snow, ice and water our games are built from, one piece at a time (owner: a quick way to
// see how each looks and give feedback; not whole levels).
import { useEffect, useRef, useState } from 'react'
import { PIECES, type Piece } from './terrainLogic'
import type { TerrainScene } from './terrainScene'
import './menagerie.css'

const GROUPS = [...new Set(PIECES.map((p) => p.group))]

export default function Terrain() {
  const host = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<TerrainScene | null>(null)
  const [piece, setPiece] = useState<Piece>(PIECES[0])
  const [loading, setLoading] = useState<string | null>('Loading…')

  useEffect(() => {
    let disposed = false
    import('./terrainScene').then(({ TerrainScene }) => {
      if (disposed || !host.current) return
      const s = new TerrainScene(host.current)
      sceneRef.current = s
      s.show(piece)
      setLoading(null)
    }).catch((e) => setLoading('Could not start 3D: ' + String(e)))
    return () => { disposed = true; sceneRef.current?.dispose(); sceneRef.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function pick(p: Piece) { setPiece(p); sceneRef.current?.show(p) }

  return (
    <div className="mng">
      <div className="mng-head">
        <h1>Terrain <a className="mng-link" href="/effects">Effects →</a></h1>
        <p>The trees, rocks, snow, ice and water our games are built from. Pick one; drag to look around.</p>
      </div>
      <div className="mng-body">
        <aside className="mng-list">
          {GROUPS.map((g) => (
            <div className="mng-group" key={g}>
              <h2>{g}</h2>
              {PIECES.filter((p) => p.group === g).map((p) => (
                <button key={p.id} className={'mng-pick' + (p.id === piece.id ? ' on' : '')} onClick={() => pick(p)}>
                  <span>{p.name}</span>
                </button>
              ))}
            </div>
          ))}
        </aside>
        <section className="mng-stage">
          <div className="mng-view" ref={host}>
            {loading && <div className="mng-loading">{loading}</div>}
            <div className="mng-caption"><b>{piece.name}</b> · {piece.blurb}</div>
            <div className="mng-hint">drag to orbit · scroll to zoom</div>
          </div>
        </section>
      </div>
    </div>
  )
}
