# Space stations game (DRAFT, no name yet)

Status: **design Q&A open, nothing planned or built.** Started 2026-12-25. Owner input comes first: every rule marked
*Proposal* is a suggestion until the owner answers the matching open question. No building before the Q&A is done.

## Owner's brief (verbatim, 2026-12-25)

> "there is another game i used to play called silent death. it was a space ship game where you had to capture space
> stations and upgrade ships."

> "this was an online game in the late 90s"

Then a trailer for it, and "Yes, design it" to: a Nexin game inspired by it.

## The inspiration: Silent Death Online (Mythic Entertainment, 1999-2000)

Seen in the owner's trailer (six stills, no sound):
- Top-down arcade dogfights between several named players; ring-shaped trails, big explosions, a hex-grid minimap in
  the corner, kill messages along the top.
- Fighting around a large station (sphere with docking arms), captioned "multiple mission objectives".
- A "Ship Info" screen, captioned "ship upgrades": tabs for hulls, engines, weapons, bots and shields, priced in
  credits. The ship shown has one hull, engine, repair bot and shield slot, and four weapon slots.

Reported by a fan wiki and game databases (thin, not checked further): credits for destroying players, spent on
weapons or a better ship; four factions; a mode where teams defend construction bots while building three stations.

**Not confirmed:** that stations could be captured. The owner remembers it; the sources only mention building them.
The owner's memory decides what we make.

**Originality:** our own name, ships, stations, maps, art, sounds and UI. The mechanics are inspiration only; "Silent
Death" is marked as Mythic's trademark in the trailer, so it never appears in the game or its listing.

## Why it isn't Skimmer Skirmish

Skimmer Skirmish is already a top-down space ship team game, so this one must play differently:

| | Skimmer Skirmish | This game |
|---|---|---|
| Goal | carry flags, hold switches | take and hold stations |
| Ship | everyone has the same kit, no shop | you build your ship from parts |
| Money | none | credits, earned all match |
| Space | walled arenas | open space, stations are the landmarks |
| Skill | dodging and bank shots | what to buy, where to fight, dodging |

Test for every new rule: if it would fit Skimmer just as well, it probably isn't what makes this game worth making.

## The loop (*Proposal*)

1. Launch from a station your team holds.
2. Fight for the next station; earn credits for hits, kills, captures and defending.
3. Dock at a friendly station: repair, and spend credits on parts.
4. Go back out in a visibly stronger ship. Losing stations means fewer places to launch, repair and refit.

## Open questions (fixed list of 10, asked in order, shown as "n/10")

The list does not grow; follow-ups get a default written here (marked *default*) unless they block the build.

1. **Stations:** how is one taken, and what does holding it give you?
   *Proposal:* shoot its shield down, then stay close until it flips. It gives a launch point, repairs, refits and a
   steady credit bonus for the whole team.
2. **Winning and match length:** *Proposal:* 5 stations in a match of about 12 minutes; hold all 5 to win at once,
   otherwise the team that held the most station time wins.
3. **Flight:** drift with momentum, or stop when you let go (as in Skimmer)?
   *Proposal:* light drift, so engine upgrades can be felt.
4. **Upgrades:** start fresh each match, or keep your ship between matches?
   *Proposal:* fresh each match, so a new player and a regular start even.
5. **Credits and dying:** *Proposal:* everybody earns a steady base income plus bonuses. Dying costs time, never parts
   or credits, so a losing team can always keep building.
6. **Ship building:** *Proposal:* 3 hulls (light, medium, heavy) that differ in speed, toughness and weapon slots, plus
   engine, shield and repair bot slots.
7. **Weapons:** *Proposal:* 5 to start, each with a job: pulse laser, spread cannon, homing missile, heavy torpedo
   (best against stations), mines.
8. **Players:** *Proposal:* 2 teams, up to 6 a side, bots in any seat.
9. **Look:** *Proposal:* realistic 3D ships and stations seen from above, in the family of Skimmer's space art, with
   bought parts visible on the ship.
10. **Name.**

## Owner answers

(none yet)

## House rules that already apply

- The shop is a popover, opened when docked; the action bar only holds things you use.
- No messages or indicators over the play view; the view fills the screen; the HUD never resizes.
- WASD is movement only. The camera keeps your ship centred.
- Income is never cut to fix balance. Upgrades must feel big.
- Out of sight, a station shows as you last saw it. Bots know only what a player in their seat would.
- Small map: never a long flight with nothing to do.
- Tuning by formula, not simulation. Finished CC0 art and real recorded sounds from the first playable.
