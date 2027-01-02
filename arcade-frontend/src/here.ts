/** Servers stop when nobody plays (docs/game-servers.md): a click or key anywhere on the page says that somebody is
 *  there, at most once a minute, or at once while the warning shows. Never plays anything. */
export function watchHere(send: () => void, warned: () => boolean, target: EventTarget = window, now: () => number = Date.now): () => void {
  let last = -Infinity;
  const here = () => {
    if (!warned() && now() - last < 60_000) return;
    last = now();
    send();
  };
  target.addEventListener("pointerdown", here, { capture: true });
  target.addEventListener("keydown", here, { capture: true });
  return () => {
    target.removeEventListener("pointerdown", here, { capture: true });
    target.removeEventListener("keydown", here, { capture: true });
  };
}

/** The warning line, `minutes` before an idle game ends; null while people play. */
export function idleText(minutes: number | null | undefined, player: boolean): string | null {
  if (minutes == null) return null;
  return `Nobody is playing: this game ends in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.${player ? " Click to keep it going." : ""}`;
}
