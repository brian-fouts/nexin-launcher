// Crowd test: can this browser show a game's worth of characters? 100 at ~75 px, top down, must stay >= 30 fps.
import { useEffect, useRef, useState } from 'react'
import { COUNTS, TARGET, artRef, crowdRoster, onlyFrom, onlySearch } from './crowdLogic'
import type { CrowdScene, CrowdStats } from './crowdScene'
import { CHARACTERS, type CharacterDetail, type Creature } from './menagerieLogic'
import './menagerie.css'
import ArtFeedback from '../feedback/ArtFeedback'

const ROSTER = crowdRoster(CHARACTERS)

export default function Crowd() {
  const host = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<CrowdScene | null>(null)
  const [count, setCount] = useState<number>(TARGET.count)
  const [detail, setDetail] = useState<CharacterDetail>('game')
  const [shadows, setShadows] = useState(false)
  const [loading, setLoading] = useState<string | null>('Loading…')
  const [stats, setStats] = useState<CrowdStats | null>(null)
  // ?only=<id>: a crowd of one kind (OW16). Only a roster id counts; anything else shows everyone, and the page only
  // ever shows the roster's own names (React text nodes), never the param.
  const [only, setOnly] = useState<Creature | null>(() => onlyFrom(window.location.search, ROSTER))
  const [fire, setFire] = useState(() => new URLSearchParams(window.location.search).get('moves') === 'attack')

  useEffect(() => {
    let disposed = false
    import('./crowdScene').then(({ CrowdScene }) => {
      if (disposed || !host.current) return
      const s = new CrowdScene(host.current)
      s.onStats = setStats
      s.fire = fire
      sceneRef.current = s
      void build(count, detail, shadows, only)
    }).catch((e) => setLoading('Could not start 3D: ' + String(e)))
    return () => { disposed = true; sceneRef.current?.dispose(); sceneRef.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function build(n: number, d: CharacterDetail, sh: boolean, who: Creature | null = only) {
    const s = sceneRef.current
    if (!s) return
    setCount(n); setDetail(d); setShadows(sh); setOnly(who)
    setLoading(`Placing 0 / ${n}…`)
    try {
      const ok = await s.build(n, d, sh, (k) => setLoading(`Placing ${k} / ${n}…`), who ? [who] : ROSTER)
      if (ok) setLoading(null)
    } catch (e) {
      setLoading(`The characters' art isn't in this build (private art: docs/art/README.md): ${String(e)}`)
    }
  }

  function pickOnly(id: string) {
    const who = ROSTER.find((c) => c.id === id) ?? null
    window.history.replaceState(null, '', window.location.pathname + onlySearch(window.location.search, who?.id ?? null))
    void build(count, detail, shadows, who)
  }

  function setMoves(on: boolean) {
    setFire(on)
    if (sceneRef.current) sceneRef.current.fire = on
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
        {/* the stats line sits above the view, always one line high (owner rule: nothing over the view) */}
        <div className="mng-title" data-testid="crowd-stats">
          {loading ? <span className="mng-status">{loading}</span> : stats && (<>
            <b className={ok ? 'crowd-ok' : 'crowd-bad'}>{stats.fps.toFixed(0)} fps</b>
            <span> · {stats.count} {only ? only.name : 'characters'} · {stats.calls} draw calls · {Math.round(stats.triangles / 1000)}k triangles
              · animate {stats.updateMs.toFixed(1)} ms · draw {stats.renderMs.toFixed(1)} ms</span>
          </>)}
        </div>
        <div className="mng-view crowd-view" ref={host} />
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
          <span style={{ marginLeft: 12 }}>Who:</span>
          <select className="mng-btn" aria-label="Who is in the crowd" data-testid="crowd-only" value={only?.id ?? ''}
            disabled={!!loading} onChange={(e) => pickOnly(e.target.value)}>
            <option value="">Everyone</option>
            {ROSTER.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <span style={{ marginLeft: 12 }}>Moves:</span>
          {([[false, 'Now and then'], [true, 'All attack']] as const).map(([v, name]) => (
            <button key={name} className={'mng-btn' + (fire === v ? ' on' : '')} onClick={() => setMoves(v)}>{name}</button>
          ))}
          <span style={{ marginLeft: 12 }}>Shadows:</span>
          {[false, true].map((v) => (
            <button key={String(v)} className={'mng-btn' + (shadows === v ? ' on' : '')} disabled={!!loading}
              onClick={() => void build(count, detail, v)}>{v ? 'On' : 'Off'}</button>
          ))}
        </div>
        <ArtFeedback item={only?.id ?? 'everyone'} name={only ? only.name : 'the crowd'} artRef={() => artRef({ only, count, detail, fire, shadows })} />
      </section>
    </div>
  )
}
