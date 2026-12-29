# Browser gestures in a match (feedback ec8f6c14)

Owner: "you need to disable browser gestures. people that use opera keep getting kicked from the game"; "you need to
disable gestures on opera. this is non negotiable" (2026-12-28).

**A page can't switch Opera's gestures off.** Only the player can: Settings > Features > Shortcuts > Enable mouse
gestures, and Settings > Advanced > Browser > Shortcuts > Enable rocker gestures (help.opera.com/en/latest/shortcuts).
Never write in the UI, What's new or docs that we do. What we do is make them cost as little as a page can.

| Opera gesture | What it does | In a match |
|---|---|---|
| right button held, drag left; or right + left click | Back | swallowed, every time; the HUD's message line says how to leave |
| right button held, drag right; or left + right click | Forward | nothing lies Forward of a match |
| drag up then down | reload | the browser asks first (`beforeunload`) |
| drag down then right | close tab | the browser asks first |
| drag down | new tab | not ours to stop; the match stays open in its tab |

## Measured in a real Opera (142, macOS, both gesture settings on, 2026-12-29)

- **Nothing a page does stops a gesture.** Right-button drags to the left over one div, 2 per run: every one went Back with
  nothing blocked; all pointer and mouse events cancelled; the pointer locked (before the drag or on the press);
  fullscreen; fullscreen and locked; an editable div; a draggable div; a window of its own (`window.open`). A captured pointer
  and a sandboxed frame failed too. The page sees the moves, but Opera keeps the button's release.
- **A match survives them** (Bounty Hunters, local build of this code): 4 Backs, Forward and a rocker Back changed
  nothing; reload and close tab were asked about first, and the match stayed. New tab (drag down) opens in front of the game,
  which keeps running behind it.
- A fresh Opera has both settings off, so only players who turned them on are affected. Test with them on:
  `mouse_gestures.enabled` and `rocker_gestures.enabled`; with them off every way of blocking looks as if it works.

## The code

- `src/gestures.ts` (one file, copied into all five frontends; `scripts/tests/test_shared_art.sh` diffs them):
  `isOpera` (the "Opera" brand or `OPR/`; Opera GX too) and `guardRightButton`: on `window`, capture phase, the right
  button's `mousedown`, `pointerup`, `mouseup`, `auxclick` and `contextmenu` are default-prevented, and any button's
  while the right one is held. Text fields keep their menu. Nothing is stopped: the games still get every event.
  - **`pointerdown` is left out.** Preventing it stops every `mousedown` and `mouseup` until all buttons are up (checked
    in Chrome: right held + left click gives no `mousedown` at all). Checkers and Tower Defense play by those, and the
    launcher's menus close by them.
- `src/navGuard.ts` (four game frontends): on while you play or watch. Outside Opera the first Back in a match is
  swallowed and the second leaves, as before. **In Opera every Back is swallowed**: after each one the entry is pushed
  again, which replaces "never a loop of re-pushes" (CTO L2) for Opera only. The history never grows by more than that
  one entry. Leave, a server redirect and game over leave in one step without a question.
- Launcher: the lobby page has `guardRightButton` too, and `v2/OperaNotice.tsx` tells players in desktop Opera about the two
  settings on every page a game is started or joined from, until "Got it" (remembered; with storage blocked, until reload).

## Limits

- Several Backs within the same instant (faster than the page hears of the first) get the browser's "Leave site?" question
  instead. The same goes for a browser that skips history entries added without a click or key in between.
- The browser only asks "Leave site?" after a click or key on the page.

## No action needs the right button

| Game | Right button | Without it |
|---|---|---|
| Bounty Hunters, Chonk Sticks, Capture the Flag | walk there (shift queues) | WASD |
| Skimmer Skirmish | fire the special | E |
| Castle Squabble | drop the pick, close the popover | Esc |
| Bling My Grunt | send the selected grunts (shift queues); drop a placement | **M or the Move tile, then click** (new); Esc |
| Of Fire and Fang | take back an unbuilt site; drop the pick or the waiting command | **Delete or Backspace over the site** (new); Esc |
| Tower Defense | open the build menu | **B, at the pointer** (new) |
| every shop | buy | left click |
| Ice Shenanigans, Polar Pickup, Shroom World | steer, as any button | left click, WASD |
| Een, Nexin Nebula, Checkers, Hold'em | nothing | |

A new game or action keeps to this: never the right button alone.
