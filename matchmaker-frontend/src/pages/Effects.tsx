// Effects: the special effects our games use, each looping live in your browser.
import { useEffect, useRef, useState } from 'react'
import { EFFECTS, artRef, effectFromQuery, type Effect } from './effectsLogic'
import type { EffectsScene } from './effectsScene'
import './menagerie.css'
import { ReviewNote, reviewTip } from './ReviewNote'
import ArtFeedback from '../feedback/ArtFeedback'
import ApproveButton from '../feedback/ApproveButton'

export default function Effects() {
  const host = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<EffectsScene | null>(null)
  const [effect, setEffect] = useState<Effect>(() => effectFromQuery(window.location.search) ?? EFFECTS[1])
  const [loading, setLoading] = useState<string | null>('Loading…')

  useEffect(() => {
    let disposed = false
    import('./effectsScene').then(({ EffectsScene }) => {
      if (disposed || !host.current) return
      const s = new EffectsScene(host.current)
      sceneRef.current = s
      s.show(effect.id)
      setLoading(null)
    }).catch((e) => setLoading('Could not start 3D: ' + String(e)))
    return () => { disposed = true; sceneRef.current?.dispose(); sceneRef.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function pick(e: Effect) { setEffect(e); sceneRef.current?.show(e.id) }

  return (
    <div className="mng">
      <div className="mng-head">
        <h1>Effects <a className="mng-link" href="/terrain">Terrain →</a></h1>
        <p>The special effects our games use, each playing on a loop. Pick one; drag to look around.</p>
      </div>
      <div className="mng-body">
        <aside className="mng-side">
          <div className="mng-list">
            <div className="mng-group">
              {[...EFFECTS].sort((a, b) => a.name.localeCompare(b.name)).map((e) => (
                <button key={e.id} className={'mng-pick' + (e.id === effect.id ? ' on' : '')} onClick={() => pick(e)}>
                  <span>{e.name}{e.review && <em className="mng-flag">Review</em>}</span>
                  {e.usedIn && <small>{e.usedIn}</small>}
                  <ReviewNote review={e.review} />
                </button>
              ))}
            </div>
          </div>
          <ArtFeedback item={effect.id} name={effect.name} artRef={() => artRef(effect)} />
        </aside>
        <section className="mng-stage">
          {/* the name line sits above the view, the review note in the side list (owner rule: nothing over the view) */}
          <div className="mng-title" data-testid="mng-title" title={reviewTip(effect.review, 'Review: ')}>
            {effect.review && <em className="mng-flag mng-flag-first">Review</em>}<ApproveButton page="effects" item={effect.id} flagged={!!effect.review?.length} /><b>{effect.name}</b> · <span>{effect.blurb}</span>
          </div>
          <div className="mng-view" ref={host}>
            {loading && <div className="mng-loading">{loading}</div>}
            <div className="mng-hint">drag to orbit · scroll to zoom</div>
          </div>
        </section>
      </div>
    </div>
  )
}
