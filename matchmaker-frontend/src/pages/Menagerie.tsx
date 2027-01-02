// Menagerie: see every monster and creature our games use, and make it walk, run, attack, die...
import { useEffect, useRef, useState } from 'react'
import { ALL, DETAIL, GEO_TEAMS, PLAYER_COLORS, artRef, buildFailText, buttons, gunChoices, pressAction, reviewView, reviewYaw, search, startCreature, startDetail, type Button, type Creature, type Detail } from './menagerieLogic'
import type { MenagerieScene, SceneState } from './menagerieScene'
import type { BeastLook } from './fangBeasts'
import { framesRequest, type FramesHook } from './menagerieFrames'
import { SIDE_LEVELS, hasLevels } from './menagerieLevels'
import { ShriekSound, hasShriekSound } from './menagerieShriek'
import { showInAddress } from './shareLink'
import { parseFrameLink, pauseRow, type PausedFrame } from './menageriePause'
import PauseToggle from './PauseToggle'
import './menagerie.css'
import { ReviewNote, reviewTip } from './ReviewNote'
import { TITLES } from './fangTitles'
import ArtFeedback from '../feedback/ArtFeedback'
import ApproveButton from '../feedback/ApproveButton'

const BEAST_LOOKS: [BeastLook, string][] = [['plain', 'Plain'], ['enchanted', 'Enchanted'], ['drained', 'Carcass']]
/** A dead body takes only Stand (AS3: the graph refuses every other button). */
const DEAD_NOTE = 'It\'s dead: press Stand still to bring it back.'

