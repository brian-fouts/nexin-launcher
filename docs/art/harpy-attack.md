# Harpy attack ("Talon rake"): diagnosis and fix spec

Art-director, mode=diagnose, 2026-12-11, from `scripts/art-motion.py` recordings of the current code (after a668e29),
side + game camera, 15 fps. Owner confirmed the earlier whole-Harpy diagnosis ("that sounds about right") and asked for
everything wrong with the attack and the wanted fix. Status: **approved by the owner 2026-12-11 ("lets try it"), building on the current model**.

Owner rule added the same day: wings never stop while airborne (docs/art/README.md). This spec therefore also
covers the **fly and hover clips**: both must get a continuous visible wingbeat (today they are a frozen glide), and
the attack's recovery phase-matches that beat.

Target: Castle Squabble Harpy hits **air only**, reach 30, attack every 1.2 s, height 76, hovers at 80: the target is a
flier at her own height in front of her.

## What a668e29 fixed

- Snap upright at the end: fixed (3-frame ease back into the hover).
- No strike: not fixed.

## What's wrong now (worst first)

1. Legs hang plumb under her (t=0.07-0.40), then swing backward (0.53-0.60): away from a target in front; reads as landing.
2. No strike: frozen pose t=0.13-0.40, no acceleration, no contact frame.
3. Snaps into the attack: f000->f001 pitch ~25 deg and legs ~90 deg in one frame.
4. "Beak strike" is a chin-to-chest bow, head never moves forward; the model has no beak.
5. Wings dead through the whole clip (breaks README: attack keeps the hover's wingbeat).
6. Invisible from the game camera: silhouette changes < ~10%.
7. Tail flops straight down with the legs (no tail bones).
8. Timing: action all in 0-0.6 s, then 0.9 s of hover; clip 1.53 s vs the 1.2 s attack cycle.

## Fix spec (one 1.2 s cycle)

| Phase | Time | Wings | Body | Legs / talons | Head |
|---|---|---|---|---|---|
| Wind-up | 0.00-0.30 | rise to top of upstroke (shoulders +45-50 deg) | pitch 15 deg nose-up, back ~8 units | pulled up and forward under chest, knees high, talons open | back, chin up, eyes on target |
| Strike | 0.30-0.45 | hard downstroke (+50 to ~-40 deg in 0.15 s) | pitch to 10-15 deg nose-down, surge forward ~20 units | whip forward, slightly down, full reach, **talons ahead of the head** | lunge forward and up (head-butt, not a bow) |
| Contact | 0.45-0.55 | — | slight recoil back | full reach 1-2 frames, toes curl closed | — |
| Rake + recovery | 0.55-1.20 | back into the hover beat, phase-matched | eases back to start and hover pitch | drag down and back through the target ~60 deg, tuck to hover by 0.90 | — |

Damage tick at ~0.45 s. At 1.20 the pose equals the starting hover frame. Talons travel >= 30 units forward and show
past the head/crest outline at contact; wingspan changes >= 30% between up- and downstroke.

## Done means (checked on an art-motion.py recording)

1. Side view: no frame-to-frame jump > ~15 deg in any joint or body pitch, first and last frames included.
2. Side ~0.25 s: wings up, legs drawn up and forward, body nose-up (wind-up reads).
3. Side ~0.45 s: talons are the frontmost point, ahead of the head, at her height or slightly lower; never plumb down.
4. Wings visibly beat in every phase; at least one full down+up stroke inside the attack.
5. Body pitch within 20 deg of the hover's every frame; root never below hover height.
6. Head moves forward at the strike; face visible from the side; no chin-to-chest bow.
7. Legs rake backward only after contact (> ~0.5 s).
8. Game view: talons show in front of the head outline at contact; surge and wingspan change visible.
9. Last frame = first hover frame; clip length = 1.2 s attack cycle; contact frame = damage tick.
10. Tail trails behind or curls up, never hangs straight down.

## Feasible on this rig?

Mostly yes. The cape follows the arm bones, so a +-45 deg shoulder flap should work (check armpit and feather-card
gaps at the top of the upstroke; +-25-30 deg is the safe fallback). Everything except talon curl and tail uses bones
the 25-bone Mixamo rig has; it must be hand-keyed or a procedural layer over the hover (no Mixamo clip does this).
Talon curl = foot/toe-base flex only; tail = reweight only; no beak or jaw, so the head part is a lunge/head-butt.
A new model is needed only for true arm-wings, a beak or grasping talons.

## Build (artist, 2026-12-11)

Built in `airborne.ts` (both copies): fly, hover (idle, 24 deg more upright), attack and hit are rebuilt from the Mixamo
glide once at load, hand-keyed (monotone cubic keys, 30 fps). Wings flap +-45 deg from shoulder (30%) and upper arm (70%)
about the axis across the arm and the back's normal, spread 25 deg on the downstroke, forearm trailing 0.06 s; 6 beats per
2.63 s loop (~2.3 Hz). Attack = the table above; contact 0.45 s; its last downstroke and the hit (one beat) are the hover's own
beat, so both seams match the hover's first frame. The tail is reweighted toward the hips in code (`pinTail`, smooth blend
from the rump) so it no longer swings with the legs. Castle Squabble: attack clip at its own pace (1.2 s = cd), started
0.3 s in so contact lands as the 0.15 s fade-in ends (castle.py hits as a fight starts, then every cd). The Menagerie plays
the hover on Stand still. Exceeding 15 deg per 1/15 s frame by design: wings (the beat, 32-39 deg), knee in the strike
(72 deg at 0.40), hip in the recovery (38 deg), toe curl (23 deg); body, neck and head stay under 15.
Recording: `~/nexin-art-work/harpy-attack/build-2026-12-11` (art-motion.py, side + game). `art-motion.py` now pauses the page
clock: before, real time leaked in and clips ran ~3x fast in recordings.

