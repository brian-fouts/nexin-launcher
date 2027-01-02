/**
 * "What's next" and "What's new" for every game and for the launcher itself (owner 2026-12-12).
 *
 * For humans, read casually. Rules (Updates.test.tsx enforces the countable ones):
 * - A bullet is a few words (max 7), the gist only. No paragraphs, no tech talk, no "moved pixels around".
 * - Only changes a player would notice. Skip small fixes, refactors and art tweaks nobody would spot.
 * - When the owner asks for a change, add it to `next` right away. When it ships, move it to `new`
 *   under the deploy date (newest entry first, one entry per date).
 *
 * Keys are game names exactly as the launcher shows them (stable; game ids change between registrations).
 */
export type Entry = { date: string; items: string[] }
export type Updates = { next: string[]; new: Entry[] }

export const LAUNCHER = 'Nexin'

export const UPDATES: Record<string, Updates> = {
  [LAUNCHER]: {
    next: [
      'Menagerie: vampire, wraith',
      'Terrain: Fang woods, day to night',
    ],
    new: [
      { date: '2027-01-02', items: ['Game servers start only when you play', 'New game: Nexin Siege', 'Menagerie: Nexin Siege soldiers and base'] },
      { date: '2026-12-29', items: ['Opera: accidental Back keeps you playing'] },
      { date: '2026-12-26', items: ['One click back into your game', 'Arcade games start with browser storage blocked', 'Review a forge, titles, anvil sound', 'Review town plan outlines and pictures'] },
      { date: '2026-12-25', items: ['New game: Nexin Nebula', 'Old death sound gone from every game'] },
      { date: '2026-12-20', items: ['See the feedback queue; forms tidied up', 'Games start once everyone has loaded', 'Deeper, fuller sounds; no more start drum', 'Sounds page: review first; Approve button', 'About page: our story, Discord, Facebook'] },
      { date: '2026-12-19', items: ['New game: Een', 'Menu bar, art feedback, Menagerie pause', 'Sounds page to hear and review', 'Sounds page: a menu per game', 'Real sounds; Menagerie archer volley, beasts rest'] },
      { date: '2026-12-17', items: ['New game: Of Fire and Fang', 'Menagerie: vampire feeds, hides bodies, sleeps', 'Effects: vampire sun burn'] },
      {
        date: '2026-12-15',
        items: [
          'Share links to Menagerie, Terrain, Stronghold',
          'Rejoin your game after a disconnect',
          'Reload keeps your seat',
          'Ice Shenanigans picture: cleaner snow, clear shadow',
          'Goblin snowbank Ice Shenanigans picture',
        ],
      },
      { date: '2026-12-14', items: ['Better Ice Shenanigans picture', 'Menagerie crowds of one creature'] },
      {
        date: '2026-12-13',
        items: [
          'Every game: how-to, ping by framerate',
          'Launcher fits phone screens',
          'Lobby: fill your team, invite friends',
          'Game links show names; fun pictures',
          'Send feedback and pitch new games',
        ],
      },
      { date: '2026-12-12', items: ["What's new / what's next pages", 'New game: Skimmer Skirmish', 'Space ships in the Menagerie'] },
      {
        date: '2026-12-11',
        items: ['Updates no longer end running games', 'Host stays host after a rematch', 'New game: Capture the Flag'],
      },
      { date: '2026-12-10', items: ['Rematch works with one human'] },
      { date: '2026-12-09', items: ['Host starts the game from the lobby'] },
      {
        date: '2026-12-07',
        items: ['Games preload for instant start', 'Credits page', 'Stronghold, Terrain and Effects pages'],
      },
      { date: '2026-12-06', items: ['Menagerie of creatures'] },
      { date: '2026-11-28', items: ['New launcher: pick a name, play'] },
    ],
  },
  Een: {
    // Known issues the owner chose to ship with (2026-12-20); move to `new` as "Fixed: ..." when fixed.
    next: [
      'Known issue: played card slides under others',
      'Known issue: phone hint text cut off',
      'Known issue: deal starts face-up on deck',
    ],
    new: [
      { date: '2026-12-26', items: ['Reloading brings you back to your seat', 'Results say once that nobody won'] },
      { date: '2026-12-25', items: ['Een! called out in Dutch', 'Bots never play for you'] },
      { date: '2026-12-20', items: ['Bots play slower, easier to follow', 'Name plates show name and cards'] },
      { date: '2026-12-19', items: ['Colour-matching cards, 2-4 players', 'Stack draw-twos, shout Een!'] },
    ],
  },
  'Nexin Nebula': {
    next: [],
    new: [{ date: '2026-12-29', items: ['Hard bots react at human speed'] },
      { date: '2026-12-26', items: ['Your first key press always counts'] },
      { date: '2026-12-25', items: ['New game! Fight for the space station', 'Bots never fly your ship; matches wait', 'Five ships with own guns; gold upgrades', 'Options: choose how your ship steers', 'Fairer three-team matches; losers earn extra gold'] }],
  },
  'Nexin Siege': {
    next: ['Manned turrets, heavy cannons, hand to hand', 'Frag, smoke, pulse; no eyes behind you', 'Supplies in buildings; bounties for kill streaks', 'Dropship: shop, sell, teleport back up', 'Bigger map; minerals; engineer plans; bug hunt'],
    new: [{ date: '2027-01-02', items: ['Plasma guns with an energy core', 'Ballistic guns need bullets you buy', 'Invisible infiltrators and snipers', 'Slower running; enemies move smoothly', 'Engineers build cars, turrets and barricades'] }],
  },
  'Nexin Tanks': {
    next: ['Engine sounds, and scores that stay'],
    new: [{ date: '2027-01-02', items: ['Smaller, wilder map: no cities alike', 'Factories and items look clearly different', 'Turrets outrange you: peek, shoot, back off', 'Lasers destroy all but terrain and centres', 'Bots orb rivals and keep building'] },
      { date: '2027-01-01', items: ['Space fires your best weapon', 'Two research lines: attack and defence', 'Cities of 11 buildings can be orbed', 'Right-click for a simple build list', 'Build nearly anywhere, even hospitals'] },
      { date: '2026-12-31', items: ['Orbs that blow up a whole city', 'Bot teammates, rivals and mayors', 'Rockets, scores, arrows to rival cities', 'Build cities; be mayor or join one', 'New game! Drive and shoot; first part'] }],
  },
  'Of Fire and Fang': {
    next: ['An easier first match for new players', 'Your hero wears a crimson cloak', 'Dogs that track down missing villagers', 'Trained refugees arrive; can you trust them?'],
    new: [
      { date: '2026-12-29', items: ['Delete takes back an unbuilt site'] },
      { date: '2026-12-28', items: ['Vampire bots come every night', 'Vampire bots no longer starve near home', 'Vampire bots get home before sunrise'] },
      { date: '2026-12-27', items: ['Torch shadows hide, burnt nests expose vampires', 'Unseen deaths stay secret; dawn names shadows', 'Village targets: say how many you want', 'Bots finish walls, even round your buildings', 'Build menu fits phones; crowded villages smoother'] },
      { date: '2026-12-26', items: ['Vote for town plans; next step shown', 'Buildings show damage; villagers repair; walls join', 'Vampires claw buildings (X); hidden kills noticed', 'Villagers gain skills, titles; forge makes weapons', "Your orders beat bots'; phones: buttons, clock"] },
      { date: '2026-12-25', items: ['Soldiers swing battle axes with real weight', 'Cheaper settlers when your village shrinks', 'Vampire bots now raid villages at night', 'Wrecked-looking damaged buildings; new vampire feeding sound', 'Clear warning when the sun is coming'] },
      { date: '2026-12-20', items: ['Vampire goals; feed in shade by day', 'Dusk warning; why you fell; village tips', 'Night losses told; clearer hints, orders confirmed', 'Smooth body drag; walk slides round rocks', 'Loon calls in the woods by day'] },
      { date: '2026-12-19', items: ['Beasts lie flat; battle axes, level pikes', 'Woodcutters swing in; bots stay shaded', 'Vampire drags, kneels to feed; steady rake', 'Soldiers carry chosen weapon; vampire arms relaxed', 'Villager man rebuilt; woman carries loads'] },
      { date: '2026-12-18', items: ['Beast allies, nest raids, smarter bots', 'End-of-match recap; balanced fights', 'Vampires hide kills; workers follow hero', 'Fog: last seen, towers, bells, reports', 'Build: rotate, repeat; walk-in nests'] },
      { date: '2026-12-17', items: ['Shadows and darkness hide vampires', 'Villagers gather and build walls, towers, torches', 'Hunt the deer herds for food', 'Real villagers, soldiers and Build icons', 'New look: walls, towers, gates, bushes'] },
    ],
  },
  'Bling My Grunt': {
    next: [],
    new: [
      { date: '2026-12-29', items: ['M sends grunts, no right-click needed'] },
      { date: '2026-12-20', items: ['Fuller build, swing and coin sounds', 'Wrench build sound removed'] },
      { date: '2026-12-19', items: ['Gunshot tower sound'] },
      { date: '2026-12-14', items: ['Nicer ground around the bases', 'Map fills the whole screen'] },
      { date: '2026-12-13', items: ['Home grunts defend their yard', 'Grunts pick fights from farther', 'Messages moved off the play area'] },
      { date: '2026-12-12', items: ['4-player map is a 2x2 grid'] },
      {
        date: '2026-12-11',
        items: ['Much roomier map', 'Scoreboard (Tab)', 'Host stays host after rematch', 'Bouncer boss removed'],
      },
      { date: '2026-12-09', items: ['Shop with item icons', 'Queue grunt orders with Shift', 'Stop command (S)'] },
      { date: '2026-12-08', items: ['Castle-style buildings'] },
    ],
  },
  'Bounty Hunters': {
    next: [],
    new: [
      { date: '2026-12-29', items: ['Pick bot skill: easy, normal, hard', 'Hits count where you saw them'] },
      { date: '2026-12-20', items: ['Fuller coin, cloak and decoy sounds'] },
      { date: '2026-12-19', items: ['New heal sound', 'Heal sound: no more pop'] },
      { date: '2026-12-17', items: ['Starts from the lobby; join anytime'] },
      { date: '2026-12-14', items: ['Backstab and shield notes off the arena'] },
      { date: '2026-12-13', items: ['Faster hunters and dashes', 'Your hunter moves without lag', 'Kill feed and ping in the HUD', 'Messages moved off the play area'] },
      { date: '2026-12-11', items: ['Bots only see what you see'] },
      { date: '2026-12-09', items: ['Stop command (S)'] },
      { date: '2026-12-07', items: ['Fog of war', 'Hunters are dagger ninjas', 'Stand still to stab; backstabs'] },
    ],
  },
  'Capture the Flag': {
    next: ['Every gun looks different in hands'],
    new: [
      { date: '2026-12-29', items: ['Hard bots react at human speed', 'Score only with your flag home', 'Same gadget keys always; new pictures', 'Guns stay in hands in fog', 'Start with the rapid-fire volley gun'] },
      { date: '2026-12-25', items: ['Bots never play for you'] },
      { date: '2026-12-20', items: ['Fuller swap, splinter and coin sounds', 'Wrench sound removed'] },
      { date: '2026-12-19', items: ['New flag-taken sound', 'New flag-returned sound', 'Cork sound gone: fiery power-up', 'Even deeper anvil clang'] },
      { date: '2026-12-17', items: ['Kill log, team board, 6 gadget slots'] },
      { date: '2026-12-14', items: ['B opens Supplies at every spawn', 'Switch guns freely, no wait', 'Flag rooms: banners and fires', 'Carried flags easy to see', 'Land beyond the arena walls'] },
      { date: '2026-12-13', items: ['5 gadget slots, drag to rearrange', 'Picking a gun closes the Armory', 'Messages moved off the play area'] },
      {
        date: '2026-12-12',
        items: ['Fill with bots: teams always even', 'Jump off ledges (replaces roll)', 'Gaps to jump between platforms', 'Short spawn protection'],
      },
      {
        date: '2026-12-11',
        items: [
          'New game! Team flag shooter, with bots',
          'Real arenas and Gunner models',
          'Armory (C) and Supplies (B) shops',
          'Grenades and real explosions',
          'Bots only see what you see',
        ],
      },
    ],
  },
  'Skimmer Skirmish': {
    next: [],
    new: [
      { date: '2027-01-02', items: ['Bots team up to capture flags'] },
      { date: '2026-12-29', items: ['Hard bots react at human speed', 'Score only with your flag home', 'Lasers point where they fly', 'Framerate shows the slowest frame'] },
      { date: '2026-12-26', items: ['Bots switch jobs as the match changes', 'Bots dodge, better at higher difficulty', 'Bot weapon habits scale with difficulty', 'Allied ships block shots, lasers too', 'Pen: move to leave, laser works inside'] },
      { date: '2026-12-25', items: ['E also fires your special', 'Sounds for weapon picks', 'Armor critical warning below 25% hull', 'Bots never play for you'] },
      { date: '2026-12-20', items: ['Deeper laser pews and ship sounds'] },
      { date: '2026-12-19', items: ['New missile, grenade and bouncy laser sounds', 'New hit, score and respawn sounds'] },
      { date: '2026-12-17', items: ['Softer sounds; every special weapon heard'] },
      {
        date: '2026-12-16',
        items: [
          'Kill shots and grenade hits kill instantly',
          'Kill feed, 2s pause before pen',
          'Fix first-move speed burst, bots on walls',
          'Center health and energy in HUD',
          'Drop the flag to fight',
        ],
      },
      { date: '2026-12-14', items: ['Three and four team matches', 'Switches mode: claim the beacons', 'Flag forts with firing slits'] },
      {
        date: '2026-12-13',
        items: ['Deathmatch: every ship for itself', 'One-way walls: shots pass, ships never', 'Space sounds for every shot and flag',
          'Thin walls, a few pixels wide', 'Messages moved off the play area'],
      },
      {
        date: '2026-12-12',
        items: ['Your ship answers your keys at once', 'New game! Capture the flag in space', 'Bots on easy, normal or hard'],
      },
    ],
  },
  'Castle Squabble': {
    next: ['Stronger single-shot castle gun'],
    new: [
      { date: '2026-12-25', items: ['Bots never play for you'] },
      { date: '2026-12-20', items: ['Fuller build, coin, swing, harpy sounds', 'Wrench sound removed'] },
      { date: '2026-12-19', items: ['Seat bots yourself, up to 10 players', 'Sell buildings for half (not Banks)', 'No circles under units', 'Deeper magic sound, no zap'] },
      { date: '2026-12-14', items: ['Harpies get a scary shriek', 'Ruins, stones and banners along the field', 'Smoother play with big armies'] },
      { date: '2026-12-13', items: ['Fairer, shorter matches', 'Castle gun hits a crowd, pays gold', 'Bots only see one screen', 'Jump keys, front-line marker, watch bots', 'Messages moved off the play area'] },
      {
        date: '2026-12-12',
        items: ['Map five screens long', 'Upgraded buildings and monsters look stronger', 'Click any tower to see its level', 'Units sprint and gallop on the march', 'Buildings bought in a Build menu (B)'],
      },
      {
        date: '2026-12-11',
        items: ['Buildings upgrade to level 10', 'Bigger build area with a grid', 'Archers shoot real arrows', 'Kill gold pops over kills', 'Units never walk backwards'],
      },
      { date: '2026-12-10', items: ['The Troll is back', 'Archery Range and Siege Workshop'] },
      { date: '2026-12-09', items: ['Castle-style buildings in team colours'] },
      { date: '2026-12-08', items: ['Game-over summary per team', 'Build bar along the bottom'] },
      { date: '2026-12-07', items: ['Pick West or East in the lobby'] },
    ],
  },
  Checkers: {
    next: [],
    new: [
      { date: '2026-12-31', items: ['New game: Nexin Tanks', 'Updates no longer end running games'] },
      { date: '2026-12-13', items: ['Lobby: play a bot or a friend'] },
      { date: '2026-11-28', items: ['Moved to the new launcher'] },
    ],
  },
  'Chonk Sticks': {
    next: ['Meaty catch, snack and shop sounds'],
    new: [
      { date: '2026-12-25', items: ['Announcer voice says HEADSHOT', 'Gold for one maxed upgrade, choose wisely', 'Bots never play for you'] },
      { date: '2026-12-20', items: ['Hooked ally denied; catches hang at tip', 'Bounces stay put; tangles smooth out gently', 'Fuller chomp and snag; shop always loads', 'Every hit hooks you; mutual hooks meet', 'Return cooldown; hooks pass hooks; Bloodletter drains'] },
      { date: '2026-12-19', items: ['New hooked, death, throw, bounce, revive sounds', 'No more bullseye', 'Mines land where aimed; drags trigger them', 'Smoother hook return and chains', 'Even deeper anvil clang'] },
      { date: '2026-12-17', items: ['Bloodletter: dragged foes bleed', 'Message log in the bottom panel', 'Throw your hook while hooked', 'River powerups; team-kills in kill feed', 'Bouncy cap; chains curve at bends'] },
      { date: '2026-12-14', items: ["Clearer Giant's Arm shop icon", 'River to wade, open banks under fog', 'Hidden throwers flash when hooking',
        'Chains bend and come home along bounces', '6 item slots: Flares, Walls, mines, more'] },
      { date: '2026-12-13', items: ['Hooks bounce off every wall', 'Messages moved off the play area'] },
      { date: '2026-12-12', items: ['Less crowded map', '5-second spawn shield', 'Teams always even'] },
      { date: '2026-12-11', items: ['Spawn at your shop stall', 'Shop while dead', 'Shop never pops up uninvited', 'Bots only see what you see'] },
      { date: '2026-12-09', items: ['Gold and a shop', 'Hooks bounce off rocks'] },
      { date: '2026-12-07', items: ['Chonks are orcs now', 'Uncrossable river', 'Fog behind rocks'] },
    ],
  },
  'Ice Shenanigans': {
    next: [],
    new: [
      { date: '2026-12-17', items: ['Softer sounds, new games-list picture', 'Bottom log explains new things', 'Starts from the lobby; join anytime', 'Snow banks kill; slower easy ice', '9 big-lake levels, one new each'] },
      { date: '2026-12-13', items: ['Heroes slide on ice, stop on snow', 'Messages moved off the play area'] },
      { date: '2026-12-11', items: ['Much easier level 1', 'Snow banks always kill', 'Goblin packs stop overlapping'] },
      { date: '2026-12-08', items: ['Play as real heroes', 'Gentler trolls on easy levels'] },
      { date: '2026-12-07', items: ['Huge scrolling mazes', 'Skates, teleporters, speed boost', 'Co-op and team race modes', 'Wolves, trolls and centaurs'] },
    ],
  },
  'Polar Pickup': {
    next: [],
    new: [
      { date: '2026-12-20', items: ['Fuller checkpoint, revive and pickup sounds'] },
      { date: '2026-12-19', items: ['Deeper teleport sound'] },
      { date: '2026-12-17', items: ['Message log in the bottom panel', 'Starts from the lobby; join anytime'] },
      { date: '2026-12-13', items: ['Messages moved off the play area'] },
      { date: '2026-12-11', items: ['Smoother framerate', 'More land, less ice'] },
      { date: '2026-12-07', items: ['Skate between snowy banks', 'Wolves, polar bears, snowballs'] },
    ],
  },
  'Shroom World': {
    next: [],
    new: [
      { date: '2026-12-25', items: ['Softer, natural maze edges', 'Hear only what is near you'] },
      { date: '2026-12-20', items: ['Fuller checkpoint, revive and treasure sounds', 'Archers stand still between shots', 'Arrows thud into the ground'] },
      { date: '2026-12-19', items: ['Deeper teleport sound'] },
      { date: '2026-12-17', items: ['Message log in the bottom panel', 'Starts from the lobby; join anytime', 'Still camera until you eat a shroom', 'One risky side path, one shroom'] },
      { date: '2026-12-13', items: ['Messages moved off the play area'] },
      { date: '2026-12-10', items: ['Roads with race checkpoints', 'A new hazard every level'] },
      { date: '2026-12-08', items: ['Big scrolling levels', 'Twisty narrow paths'] },
      { date: '2026-12-07', items: ['Renamed from Sugar Rush', 'Magic shrooms and a trip meter'] },
    ],
  },
  "Texas Hold'em": {
    next: ['Real card table sounds', 'Human taunts: kiss, yawn, snore'],
    new: [
      { date: '2027-01-02', items: ['Updates no longer end running games'] },
      { date: '2026-12-20', items: ['Sounds off until new ones picked'] },
      { date: '2026-12-19', items: ['New blinds level-up sound'] },
      { date: '2026-12-13', items: ['Messages moved off the table'] },
      { date: '2026-12-02', items: ['Disconnected players auto check/fold'] },
      { date: '2026-12-01', items: ['New game! No-limit tournament'] },
    ],
  },
  'Tower Defense': {
    next: [],
    new: [
      { date: '2027-01-02', items: ['Updates no longer end running games'] },
      { date: '2026-12-29', items: ['B opens the build menu'] },
      { date: '2026-12-20', items: ['Fuller build, frost, oil, countdown sounds', 'Wrench build sound removed'] },
      { date: '2026-12-19', items: ['War drum waves', 'Tesla tower fires laser pews', 'Even deeper anvil clang'] },
      { date: '2026-12-13', items: ['Messages moved off the play area'] },
      { date: '2026-12-08', items: ['Laser tracks its target'] },
      { date: '2026-12-07', items: ['Monsters are real characters', 'Watchers can leave', 'Click towers anywhere on them'] },
      { date: '2026-12-03', items: ['Realistic trees, rocks and bushes', 'Monsters come from a cave'] },
      { date: '2026-12-01', items: ['New tower looks per upgrade', '2x / 4x fast forward'] },
    ],
  },
}

