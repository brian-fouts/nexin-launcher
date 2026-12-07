// Crowd test: can this browser show a game's worth of characters? 100 at ~75 px, top down, must stay >= 30 fps.
import { useEffect, useRef, useState } from 'react'
import { COUNTS, TARGET } from './crowdLogic'
import type { CrowdScene, CrowdStats } from './crowdScene'
import type { CharacterDetail } from './menagerieLogic'
import './menagerie.css'

export default function Crowd() {
  const host = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<CrowdScene | null>(null)
  const [count, setCount] = useState<number>(TARGET.count)
  const [detail, setDetail] = useState<CharacterDetail>('game')
  const [shadows, setShadows] = useState(false)
  const [loading, setLoading] = useState<string | null>('Loading…')
  const [stats, setStats] = useState<CrowdStats | null>(null)

  useEffect(() => {
    let disposed = false
    import('./crowdScene').then(({ CrowdScene }) => {
      if (disposed || !host.current) return
      const s = new CrowdScene(host.current)
      s.onStats = setStats
      sceneRef.current = s
      void build(count, detail, shadows)
    }).catch((e) => setLoading('Could not start 3D: ' + String(e)))
    return () => { disposed = true; sceneRef.current?.dispose(); sceneRef.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function build(n: number, d: CharacterDetail, sh: boolean) {
    const s = sceneRef.current
    if (!s) return
    setCount(n); setDetail(d); setShadows(sh)
    setLoading(`Placing 0 / ${n}…`)
    try {
      const ok = await s.build(n, d, sh, (k) => setLoading(`Placing ${k} / ${n}…`))
      if (ok) setLoading(null)
    } catch (e) {
      setLoading(`The characters' art isn't in this build (private art: docs/art/README.md): ${String(e)}`)
    }
  }

  const ok = stats && stats.fps >= TARGET.fps
  return (
    <div className="mng">
      <div className="mng-head">
        <h1>Crowd test</h1>
        <p>A game's worth of characters, seen the way play sees them: top down, about {TARGET.px} px tall.
          The goal is {TARGET.count} on screen at {TARGET.fps} fps or more.</p>
      </div>
      <section className="mng-stage">
        <div className="mng-view crowd-view" ref={host}>
          {loading && <div className="mng-loading">{loading}</div>}
          {stats && (
            <div className="mng-caption" data-testid="crowd-stats">
              <b className={ok ? 'crowd-ok' : 'crowd-bad'}>{stats.fps.toFixed(0)} fps</b>
              <span> · {stats.count} characters · {stats.calls} draw calls · {Math.round(stats.triangles / 1000)}k triangles
                · animate {stats.updateMs.toFixed(1)} ms · draw {stats.renderMs.toFixed(1)} ms</span>
            </div>
          )}
        </div>
        <div className="mng-detail">
          Characters:
          {COUNTS.map((n) => (
            <button key={n} className={'mng-btn' + (count === n ? ' on' : '')} disabled={!!loading}
              onClick={() => void build(n, detail, shadows)}>{n}</button>
          ))}
          <span style={{ marginLeft: 12 }}>Detail:</span>
          {([['game', 'Game'], ['hero', 'Full (cutscenes)']] as const).map(([k, name]) => (
            <button key={k} className={'mng-btn' + (detail === k ? ' on' : '')} disabled={!!loading}
              onClick={() => void build(count, k, shadows)}>{name}</button>
          ))}
          <span style={{ marginLeft: 12 }}>Shadows:</span>
          {[false, true].map((v) => (
            <button key={String(v)} className={'mng-btn' + (shadows === v ? ' on' : '')} disabled={!!loading}
              onClick={() => void build(count, detail, v)}>{v ? 'On' : 'Off'}</button>
          ))}
        </div>
      </section>
    </div>
  )
}