## Build 2 (artist, 2026-12-11, after the art-director's FAIL of the Talon rake)
Fly, hover and hit unchanged except the tail pin below. Recording: ~/nexin-art-work/harpy-attack/build2-2026-12-11.
- Strike path: knees forward and up first (0.33, talons ahead at chest height), shins whip out at 0.37, talons at the
  head's height by 0.40. On the real model no foot goes more than 0.32 m below the hips in any frame (the hover's own
  feet: 0.29; half a body ~0.4); the old 0.33 s stomp is gone.
- Contact 0.40-0.53: toes 0.05-0.10 m under the head bone, spread 0.56 m (shoulders 0.32 m) via a per-side thigh spread
  about z; head keys tip it back, body pitch at the strike cut from +10 to +4 deg, so the face stays visible side-on.
- Surge: forward 0.21 m plus a new lift curve, +0.08 m (~7.5 game units) over 0.30-0.45.
- Tail: pinTail now pins the whole strand to the hips (blend +0.03 to -0.03 m at the rump, where it is already ~85% hips),
  so it keeps its hover curl through the rake: no kink, no drop. It now tilts only with the body (the wind-up's 12 deg rear).
- Still open: in the wind-up (0.13-0.27) and the rake-back (0.60-0.73) the tucked feet hang about as low as the hover's.

## Round 3: natural movement (owner 2026-12-11)

Owner after build 2: "the whole harpy body seems un-naturally still when the wings flap. the attack animation doesn't
seem bad, but i feel like we are missing the mark on natural movement". Applies to fly, hover, hit and the attack.

Done means (on an art-motion.py recording, side + game, plus a front view for the roll):
1. Root bob locked to the beat: rises through each downstroke, sinks through the upstroke, peak-to-peak 4-8% of body
   height in the hover (visible in the side strip against the horizon).
2. Torso pitch oscillates with the stroke (+-4-8 deg); chest/spine flex shows the wings pulling the body.
3. Head steadier than the body: neck counter-rotates so the head moves less than half the root bob.
4. Legs and feet swing with a lag of ~1/4 beat (follow-through), not rigid; tail follows the hips with a lag.
5. Non-repeating feel: slow side drift and roll (+-2-4 deg) over a longer period than the beat, so the hover isn't
   machine-perfect; loop seam still clean.
6. Attack keeps its round-2 path and timing; the body reactions ride on top (the strike downstroke gives a visible lift).
7. Nothing else from rounds 1-2 regresses (wings always beat, no snaps, talons ahead of the head at contact).

## Build 3 (artist, 2026-12-11): the wings move the whole body
Recording: ~/nexin-art-work/harpy-attack/build3-2026-12-11 (side, game, front; 30 fps). airborne.ts `BODY`, one layer
in `build` for fly, hover, attack and hit, driven by each clip's own wing angle (so the strike's downstroke lifts too).
Measured on the real GLB (fk): hover root bob 0.063 m peak to peak (7.8% of 0.81 m), fly 0.053 m; the root sways
fore-aft (0.08 m hover) under a steady head: head moves 0.015 m up/down and 0.019 m fore-aft in the hover
(about 0.4 of the bob). Torso pitches nose-down as it rises (~8-9 deg chest p-p, 35% of it as spine flex), the neck counters.
Legs keep the hips' pitch from 1/4 beat ago and trail the bob (droop); off during the strike/rake (0.1-0.85 s) so the
round-2 path is unchanged. Tail: on a new bone under the hips (`mixamorigTail`, added by pinTail) keyed to 60% of the
hips' turn from 1/4 beat ago plus a droop of up to 0.15 rad as the body rises. Roll about +-3 deg (fly +-2.4) and a 2 cm side
drift over the 2.63 s loop, two staggered waves; one-shots get their own, zero at both ends.

## Build 4 (artist, 2026-12-11, after the round 3 FAIL)
Why round 3's head stayed pinned: by design, not a binding bug. The layer pitched the body nose-down by 1.3x the bob over
the head's reach and swayed the root back under the head, so the head bone's world position was cancelled (a body hung
from its head). The bob was a real Hips-bone translation (clip track), not on the object; the ?review camera locks to the
object and only follows hips drift past a 0.3 m dead zone, so it neither cancels nor hides the lift.
Build 4: gain 0.85 (the head keeps ~0.5 of the lift, level via neck/head counter-turn), no counter-sway; slow fore-aft
sway 3 cm and side drift 3.5 cm amplitude, roll 3.2 deg (fly 2.6) over the loop; fly pushes 3 cm forward per downstroke.
Attack: lift 0.12 m + the bob through the 0.30-0.45 downstroke, rear cut to -8 deg and strike pitch to 0 so the head
rises through the strike; knees fold before the thighs swing (no hang under the crossfade), knees high and forward with
toes up at 0.13-0.33 and 0.60-0.80. Recording: ~/nexin-art-work/harpy-attack/build4-2026-12-11 (side, game, front, 30 fps).
Page pixels (bones projected through the page camera, 1-3 s after the click): hover side head y 7.9 px vs hips 16.1 px,
fly 8.5 vs 13.9; front hover head x 34.7 vs hips 19.3. World (fk): hover hips y 0.063 m, head 0.031 m; fly 0.053 / 0.031.
Still weak: in the wind-up the shins hang below the raised knees (feet ~0.3 m under the hips, ahead of them).
