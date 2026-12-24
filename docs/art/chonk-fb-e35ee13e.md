# Art brief: Chonk Sticks, feedback e35ee13e (mutual pair, Bloodletter drain, smoother chains)

> Plan: [docs/arcade/chonk-sticks.md](../arcade/chonk-sticks.md#feedback-e35ee13e-every-hit-hooks-you-mutual-hooks-meet-planned-2026-12-20),
> step 0. Written 2026-12-20 (art-director, mode=brief). Builder: game-dev (steps 1, 5, 8). Review: art-director,
> step 9, in motion. Earlier Chonk art: [chonk-sticks.md](chonk-sticks.md) (hook, chain, HP bar, fog), ground rules
> [README.md](README.md).

Nothing new is drawn. No new asset, colour, particle, ring, number or text: the existing hook (`drawMeatHook`),
chain (`drawChain`), orc and 40 x 5 HP bar carry all three changes (owner: no unrequested indicators; play area stays
clear). Palette, materials and light are unchanged: dark worn iron hook, matte, blood only near the point; chain
links the same iron one step lighter so they read over the river; daylight, map fitted whole (chonkFit).

## 1. Mutual pair (step 1)

A hooks B, B hooks A back; both are pulled along one shared path P until they touch.

- **One chain on screen.** Both hooks' chains lie on P. They must read as **one clean chain**, never two chains with
  links out of step (a doubled, crossed or flickering lattice). Either draw P's chain once, or draw both with the
  link phase anchored at the same world point. Anchor: the meet point s* (fixed at the catch from the two drag
  speeds). Links stay still in the world while each orc slides toward s* and swallows them; nothing crawls back and
  forth.
- **Both hook heads visible.** A's hook head sits in B's body edge and B's in A's. Each points along the chain away
  from its thrower, as for any drag. Neither head is hidden under the other or the bar.
- **Shortening.** The chain shortens from both ends, evenly when the two hooks are equal; when one hook is
  faster, the chonk it pulls travels further. The orcs ride the chain: no sideways jitter, no tip that leaves the chain.
- **The meet.** When the circles touch, both are put down where they are drawn and both chains vanish in the same
  frame, like a normal landing. No jump of either orc and no chain left for a frame. No flash, spark or "CLINK".
- **Exits.** When one half ends early (death, save, Wall cut), the survivor's chain re-lays from P without a visible
  swing or pop (the same reshape ease as a cut today).
- **Scale.** Smallest pair: two touching orcs and almost no chain. It must still read from the fitted camera as two
  orcs hooked into each other (two heads visible), not as one blob.

## 2. Bloodletter drain (step 5)

- **The bar is the indicator.** The victim's existing 40 x 5 HP bar shrinks steadily all the drag long. No damage
  number, blood spray, red tint, pulse or ring is added (`chomp.n` excludes the bleed, so no number appears).
- **Rate.** The step 2 brief picks the rate, at least 10 HP/s on 100 max HP. That is at least 4 px/s on the 40 px
  bar, so it visibly moves within about 1 s.
- **No steps (client requirement).** The server sends a view at 15 Hz (`SEND_EVERY` 2 at 30 ticks). Today the client
  blends only x/y (`blendById`), so `hp` jumps once per message. **Step 5 must interpolate `hp` between the two
  snapshots with the same blend factor as x/y** (one number in the existing blend, no new allocation or DOM). It
  goes in the same pass as `blendById`, or as an hp setter like its angle hook. A heal or a hit is blended the
  same way: 67 ms is too short to see, so no special case. The bar's colour switch (green > 40, red below) stays and
  follows the blended `hp`.
- **Ends.** The tick after the drag ends (drop, save, Wall cut, headshot, meet), the bar stops. No drift or overshoot
  past the server's value.

## 3. Smoother chains (step 8)

- The notch is confirmed: `SMOOTH_R` 120 to **180**, `SMOOTH_GAP` 60 to **90**, the same on server and client.
  Owner: gradual. This is one notch; the next notch is a later step if he asks.
- Bends round visibly wider than today. No kinks, no flat segments between arcs, no arc through a Wall or the
  fountain. The tip stays on the chain. A bend that re-forms (walk, cut) eases and does not snap. The outgoing tip
  still flies straight into what it bounces off, and the curl rounds only behind it.

## Recording (step 9 review material)

`arcade-frontend/scripts/chonk-chain-review` (`record.py` + `run.sh`). Six scenarios, each with two views: the
fitted game camera at 1280 x 720, devicePixelRatio 2, and the 4x close-up around the hook head(s). Every frame
goes out, plus a strip and a GIF per scenario.

| Scenario | Shows |
|---|---|
| wall | bounce off a Wall face, thrower walks off the throw line |
| cut | enemy Wall dropped across a drag |
| down | throw off the bottom edge |
| left | right-bank thrower round a Wall's side |
| pair (step 1) | A hooks B, B hooks A back across the river, to the meet; one run with equal hooks, one with A at 2x drag speed |
| bleed (step 5) | a Bloodletter drag of an enemy at 100 HP, the full drag; the close-up shows the bar |

## Done means (checked on the step 9 recordings, in motion)

1. Pair: one clean chain on P, links in step, no doubled, crossed or flickering links, in every frame from the catch
   to the meet.
2. Pair: both hook heads are visible in the far orc from the game camera; the chain shortens from both ends (equal
   hooks: the meet is mid-river; A's hook 2x: B travels two thirds, so the meet is a third of the way from A).
3. Pair: at the meet both orcs are put down with no jump and both chains vanish in the same frame; no flash or text.
4. Bleed: the HP bar shrinks steadily frame by frame (no 15 Hz stepping on the frame-by-frame close-up), at least
   4 px/s, and stops the tick the drag ends.
5. Bleed: nothing else is added: no number, particle, tint, ring or text over the play view.
6. Chains: every bend in wall, cut, down and left rounds visibly wider than the previous recordings. No kink, no arc
   through a Wall or the fountain, and no snap when a bend re-forms.
7. Hook and chain keep today's look (worn iron, matte, chain one step lighter) at both views; nothing cartoony.