export const MAX_WORDS = 7
export const MAX_ITEMS = 5

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "2026-12-11" -> "Dec 11, 2026" (no Date parsing: no timezone shifts). */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return `${MONTHS[m - 1]} ${d}, ${y}`
}

/** A game's updates, newest first; empty lists for a game with none yet. */
export function updatesFor(name: string): Updates {
  const u = UPDATES[name]
  if (!u) return { next: [], new: [] }
  return { next: u.next, new: [...u.new].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)) }
}

/** One accepted or shipped player suggestion from `GET /api/v2/updates` (docs/matchmaker-spec.md §12). */
export type FeedbackUpdate = {
  target: string
  headline: string
  name: string
  status: 'accepted' | 'shipped'
  shipped_on: string | null
}

const ISO_DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/

/** The bullet for a player's suggestion; the credit doesn't count toward the 7 words. */
export function credited(item: Pick<FeedbackUpdate, 'headline' | 'name'>): string {
  return `${item.headline} (suggested by ${item.name})`
}

/** Keeps only well-formed items: the response is data from the server, never trusted for shape. */
export function feedbackUpdates(raw: unknown): FeedbackUpdate[] {
  if (!Array.isArray(raw)) return []
  return raw.filter((x): x is FeedbackUpdate => !!x && typeof x === 'object'
    && typeof x.target === 'string' && typeof x.headline === 'string' && x.headline.trim() !== ''
    && typeof x.name === 'string'
    && (x.status === 'accepted' || (x.status === 'shipped' && typeof x.shipped_on === 'string' && ISO_DATE.test(x.shipped_on))))
}