export default function Menagerie() {
  const host = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<MenagerieScene | null>(null)
  const shriek = useRef<ShriekSound | null>(null) // the Harpy's Shriek button voice (art step 11)
  const lastPress = useRef<string | null>(null) // the last pressed button's label, for art feedback (no re-render)
  const pressSeq = useRef(0) // counts presses: a lead-in (LEAD_IN) whose button was overtaken drops its action
  const [creature, setCreature] = useState<Creature>(() => startCreature(window.location.search, window.location.pathname))
  const [loading, setLoading] = useState<string | null>('Loading…')
  const [btns, setBtns] = useState<Button[]>([])
  const [state, setState] = useState<SceneState>({ gait: 'walk', acting: null, dead: false })
  const [note, setNote] = useState<string | null>(null)
  const [stats, setStats] = useState<string>('')
  const [detail, setDetail] = useState<Detail>(() => startDetail(window.location.search))
  const [query, setQuery] = useState('')
  const shown = search(ALL, query)
  const [color, setColor] = useState<string>(PLAYER_COLORS[0])
  const [geoTeam, setGeoTeam] = useState(0)
  // the long-gun picker (OW16): which gun the shown character holds; null = its own
  const [gun, setGun] = useState<string | null>(null)
  // Of Fire and Fang's creatures: plain, Enchanted or Carcass (fangBeasts.ts)
  const [look, setLook] = useState<BeastLook>('plain')
  // Of Fire and Fang F6 A3: the victim the vampire's feed / drag / cover act on (?victim=<id> for the review recordings)
  const [victimPick, setVictimPick] = useState<string | null>(() => new URLSearchParams(window.location.search).get('victim'))
  // Castle Squabble's units at L1/L4/L7/L10 side by side (menagerieLevels.ts); ?levels=1 opens with it on
  // the pause/play toggle (owner 2026-12-19): freeze a problem frame to screenshot it; the camera still orbits
  const [title, setTitle] = useState<string>(() => { const t = new URLSearchParams(window.location.search).get('title'); return t && TITLES.includes(t) ? t : '' })
  useEffect(() => { sceneRef.current?.setTitle(title || null) }, [title, loading])
  const [paused, setPaused] = useState(false)
  // "Report this frame" (owner 2026-12-19): the paused frame goes with the feedback, so it can be rebuilt exactly
  const reported = useRef<PausedFrame | null>(null)
  const [reportKey, setReportKey] = useState(0)
  const [levels, setLevels] = useState(() => new URLSearchParams(window.location.search).get('levels') === '1')

  useEffect(() => {
    let disposed = false
    import('./menagerieScene').then(({ MenagerieScene }) => {
      if (disposed || !host.current) return
      const s = new MenagerieScene(host.current)
      s.onState = setState
      sceneRef.current = s
      s.review = reviewView(window.location.search)
      s.reviewYaw = reviewYaw(window.location.search)
      s.levels = levels
      if (victimPick) void s.setVictim(victimPick) // before the first load: picks which body it loads
      if (s.review) (window as unknown as { menagerie: MenagerieScene }).menagerie = s // scripts/art-motion.py
      void load(startCreature(window.location.search, window.location.pathname), detail).then(() => {
        // a reported frame's link (?frame=&cam=): that clip time, from that camera, frozen; the drag still orbits
        const fl = parseFrameLink(window.location.search)
        if (!disposed && fl) setNote(s.showFrame(fl.clip, fl.t, fl.cam)
          ? `Reported frame: ${fl.clip} at ${fl.t} s. Drag to orbit; pick a creature to play again.`
          : `That frame's clip (${fl.clip}) isn't on this creature now.`)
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
    lastPress.current = null
    reported.current = null
    setGun(null)
    setLook('plain')
    if (!s) return
    setLoading(`Building ${c.name}…`)
    try {
      const a = await s.show(c, d)
      if (!a) return // replaced by a newer pick
      setBtns(buttons(a.gaits, a.actions, c.labels))
      if (a.actions.some((v) => hasShriekSound(c.id, v))) void (shriek.current ??= new ShriekSound()).preload() // decoded once
      if ('note' in a) { setStats(a.note); setLoading(null); return }
      setStats(`${a.stats.vertices.toLocaleString()} vertices · ${a.stats.bones} bones` +
        (c.model ? (c.flies ? ` · flies ${(a.gears.fly ?? 0).toFixed(1)} m/s, always airborne` : ` · walks ${(a.gears.walk ?? 0).toFixed(2)} m/s`) : '') +
        (c.model && 'slip' in a && window.location.search.includes('debug') ? ` · foot slip ${JSON.stringify(a.slip)}` : ''))
      setLoading(null)
    } catch (e) {
      console.error(e) // the real error, not only the message below
      setLoading(buildFailText(c.name, !!c.model, e))
    }
  }

  async function press(b: Button) {
    const s = sceneRef.current
    if (!s) return
    setNote(null)
    lastPress.current = b.label
    if (b.kind !== 'action') pressSeq.current++ // (a gait or Stand still cancels a pending lead-in)
    if (b.kind === 'gait') { if (s.setGait(b.verb) === 'refused') setNote(DEAD_NOTE) }
    else if (b.kind === 'still') s.standStill()
    else {
      if (hasShriekSound(creature.id, b.verb)) void (shriek.current ??= new ShriekSound()).press() // with the clip's start
      const n = ++pressSeq.current
      const r = await pressAction((v) => s.act(v), b.verb, (sec) => new Promise((ok) => setTimeout(ok, sec * 1000)), () => pressSeq.current === n)
      if (r === 'refused') setNote(state.dead || s.state.dead ? DEAD_NOTE : `${b.label} isn't possible right now.`)
    }
  }

  const active = (b: Button) =>
    b.kind === 'action' ? state.acting === b.verb || (b.verb === 'death' && state.dead) : !state.dead && state.gait === b.verb

  // the pause toggle opens the top row, left of its label (feedback a18a52d6); the skimmer has no Detail row
  const pauseAt = pauseRow({
    detail: creature.vehicle !== 'skimmer', levels: hasLevels(creature), colors: !!creature.colors, look: !!creature.beast,
    victims: !!creature.victim?.drag, guns: gunChoices(creature).length > 0, team: creature.skimmer === 'geo',
  })
  const pauseBtn = <PauseToggle paused={paused} onToggle={() => { const s = sceneRef.current; if (s) setPaused(s.togglePause()) }} />

  const list = (items: Creature[]) => (
    <div className="mng-group">
      {items.map((c) => (
        <button key={c.id} className={'mng-pick' + (c.id === creature.id ? ' on' : '')} onClick={() => { showInAddress('menagerie', ALL, c); void load(c) }}>
          <span>{c.name}{c.review && <em className="mng-flag">Review</em>}</span>
          {c.role && <small>{c.role}</small>}
          <ReviewNote review={c.review} />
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
          <ArtFeedback item={creature.id} name={creature.name} artRef={() => artRef({
            creature, clip: lastPress.current, gait: state.gait, detail, color: creature.colors ? color : null,
            look: creature.beast ? look : null, gun, victim: creature.victim?.drag ? victimPick : null, levels: hasLevels(creature) && levels,
            frame: reported.current,
          })} openKey={reportKey} onSent={() => { reported.current = null }} />
        </aside>
        <section className="mng-stage">
          {/* the name line sits above the view and the review note in the side list (owner rule: nothing over the view) */}
          <div className="mng-title" data-testid="mng-title" title={reviewTip(creature.review)}>
            {creature.review && <em className="mng-flag mng-flag-first">Review</em>}
            <ApproveButton page="menagerie" item={creature.id} flagged={!!creature.review?.length} />
            <b>{creature.name}</b>{creature.role ? ` · ${creature.role}` : ''}
            {stats && <span> · {stats}</span>}
          </div>
          <div className="mng-view" ref={host}>
            {loading && <div className="mng-loading">{loading}</div>}
            {creature.vehicle !== 'skimmer' && creature.vehicle !== 'siege' && <div className="mng-hint">drag to orbit · scroll to zoom</div>}
          </div>
          {creature.vehicle !== 'skimmer' && <div className="mng-detail" data-testid="mng-detail">
            {pauseAt === 'detail' && pauseBtn}
            Detail:
            {DETAIL.map(([k, name]) => (
              <button key={k} className={'mng-btn' + (detail === k ? ' on' : '')} disabled={!!loading}
                onClick={() => { setDetail(k); void load(creature, k) }}>{name}</button>
            ))}
          </div>}
          {hasLevels(creature) && (
            <div className="mng-detail">
              {pauseAt === 'levels' && pauseBtn}
              Castle Squabble levels:
              {([[false, 'One'], [true, SIDE_LEVELS.map((l) => `L${l}`).join(' · ')]] as const).map(([on, name]) => (
                <button key={name} className={'mng-btn' + (levels === on ? ' on' : '')} disabled={!!loading}
                  onClick={() => { setLevels(on); if (sceneRef.current) sceneRef.current.levels = on; void load(creature) }}>{name}</button>
              ))}
            </div>
          )}
          {creature.colors && (
            <div className="mng-detail mng-colors">
              {pauseAt === 'colors' && pauseBtn}
              Player colour:
              {PLAYER_COLORS.map((css) => (
                <button key={css} title={css} aria-label={`colour ${css}`} className={'mng-swatch' + (color === css ? ' on' : '')}
                  style={{ background: css }} onClick={() => { setColor(css); sceneRef.current?.setColor(css) }} />
              ))}
            </div>
          )}
          {creature.beast && (
            <div className="mng-detail" data-testid="mng-look">
              {pauseAt === 'look' && pauseBtn}
              Look:
              {BEAST_LOOKS.map(([k, name]) => (
                <button key={k} className={'mng-btn' + (look === k ? ' on' : '')} disabled={!!loading}
                  onClick={() => { setLook(k); void sceneRef.current?.setLook(k) }}>{name}</button>
              ))}
            </div>
          )}
          {creature.victim?.drag && (
            <div className="mng-detail" data-testid="mng-victims">
              {pauseAt === 'victims' && pauseBtn}
              Victim:
              {creature.victim.drag.map((v, _i, all) => (
                <button key={v.id} className={'mng-btn' + ((all.some((d) => d.id === victimPick) ? victimPick : all[0].id) === v.id ? ' on' : '')}
                  disabled={!!loading} onClick={() => { setVictimPick(v.id); void sceneRef.current?.setVictim(v.id) }}>{v.name}</button>
              ))}
            </div>
          )}
          {creature.titles && (
            <div className="mng-detail" data-testid="mng-titles">
              <label>Title:{' '}
                <select className="mng-btn" value={title} onChange={(e) => setTitle(e.target.value)}>
                  <option value="">Off</option>
                  {TITLES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </label>
            </div>
          )}
          {gunChoices(creature).length > 0 && (
            <div className="mng-detail" data-testid="mng-guns">
              {pauseAt === 'guns' && pauseBtn}
              Gun:
              {gunChoices(creature).map(([id, name], i) => (
                <button key={id} className={'mng-btn' + ((gun ?? (i === 0 ? id : null)) === id ? ' on' : '')} disabled={!!loading}
                  onClick={() => { setGun(id); void sceneRef.current?.setGun(id) }}>{name}</button>
              ))}
            </div>
          )}
          {creature.skimmer === 'geo' && (
            <div className="mng-detail mng-colors">
              {pauseAt === 'team' && pauseBtn}
              Team colour:
              {GEO_TEAMS.map(([css, name, t]) => (
                <button key={css} title={name} aria-label={`team ${name}`} className={'mng-swatch' + (geoTeam === t ? ' on' : '')}
                  style={{ background: css }} onClick={() => { setGeoTeam(t); sceneRef.current?.setSkimmerTeam(t) }} />
              ))}
            </div>
          )}
          <div className="mng-buttons">
            {pauseAt === 'buttons' && pauseBtn}
            {paused && <button className="mng-btn mng-report" data-testid="mng-report" disabled={!!loading}
              title="Send this exact frame and camera angle with a note (the form opens on the left)"
              onClick={() => { const f = sceneRef.current?.pausedFrame(); if (f) { reported.current = f; setReportKey((k) => k + 1) } }}>
              Report this frame</button>}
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
