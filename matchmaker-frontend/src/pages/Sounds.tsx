// Sounds: every sound our games can make, grouped by game, to hear and review (docs/matchmaker-spec.md §16,
// docs/tech/sounds-page.md). DOM only, no render loop (B3). Playback (S1-S4): one shared <audio preload="none">, no
// crossorigin, no Web Audio, no fetch; nothing is requested until a play; end, a second play or leaving the page pauses
// and clears src. A failed load says "Could not load" in that row and the stage panel, never over the page.
import { useEffect, useRef, useState } from 'react'
import { artRef, GAMES, groupByGame, homeGroup, REVIEW_GROUP, soundFromQuery, SOUNDS, soundUrl, UNUSED_GROUP, type Sound } from './soundsLogic'
import './menagerie.css'
import { ReviewNote, reviewTip } from './ReviewNote'
import ArtFeedback from '../feedback/ArtFeedback'
import ApproveButton from '../feedback/ApproveButton'

const NOT_LOADED = 'Could not load'

/** The page's sounds, as props so tests can pass their own (flag on/off). */
export default function Sounds({ sounds = SOUNDS, games = GAMES }: { sounds?: Sound[]; games?: string[] }) {
  const groups = groupByGame(sounds, games)
  // the stage follows the open game: a ?sound= link opens that sound's (first listed) game, else the first game with
  // sounds and its first sound
  const [start] = useState(() => {
    const linked = soundFromQuery(window.location.search, sounds)
    if (linked) return { sound: linked, game: homeGroup(linked) }
    const g = groups.find((x) => x.sounds.length)!
    return { sound: g.sounds[0], game: g.game }
  })
  const [sound, setSound] = useState<Sound>(start.sound)
  const [game, setGame] = useState<string>(start.game)
  // the open game in the side menu: the picked sound's game to start with
  const [open, setOpen] = useState<string | null>(game)
  const [playing, setPlaying] = useState<string | null>(null)
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set())
  const audio = useRef<HTMLAudioElement>(null)
  const current = useRef<string | null>(null)
  const side = useRef<HTMLDivElement>(null)

  // opened by a ?sound= link: bring the picked row into view in the side list
  useEffect(() => {
    if (!soundFromQuery(window.location.search, sounds)) return
    const el = [...(side.current?.querySelectorAll<HTMLElement>('.mng-pick') ?? [])].find((r) => r.dataset.sound === sound.id)
    el?.scrollIntoView?.({ block: 'nearest' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function clear(a = audio.current) {
    current.current = null
    if (!a) return
    a.pause()
    if (a.hasAttribute('src')) { a.removeAttribute('src'); a.load() }
  }
  function stop() { clear(); setPlaying(null) }
  function fail(id: string) {
    if (current.current !== id) return // an old play: its stop already cleared it
    stop()
    setFailed((f) => new Set(f).add(id))
  }

  function play(s: Sound) {
    const a = audio.current
    if (!a) return
    const again = current.current === s.id
    clear()
    if (again) { setPlaying(null); return }
    current.current = s.id
    setPlaying(s.id)
    setFailed((f) => { if (!f.has(s.id)) return f; const n = new Set(f); n.delete(s.id); return n })
    a.src = soundUrl(s, window.location)
    try {
      const p = a.play()
      if (p && typeof p.catch === 'function') p.catch(() => fail(s.id))
    } catch { fail(s.id) }
  }

  // leaving the page stops the sound and its download (the ref is already detached when this runs: keep the element)
  useEffect(() => {
    const a = audio.current
    return () => clear(a)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function pick(s: Sound, g: string) {
    setSound(s)
    setGame(g)
    setOpen(g)
    window.history.replaceState(null, '', `${window.location.pathname}?sound=${encodeURIComponent(s.id)}`)
  }

  const others = (groups.find((g) => g.game === game)?.sounds ?? []).filter((s) => s.id !== sound.id)
  const on = playing === sound.id

  return (
    <div className="mng snd">
      <div className="mng-head">
        <h1>Sounds <a className="mng-link" href="/menagerie">Menagerie →</a></h1>
        <p>Every sound our games can make, by game. Pick one and press play.</p>
      </div>
      <div className="mng-body">
        <aside className="mng-side">
          <div className="mng-list" ref={side}>
            {/* a nested menu (owner 2026-12-19): one row per game, click to open its sounds, one game open at a time */}
            {groups.map((g) => {
              const isOpen = open === g.game
              const flags = g.sounds.some((s) => s.review?.length)
              const repl = g.sounds.some((s) => s.replace)
              // a game with no sounds is a plain row, not something to open (no dead end)
              const waiting = sounds.some((s) => s.review?.length && s.games.includes(g.game))
              if (!g.sounds.length) return (
                <div key={g.game} className="snd-game empty" data-testid={`snd-group-${g.game}`}>
                  <div className="snd-game-row">
                    <span className="snd-game-title"><span className="snd-caret" aria-hidden /><span className="snd-game-name">{g.game}</span></span>
                    <span className="snd-game-meta"><small className="snd-none-inline">{waiting ? 'all in Needs review' : 'no sounds yet'}</small></span>
                  </div>
                </div>
              )
              return (
              <div key={g.game} className={'snd-game' + (isOpen ? ' open' : '') + (g.game === REVIEW_GROUP ? ' snd-review-group' : '')} data-testid={`snd-group-${g.game}`}>
                {/* name first at full width; the markers + count follow on the same line where they fit, else wrap below */}
                <button type="button" className="snd-game-row" aria-expanded={isOpen} onClick={() => (isOpen ? setOpen(null) : pick(g.sounds[0], g.game))}>
                  <span className="snd-game-title"><span className="snd-caret" aria-hidden>{isOpen ? '▾' : '▸'}</span><span className="snd-game-name">{g.game}</span></span>
                  <span className="snd-game-meta">
                    {flags && <em className="mng-flag">Review</em>}
                    {repl && <em className="mng-replace">To be replaced</em>}
                    <small className="snd-count">{g.sounds.length}</small>
                  </span>
                </button>
                {isOpen && <div className="snd-game-sounds">
                {g.sounds.map((s) => (
                  <button key={s.id} className={'mng-pick' + (s.id === sound.id ? ' on' : '')} data-sound={s.id} onClick={() => pick(s, g.game)}>
                    <span>{s.name}{s.review?.length ? <em className="mng-flag">Review</em> : null}{s.replace && <em className="mng-replace">To be replaced</em>}</span>
                    <small>{g.game === REVIEW_GROUP ? `${s.games.length ? s.games.join(', ') : UNUSED_GROUP}: ${s.usedFor}` : s.usedFor}</small>
                    {failed.has(s.id) && <small className="snd-err">{NOT_LOADED}</small>}
                    <ReviewNote review={s.review} />
                  </button>
                ))}
                </div>}
              </div>
              )
            })}
          </div>
        </aside>
        <section className="mng-stage">
          <div className="mng-title" data-testid="mng-title" title={reviewTip(sound.review, 'Review: ')}>
            {sound.review?.length ? <em className="mng-flag mng-flag-first">Review</em> : null}<b>{sound.name}</b> · <span>{sound.usedFor}</span>
          </div>
          <div className="snd-panel" data-testid="snd-panel">
            {/* review sits with the sound (owner 2026-12-20: "sound is not reviewable on the website"): Play, Approve,
                what to listen for and the feedback box together, above the facts, so no scrolling at laptop size */}
            <div className="snd-actions">
              <button type="button" className={'snd-play' + (on ? ' on' : '')} aria-pressed={on} onClick={() => play(sound)}>
                {on ? '■ Stop' : '▶ Play'}
              </button>
              <ApproveButton page="sounds" item={sound.id} flagged={!!sound.review?.length} />
            </div>
            {failed.has(sound.id) && <p className="snd-err" role="status">{NOT_LOADED}</p>}
            <div className="snd-review" data-testid="snd-review">
              {sound.review?.length ? <div className="snd-listen"><b>Listen for</b><ReviewNote review={sound.review} /></div> : null}
              <ArtFeedback item={sound.id} name={sound.name} artRef={() => artRef(sound)} />
            </div>
            <dl className="snd-facts">
              <dt>Games</dt><dd>{sound.games.length ? sound.games.join(', ') : UNUSED_GROUP}</dd>
              <dt>Used for</dt><dd>{sound.usedFor}</dd>
              <dt>Source</dt><dd>{sound.source}</dd>
              {sound.replace && <><dt>To be replaced</dt><dd className="snd-reason">{sound.replace}</dd></>}
            </dl>
            <div className="snd-others">
              <h2>More from {game}</h2>
              {others.length === 0 && <p className="snd-none">No other sounds here</p>}
              <div className="mng-buttons">
                {others.map((s) => (
                  <button key={s.id} type="button" data-sound={s.id} aria-pressed={playing === s.id}
                    className={'mng-btn snd-mini' + (playing === s.id ? ' on' : '') + (failed.has(s.id) ? ' failed' : '')}
                    title={failed.has(s.id) ? NOT_LOADED : s.usedFor} onClick={() => play(s)}>
                    {playing === s.id ? '■' : '▶'} {s.name}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>
      </div>
      <audio ref={audio} preload="none" onEnded={stop} onError={() => { if (current.current) fail(current.current) }} />
    </div>
  )
}
