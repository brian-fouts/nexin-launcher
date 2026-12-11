// Menagerie: see every monster and creature our games use, and make it walk, run, attack, die...
import { useEffect, useRef, useState } from 'react'
import { ALL, DETAIL, PLAYER_COLORS, buttons, reviewView, search, startCreature, startDetail, type Button, type Creature, type Detail } from './menagerieLogic'
import type { MenagerieScene, SceneState } from './menagerieScene'
import { framesRequest, type FramesHook } from './menagerieFrames'
import './menagerie.css'

export default function Menagerie() {
  const host = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<MenagerieScene | null>(null)
  const [creature, setCreature] = useState<Creature>(() => startCreature(window.location.search))
  const [loading, setLoading] = useState<string | null>('Loading…')
  const [btns, setBtns] = useState<Button[]>([])
  const [state, setState] = useState<SceneState>({ gait: 'walk', acting: null, dead: false })
  const [note, setNote] = useState<string | null>(null)
  const [stats, setStats] = useState<string>('')
  const [detail, setDetail] = useState<Detail>(() => startDetail(window.location.search))
  const [query, setQuery] = useState('')
  const shown = search(ALL, query)
  const [color, setColor] = useState<string>(PLAYER_COLORS[0])
  const [gameCam, setGameCam] = useState(false)
  const camHost = useRef<HTMLDivElement>(null)

  // a building's "game camera" view: its baked sprite on grass at 1x (full map) and 3x, redrawn per colour
  useEffect(() => {
    const el = camHost.current
    if (!gameCam || !creature.building || loading || !el) return
    let live = true
    void sceneRef.current?.gameView().then((c) => { if (live && c) el.replaceChildren(c) })
    return () => { live = false }
  }, [gameCam, creature, color, loading])

  useEffect(() => {
    let disposed = false
    import('./menagerieScene').then(({ MenagerieScene }) => {
      if (disposed || !host.current) return
      const s = new MenagerieScene(host.current)
      s.onState = setState
      sceneRef.current = s
      s.review = reviewView(window.location.search)
      if (s.review) (window as unknown as { menagerie: MenagerieScene }).menagerie = s // scripts/art-motion.py
      void load(startCreature(window.location.search), detail).then(() => {
        // frame strips for motion reviews (scripts/art-frames.mjs): only for ?frames=1&pick=<a character's id>
        if (disposed || !framesRequest(window.location.search, ALL)) return
        const hook = s.framesHook()
        if (hook) (window as unknown as { __menagerieFrames?: FramesHook }).__menagerieFrames = hook
      })
    }).catch((e) => setLoading('Could not start 3D: ' + String(e)))
    return () => { disposed = true; sceneRef.current?.dispose(); sceneRef.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function load(c: Creature, d: Detail = detail) {
    const s = sceneRef.current
    setCreature(c)
    setNote(null)
    if (!s) return
    setLoading(`Building ${c.name}…`)
    try {
      const a = await s.show(c, d)
      if (!a) return // replaced by a newer pick
      setBtns(c.building ? [] : buttons(a.gaits, a.actions, c.labels))
      setStats(c.building ? `${('triangles' in a.stats ? a.stats.triangles : 0).toLocaleString()} triangles · baked into the game's sprite` : `${a.stats.vertices.toLocaleString()} vertices · ${a.stats.bones} bones` +
        (c.model ? (c.flies ? ` · flies ${(a.gears.fly ?? 0).toFixed(1)} m/s, always airborne` : ` · walks ${(a.gears.walk ?? 0).toFixed(2)} m/s`) : '') +
        (c.model && 'slip' in a && window.location.search.includes('debug') ? ` · foot slip ${JSON.stringify(a.slip)}` : ''))
      setLoading(null)
    } catch (e) {
      setLoading(c.model ? `${c.name}'s art isn't in this build (private art: docs/art/README.md)` : `Could not build ${c.name}: ${String(e)}`)
    }
  }

  async function press(b: Button) {
    const s = sceneRef.current
    if (!s) return
    setNote(null)
    if (b.kind === 'gait') s.setGait(b.verb)
    else if (b.kind === 'still') s.standStill()
    else {
      const r = await s.act(b.verb)
      if (r === 'refused') setNote(state.dead ? 'It\'s dead: press Stand to bring it back.' : `${b.label} isn't possible right now.`)
    }
  }

  const active = (b: Button) =>
    b.kind === 'action' ? state.acting === b.verb || (b.verb === 'death' && state.dead) : !state.dead && state.gait === b.verb

  const list = (items: Creature[]) => (
    <div className="mng-group">
      {items.map((c) => (
        <button key={c.id} className={'mng-pick' + (c.id === creature.id ? ' on' : '')} onClick={() => void load(c)}>
          <span>{c.name}{c.review && <em className="mng-flag">Review</em>}</span>
          {c.role && <small>{c.role}</small>}
          {c.review && <small className="mng-review">{c.review}</small>}
        </button>
      ))}
    </div>
  )

  return (
    <div className="mng mng-fit">
      <div className="mng-head">
        <h1>Menagerie <a className="mng-link" href="/crowd">Crowd test →</a></h1>
        <p>Every creature in our games, built live in your browser. Pick one, then make it move.</p>
      </div>
      <div className="mng-body">
        <aside className="mng-side">
          <input className="mng-search" type="search" placeholder="Search creatures…" value={query} aria-label="Search creatures"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && shown[0]) void load(shown[0]) }} />
          <div className="mng-list">
            {shown.length ? list(shown) : <p className="mng-none">Nothing matches “{query}”.</p>}
          </div>
        </aside>
        <section className="mng-stage">
          <div className="mng-view" ref={host}>
            {loading && <div className="mng-loading">{loading}</div>}
            <div className="mng-caption">
              <b>{creature.name}</b>{creature.role ? ` · ${creature.role}` : ''}
              {stats && <span> · {stats}</span>}
              {creature.review && <div className="mng-review">For review: {creature.review}</div>}
            </div>
            <div className="mng-hint">drag to orbit · scroll to zoom</div>
            {creature.building && gameCam && <div className="mng-gamecam" ref={camHost} aria-label="baked sprite at the game camera" />}
          </div>
          <div className="mng-detail">
            Detail:
            {DETAIL.map(([k, name]) => (
              <button key={k} className={'mng-btn' + (detail === k ? ' on' : '')} disabled={!!loading}
                onClick={() => { setDetail(k); void load(creature, k) }}>{name}</button>
            ))}
          </div>
          {creature.colors && (
            <div className="mng-detail mng-colors">
              Player colour:
              {PLAYER_COLORS.map((css) => (
                <button key={css} title={css} aria-label={`colour ${css}`} className={'mng-swatch' + (color === css ? ' on' : '')}
                  style={{ background: css }} onClick={() => { setColor(css); sceneRef.current?.setColor(css) }} />
              ))}
            </div>
          )}
          {creature.building && (
            <div className="mng-detail">
              View:
              <button className={'mng-btn' + (!gameCam ? ' on' : '')} onClick={() => setGameCam(false)}>3D (orbit)</button>
              <button className={'mng-btn' + (gameCam ? ' on' : '')} disabled={!!loading} onClick={() => setGameCam(true)}>Game camera (baked sprite, 1x)</button>
            </div>
          )}
          <div className="mng-buttons">
            {btns.map((b) => (
              <button key={b.kind + b.verb} disabled={!!loading}
                className={'mng-btn ' + b.kind + (active(b) ? ' on' : '') + (b.verb === 'death' ? ' die' : '')}
                onClick={() => void press(b)}>{b.label}</button>
            ))}
          </div>
          {note && <div className="mng-note">{note}</div>}
          <p className="mng-credit">
            Creatures: <a href="https://github.com/majidmanzarpour/threejs-procedural-animals" target="_blank" rel="noreferrer">
            three.js Procedural Animals</a> by Majid Manzarpour (MIT).
          </p>
        </section>
      </div>
    </div>
  )
}
