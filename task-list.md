# Open requests

Last updated 2026-12-08. Everything else you've asked for is done and deployed (last deploy `67111263a973`).

## In progress, waiting on your decision

1. **Castle Squabble buildings.** They're sharper now (512 px, no black faces, stone bases), but they don't form one matching style. You said "every tower here is bad". Pick a direction:
   - (a) Swap the two main castles to the realistic Fortress you approved, and keep sourcing a matching set for the other buildings.
   - (b) Go back to one consistent stylized kit for everything, castles included.
   - (c) Point me at a pack or a look you like.
   - Also still unreviewed on Stronghold: the wall tower and the mage tower.

FEEDBACK:
- the new towers have transparency issues. im not sure that i would hate the buildings if the middles of these outlines wasn't a different color from the grass and it just makes them look like stickers. the intentional stencil is also bad. but i mean there is like a filling in some of these that doesn't look good. the art director agent needs to recognize this. there is also a colored dot on buildings. never asked for that. take it off.  i can't tell if i wil like the buildings after these changes. you shouldn't be modifying the buildings to make it obvious who owns it unless you are using a shader to change the pigment slightly.
the main castle is still better than the fortress. id rather you make stuff in the castle style than the fortress style

2. **Ice golem and a real vampire (Menagerie).** Both are downloaded, but neither uses Mixamo's skeleton and each has only one animation. May I run Mixamo's auto-rigger, which uploads the models to your Mixamo account?
ANSWER:
yes you may use the rigger. you may not ever import managerie creatures that are missing an animation for: movement, attack, being hit, or dying. those are all hard requirements.

## Questions waiting on you

3. **Deploy plan.** Three open questions in the deploy-plan doc: https://claude.ai/artifact/DJrg4XX35o4RqVoszASwME

Answer:
Option A is the clear winner here. if people are playing the games forever, then that's the dream. and that should not block deploys

4. **`~/repos/data`.** Delete it, or move it into torrent-cleaner?
Answer: I misunderstood. Ignore this

## Ready for your review (no action needed from me unless you have feedback)

5. **New Menagerie creatures:**
   - **Wendigo.**
      I like it!
   - **Frost giant:** the ice-blue tint is subtle.
      I like it. lets give it more of a blue-ish white tone though. not a lot, just a slight adjustment
   - **Fae sorceress:** she hovers with a horizontal "Flying" clip and has no wings yet.
      i never asked for a flying human. that makes no sense. fae is supposed to be closer to a wendigo than a sorceress. these are forest creatures in tune with nature. you made superman. you misunderstood the ask

## Game design questions (asked 2026-12-04; you asked me to hold them)

6. **Bounty Hunters:** is first to 15 the right match length, or should it be shorter?
ANWER: this is fine for now
7. **Chonk Sticks:** should hooks bounce off rocks too, or only off the top and bottom walls?
ANSWER: hooks should bounce when they hit walls. they should hit a person as they are moving *out* and ignore people as they are going *in*
8. **Castle Squabble:** should each player get their own build area instead of a shared one?
ANSWER: shared build area
9. **Bling My Grunt:** should players control grunts directly, beyond the rally point?
ANSWER: grunts should be mostly autonomous. they should have an "aggro radius" in which they will attack, but otherwise they should follow the same rules as player controlled units in maze: shift click will queue actions, click without click clears the queue
10. **Ice Shenanigans:** add a time-attack leaderboard per level?
ANSWER: no
11. **Polar Pickup:** should rescuing every penguin be required to clear a level, or stay a bonus?
ANSWER: there is no penguin. im not sure where you got the penguin thing from. maybe the original had like a small penguin quest. its not a main feature and you shouldnt use it. the main difference between polar pickup and ice shenanigs is that polar pickup is about half land-based mazing and ice shenanigans is almost entirely ice with a few breaks. 

## Housekeeping

12. **Docker disk.** The Docker VM disk filled up once and blocked the tests. Clearing the build cache fixed it, but a broader cleanup of old images and volumes was blocked by the permission check. It may fill up again. Run `docker system prune` yourself if it does.
Answer: done



Game design notes:
All games:
- There should be a consistent HUD across all of the games. This is where the details about selected unit(s) will go
- There should be a resources indicator at the top of the screen. For now it'll just be coins, but in the future there may be more so leave room to expand
- Shops cannot be scrollable. There can be sub-menus in rare occasions, but in general we should avoid this. The shop should be a popover screen that is activated with a hotkey or interacting with a physical building (depending on the game, you might need to bring your character close to it). The items in the shop should be represented with a sprite, and overing over the item will display a tooltip. Buy with right click
- the S key should clear the command queue and make the selected units stop moving. They will still respond to agro, if they have it
- if the game world is larger than 1 screen, then I should be able to choose my camera mode (follow or manual). the maze can be difficult with cameras moving and changing your intended click location

Chonk wars:
- there should be a shop in the vertical center of the left side of the map. the player will need to be very close to interact. The first items you can buy will upgrade your character. There will be 20 levels of each. You buy them with gold at a flat rate (level 20 costs the same as level 2). The upgrades are: faster hook, bigger hook hitbox, faster run speed, more health, more damage, more armor

Castle Squabble
- The map should be about 4 times as big, so that the screen can only really show 1 castle or the middle of the map (no castles) at all. you should be surprised when enemies show up at your castle when you arent paying attention. 
- The bricks are far too large compared to the buildings. 4 bricks is like as big as a tower. scale these way down, and make them grey instead of brown. all of the buildings are brown

Shroom world:
- the circle showing the hit box for the archers looks terrible. it feels like a debug feature. In general, the ground should look like it's been hit before. if its by an archer, there might be a few arrows and some holes in the ground. If it's a grenade then it should look blown up. make it fit the art style
- Maps should be linear and checkpoints should be a point towards progressing towards the end. they shouldn't be a platform you go to if you want, they are like the checkpoint on a racing game - it goes all the way across the road