/**
 * Static updates plus the player suggestions for this game (or Nexin): accepted ones after the static What's next,
 * shipped ones in What's new under their date (joining that date's entry, or a new one), newest date first.
 */
export function mergeFeedback(u: Updates, name: string, items: FeedbackUpdate[]): Updates {
  const mine = items.filter((i) => i.target === name)
  if (mine.length === 0) return u
  // Live check 98b7ec50: one headline is listed once (several players' copies of the same ask, shipped together), and
  // what has shipped is never also in What's next (a shipped headline drops the accepted copy and a matching static line).
  const key = (s: string) => s.trim().toLowerCase()
  const shippedKeys = new Set(mine.filter((i) => i.status === 'shipped' && i.shipped_on).map((i) => key(i.headline)))
  const seen = new Set<string>()
  const once = (s: string) => (seen.has(key(s)) ? false : (seen.add(key(s)), true))
  const staticNew = new Set(u.new.flatMap((e) => e.items.map(key)))
  const next = [...u.next.filter((s) => !shippedKeys.has(key(s))),
    ...mine.filter((i) => i.status === 'accepted' && !shippedKeys.has(key(i.headline)) && !staticNew.has(key(i.headline)) && once(i.headline)).map(credited)]
  const byDate = new Map(u.new.map((e) => [e.date, [...e.items]]))
  seen.clear()
  for (const i of mine) {
    if (i.status !== 'shipped' || !i.shipped_on || !once(i.headline)) continue
    byDate.set(i.shipped_on, [...(byDate.get(i.shipped_on) ?? []), credited(i)])
  }
  const news = [...byDate].map(([date, its]) => ({ date, items: its }))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
  return { next, new: news }
}
