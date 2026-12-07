// Owner: "when i tab away and then look at tower defense, it has a million explosions at once". A hidden tab doesn't
// draw (the browser pauses animation frames) but snapshots keep coming: their effects must not pile up meanwhile.

/** The effect events to play for a snapshot: none while the page is hidden (the game state still updates). */
export function eventsToPlay<E>(events: E[], hidden: boolean): E[] {
  return hidden ? [] : events;
}

/** Is the page hidden right now (false outside a browser)? */
export const pageHidden = () => typeof document !== "undefined" && document.hidden;
