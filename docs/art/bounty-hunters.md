# Art brief: Bounty Hunters stab reach mark

> Plan: [docs/arcade/bounty-hunters.md](../arcade/bounty-hunters.md), feedback f4e2a806, step 1 (game-dev draws it in code; no
> assets). Written 2026-12-28 (art-director, mode=brief). Owner: "make a better indicator. its unclear how directly i need to
> face someone to hit them".

**Goal.** Without reading anything, you see how far your dagger reaches, how wide it swings, and whether a click would hit now.

## Scale
The whole arena is on screen, so things are small: at a 1280 x 486 play view a unit is 0.49 px, the 64 u wedge is **31 px** and your
hunter about 30 px tall; at 1920 x 846 it is 54 px. Judge every choice at 1280. Decided size: 64 u, 60 degrees each side, and a stab hits when a body (16 u) touches the drawn wedge. Tested with the real Ninja model
and floor: a 72 u, 70 degree wedge reads clearly there. A 56 u, 55 degree one (27 px) mostly hides behind the hunter.

## Look
- **Shape:** a flat pie wedge on the flagstones from the hunter's feet, exactly the shared wedge (64 u, 60 degrees each side), turned to where you aim.
  It fades out towards the feet and is strongest in the outer third, so the far edge shows the reach and the two straight sides show the angle.
  The edge ends within about 2 px. No stroke, outline, dashes, ticks, arrow or text.
- **Colour:** bone `rgb(228,218,196)`, like the HUD text. Never red, never a hunter's colour, never neon.

| State | Opacity at the feet -> outer edge | Colour |
|---|---|---|
| Ready, nobody in reach | 0.05 -> 0.24 | bone |
| **Ready, a click would hit** | 0.10 -> 0.46 | warm bone `rgb(255,226,160)` |
| Stab recharging, or rooted in a stab | 0.03 -> 0.10 | bone |

- States blend over 80 ms. No pulse, spin, sweep, growth, particles or sound.
- **Under everything:** drawn right after the floor and before walls, potions, fog, rings, hunters and names. A wall hides it.
- **Yours only.** Nothing for bots, other players, decoys, spectators, or you while dead. Your cloak does not change it.

## When it brightens
- Same test as the server's stab, including the rule that someone standing on top of you is hit from any angle, and no
  hit through a wall. Test the positions **as drawn on screen**: that is what lag compensation makes true.
- A cloaked hunter never brightens it, also when faintly drawn near you: the stab passes through them.
- **An enemy's decoy brightens it exactly like a real hunter.** Otherwise the wedge tells you which one is fake. Your own decoy does not.
- A shielded hunter does brighten it (the stab lands and is blocked, and the message line says so).

## What else changes
- The existing slash streak of a stab uses the same reach and arc from the shared rules, so it ends on the wedge's edge.
- The coloured ring at each hunter's feet stays as it is. No other ring, circle, cone, highlight on the target or cursor change.

## Review images (local, then live)
1. 1280 x 720: ready facing right, up, down and left; bright with an enemy inside; recharging.
2. 1920 x 1080: ready and bright. 2x crops of all three states.
3. Next to a wall with an enemy behind it (not bright); a cloaked enemy close by (not bright); an enemy decoy inside (bright).
4. A short clip at 1280: turn a full circle, walk up to a bot, stab when it brightens, recharge.

## Done means
1. At 1280 x 720 the wedge is visible on both light and dark flagstones in all four directions, including behind your hunter.
2. Its far edge and sides match the shared wedge numbers within 2 px, and any body touching it is hit.
3. The three states are told apart at a glance; bright is obvious without looking for it.
4. It stays quiet: hunters, rings, names and potions still stand out more than the ready wedge.
5. Bright means a click hits, in every case listed above; decoys give nothing away.
6. Only your own hunter has one; none when dead or watching.
7. No stroke, pulse, particles, extra ring or text; it follows the aim with no lag or jitter.
