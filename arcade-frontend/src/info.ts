// What the game page shows for each game (Starting... card, landing page): pitch, controls, and why it's fun (same text as docs/arcade/*.md).
import { PICK_KEYS } from "./games/castleBar";

export interface GameInfo {
  slug: string;
  name: string;
  tagline: string;
  controls: string[];
  fun: string;
  accent: string;
  /** How to play a match of another kind, by the mode its rules name (Nexin Siege). */
  modes?: Record<string, Guide>;
}
export type Guide = Pick<GameInfo, "controls" | "fun">;
/** What the card tells while this match loads: from its first state, before the game's own code is there. */
export const guideFor = (gi: GameInfo, rules?: { mode?: unknown } | null): Guide => gi.modes?.[String(rules?.mode)] ?? gi;

/** Nexin Siege, The Diggings: what differs from the flags' maps comes first, the camp and its crates last. */
const HUNT_GUIDE: Guide = {
  controls: [
    "Everybody is on one side here, against creatures that come out of the ground",
    "First shoot the three holes of the nest shut, then its core. Creatures climb out as long as a hole is open",
    "Then the ground begins to shake: you have 15 seconds to get back to the generator in the middle. Creatures come for it. If it breaks, you lose",
    "The top of the screen says what to do next and from which side they come. The small map shows holes and ammo crates",
    "W runs towards your crosshair, S backs up, A and D step sideways. Hold Shift with W to sprint",
    "The mouse aims, the left button shoots. Q or the mouse wheel changes guns, R reloads, G throws a grenade to your cursor, F uses a medkit",
    "A creature crouches before it leaps. Step aside then, and it misses",
    "An engineer's turrets guard the generator, and a medic heals with E",
    "Kills, every nest you break and every surge you hold off pay money",
    "B opens the shop in the camp, and C changes your class there. Next to an ammo crate, B fills up your ammo",
    "Dead? You are back in the camp in 10 seconds"],
  fun: "Stay a little longer to finish the nest, or run home now? You hear them digging under your boots, and the generator is a long way back.",
};

export const GAMES: GameInfo[] = [
  {
    slug: "bounty-hunters", name: "Bounty Hunters", accent: "#e8b04a",
    tagline: "Stealth arena deathmatch. Two stabs kill. Hunt whoever wears the crown.",
    controls: ["WASD move (or right-click to walk, shift+right-click to queue, X stops) · mouse aim · click to stab whoever your wedge touches (it brightens when a stab would hit)", "Space dash · Q cloak · E decoy",
      "A 3-kill streak puts a BOUNTY on you: claiming it is worth 3 points"],
    fun: "Every fight is a mind game: was that a decoy? Is the cloaked guy behind me? The bounty crown turns the leader into everyone's target, so nobody stays on top for long.",
  },
  {
    slug: "chonk-sticks", name: "Chonk Sticks", accent: "#5bc0eb",
    tagline: "Two banks, one river, hooks on sticks. Drag enemies over and chomp them. Kills make you chonkier.",
    controls: ["WASD move (or right-click to walk, shift+right-click to queue, R stops) · mouse aim · click (or Space) throw hook", "Two hooks in one chonk = HEADSHOT (instant kill) · your hook on a teammate an enemy drags = DENIED (they die, nobody scores)",
      "Hook a teammate to rescue them · hook river snacks for power-ups · hooks bounce off every wall (Bouncy makes each bounce reach further)"],
    fun: "Pure skill shots with huge payoffs: a bank-shot drag across the river is the best feeling in the arcade. Getting chonkier makes you deadlier but slower, so the leader is always the juiciest target.",
  },
  {
    slug: "castle-squabble", name: "Castle Squabble", accent: "#d1495b",
    tagline: "Build, don't command. Your buildings spawn armies that march on their own. Out-build the other castle.",
    controls: [`B or the Build button opens the Build menu: pick a building (${PICK_KEYS}), click your build grid to place it`, "R = Rescue Strike (once per game, near your castle)",
      "H / M / E (or the buttons by the camera switch) jump to your castle, the middle or the enemy castle · arrows, screen edge or drag pan · an iron marker at the edge points to your front line",
      "Shift-click your building to sell it (half back)"],
    fun: "You watch the armies clash and read the enemy's mix, then build the counter: goblin shamans' magic beats armored orcs, galloping centaurs kick light goblins apart. Saving your Rescue Strike for the big push at your gate is clutch.",
  },
  {
    slug: "bling-my-grunt", name: "Bling My Grunt", accent: "#f2c14e",
    tagline: "Eight walled bases in a grid, fog of war, and orc grunts you upgrade 20 levels deep in eight ways, every level showing on every grunt.",
    controls: ["Y (or 🚩) then click: rally point for new grunts · drag/click to select grunts, right-click (or M, then click) sends them · S stops them · arrows pan · C camera Follow/Manual · wheel zoom · Space home",
      "1-8 buy upgrades (damage, attack speed, splash, armor, health, regen, move speed, more grunts)",
      "T tower, B barricade (R turns it), placed in your own base · gold trickles in and kills pay · last Garage standing wins"],
    fun: "Watching your scrappy orcs grow huge golden axes, armour and boots in real time while you wall off your gates and pick which neighbour to raid through the fog.",
  },
  {
    slug: "ice-shenanigans", name: "Ice Shenanigans", accent: "#8fd3f4",
    tagline: "Co-op ice maze. You never stop sliding: you only choose where you face. Snow is death.",
    controls: ["Click (or hold the mouse) to steer · shift+click queues waypoints (S stops) · or WASD · C camera Follow/Manual", "Purple = mirror ice (steering reversed) · blue streaks = fast ice",
      "Slide over a fallen teammate to revive them. All down = lose a continue"],
    fun: "Panicky, hilarious teamwork: one person threading a gap to revive the whole squad, a mirror-ice section that makes everyone steer into a wall. Short levels mean 'one more try' is always right there.",
  },
  {
    slug: "polar-pickup", name: "Polar Pickup", accent: "#b8f2e6",
    tagline: "Half on foot, half on ice: pick your way through rock mazes on packed snow, then commit to a slide. No boots, no steering.",
    controls: ["Click/hold or WASD: walk on snow, steer on ice (only with BOOTS) · shift+click queues waypoints (S stops) · C camera", "No boots? Line up on the snow and walk off aimed: you slide straight",
      "Slide over a fallen teammate to revive them · checkpoints bring everyone back · score: clear +100, time under par, continues left"],
    fun: "On foot you can stop and think; on ice you can't. Bootless stretches turn sliding into aiming puzzles, seals make you wait for the gap, and one runner reaching a checkpoint saves the whole team.",
  },
  {
    slug: "sugar-rush", name: "Shroom World", accent: "#b46cff",
    tagline: "A co-op trip through a psychedelic maze. Pocket magic mushrooms and eat them when you dare: three active at once is a BAD TRIP.",
    controls: ["Click/hold or WASD to walk · shift+click queues waypoints (S stops) · C camera · leaving the path is death", "Shrooms go to your 6 inventory slots; keys 1-6 eat one (+10). Each lasts a minute and makes the ground sway; 3 active at once is a bad trip",
      "Walk over fallen friends to revive; crossing a checkpoint band brings back the fallen behind it, and there's no way back past one. A golden shroom gives +1 continue"],
    fun: "Greed versus control: every shroom is points, but while it lasts the world breathes harder and the paths feel narrower. Grinning jesters, whirling spirals and your own runaway shadow keep the team scrambling.",
  },
  {
    slug: "capture-the-flag", name: "Capture the Flag", accent: "#e0473a",
    tagline: "Two teams of Gunners, black-powder guns and real heights. Steal the enemy flag and bring it home.",
    controls: ["WASD move · mouse aims at the ground under it · hold left click to fire · Space jump (off a ledge, across a gap)",
      "Gadgets: Q bomb · E tonic · R tar · F mantlet · G keg · at your base or while dead: B Supplies (buy gadgets), C Armory (pick your gun)",
      "Steal the enemy flag and bring it to yours: you only score while your own flag is home",
      "Most captures when time runs out wins; a tie goes to sudden death"],
    fun: "Every shot is a real ball in the air: hold the high ground, shoot down over the edge, lob a shell over a mantlet. Kills pay the victim's streak, so the hot player is the richest target and the flag carrier is everyone's business.",
  },
  {
    slug: "skimmer-skirmish", name: "Skimmer Skirmish", accent: "#43c85a",
    tagline: "Small round ships fight over platforms floating in space. Steal the enemy flag and fly it home.",
    controls: ["WASD moves (let go to stop) · the mouse crosshair aims · hold left click: laser (costs energy) · right click or E: your picked special, one shot per press while it has charges (no cooldown)",
      "Mouse wheel or Q picks the special: bouncing laser, missile or grenade; charges refill while you live",
      "With Power-ups on (a lobby option), fly over a power-up near the middle: speed, armor, health, or a weapon that joins your cycle for 30 seconds",
      "The camera follows your ship; the minimap shows what is around you",
      "You start in your holding pen. Matches last 10 minutes: most captures wins, a tie is a draw",
      "You score only while your own flag is at home: if it was taken, get it back first",
      "Watching (Watch in the launcher): you see the whole map. WASD or drag moves the camera, the wheel zooms"],
    fun: "Nothing on your ship shows where you aim, so strafe past a wall and shoot from where they don't expect it. Lasers bank off bright walls and fly over low ones. A flag carrier is slower, so the chase is always on.",
  },
  {
    slug: "of-fire-and-fang", name: "Of Fire and Fang", accent: "#c8442a",
    tagline: "Humans build by day, vampires hunt by night. Hide in the shadows, or keep the torches burning.",
    controls: ["WASD moves your hero or vampire (up is north)",
      "The clock in the top bar runs Dawn, Day, Dusk, Night: the lobby picks Slow, Normal or Fast days",
      "Humans: stay in the light at night. Vampires: you see in the dark, but keep to your nest and the shade by day",
      "Humans: select (click), F follow, G gather, B build, E send a worker to a site, Delete over a site not built yet takes it back",
      "Vampires: shade hides you, light shows you; strike, drag, feed at night"],
    fun: "Light is everything. A vampire in shadow is invisible, so every torch you keep lit is ground you hold, and every dark corner of the village is a door.",
  },
  {
    slug: "een", name: "Een", accent: "#d8b46a",
    tagline: "Match the colour or the number, shed your hand first. Stack Draw Twos, and call Een! on your last card.",
    controls: ["Click a raised card to play it (a card must match the colour or the number/symbol; a Wild fits anything)",
      "Space draws a card (a drawn card that fits can be played right away) · 1-4 pick a Wild's colour",
      "A Draw Two can be answered with another Draw Two: the next player takes the whole stack",
      "E calls Een! when you play your second-to-last card · C catches someone who forgot (they draw 2)"],
    fun: "Every Draw Two is a hot potato: answer it and the stack grows for the next player. And when someone is down to one card, the whole table watches to see if they remember to call Een!",
  },
  {
    slug: "nexin-nebula", name: "Nexin Nebula", accent: "#3d86ff",
    tagline: "Six kinds of ship fight over one great space station. Break it, take it, and spend its gold on a bigger one.",
    controls: ["W flies towards your crosshair, S brakes and backs up, A and D slide sideways: you keep drifting when you let go · the mouse aims · hold the left button to fire",
      "O opens the options: there you can choose that W always flies up the screen instead",
      "Gold comes in all match, more for kills, for breaking a station and for taking it. Dying costs half of what you haven't spent",
      "B opens the shop, in your dock or on your own quiet station: engine, shield and repair bot in three steps each, five bigger ships and a better gun for each",
      "Short of gold for a ship or a gun? A click pays in what you have. That stays paid, also when you die, and ships you own are free to swap in your dock",
      "Every ship has its own guns. Shells burst at your crosshair, charged guns fire when you let go, and a second click sets off a remote warhead",
      "You start in your dock, and it repairs you: the first thrust launches you where you aim",
      "Sit on the open station for 15 seconds without an enemy on it. While your team holds it, it guards your ships and pays each of you extra gold",
      "To break an enemy station, shoot off its four arms, then the orb in the middle",
      "Fly off one side of the map and you come in on the other. First team to the kill limit wins"],
    fun: "Everything drifts, so every shot is a guess about where someone will be. And the station keeps changing hands: get together, break it open, and hold it until the next wave comes: every second it is yours, it pays for your next upgrade.",
  },
  {
    slug: "nexin-tanks", name: "Nexin Tanks", accent: "#72b84c",
    tagline: "Build a city, arm it and raid the others, by tank, on one big map full of rock and lava. Join and leave whenever you like: it never ends.",
    controls: ["Start a city and be its mayor, or ask a mayor to let you into theirs. A city has up to 4 players",
      "W drives, S brakes and backs up, A and D turn · Space or the left mouse button fires straight ahead: your bazooka if you have one, else your laser",
      "You start without a gun. Lasers come first: research them, build their factory and pick them up there. Rockets come much later",
      "The mayor right-clicks (or presses B) for the build list, which shows only what can be built now. Finished research opens that item's factory and the next research. Research costs coins as long as it stands, factories earn coins",
      "Research, factories and the hospital each need housing: one house serves the two closest",
      "Turrets reach further than any gun. Look straight at one, drive into range, fire one shot and back out at once, before it answers",
      "Guns destroy everything that was built or put down, your own team's too. Only the terrain and command centres take no damage",
      "Drive onto a factory's bay and press F to take what it made. Keys 1 to 8 use it",
      "The orb is the last thing to research. Carry it onto the bay of a rival's command centre and press 9: the whole city blows up, and everyone on your team scores",
      "Arrows at the edge of your screen point to rival cities that can be orbed: those with 11 buildings beside the command centre, or an orb factory",
      "The mayor of a city drives a tank of its own kind, with brass sides and two guns",
      "Bots join once you place your first building. As mayor you can keep them out of your city (T)",
      "Turrets go near your own buildings and shoot at any rival in range. Keep moving: their shots fly straight and can miss",
      "Mines, DFGs and sleeper turrets are hidden from rivals. A DFG holds a tank in place for 3 seconds",
      "Lose a factory and everything it made goes with it. Its turrets switch off until you rebuild it",
      "Without a tank you wait 15 seconds in the holding cell inside your command centre. When nobody of a city has a tank left, the city is gone",
      "Careful: your shots hit teammates too, and turrets can hit their own city"],
    fun: "Every city is a maze its mayor thought up, and every shot flies straight. Lay out streets that trap a raider, or drive one so well that the turrets shoot each other.",
  },
  {
    slug: "nexin-siege", name: "Nexin Siege", accent: "#58b4f0", modes: { hunt: HUNT_GUIDE },
    tagline: "Soldiers fight over a flag in rusty steel bases. Gear up, take it, hold on to it, and your team wins.",
    controls: ["W runs towards your crosshair, S backs up, A and D step sideways. You need about a second to stop, so think ahead",
      "The mouse aims, the left button shoots. Shots fly slowly enough to dodge and bounce off a wall once: shoot around corners",
      "B opens the shop, in a safe area or while you wait to come back. The big button on top buys a good set with one click",
      "C changes your class there: the rifleman is fast and good alone, the heavy is tough and has rockets, the medic heals, the engineer builds turrets, the infiltrator turns invisible",
      "Kills, helping, taking and holding flags, healing and time pay money. What you buy is yours for the whole match",
      "Everything weighs something. Over your class's limit you walk slowly and can't sprint; far over it you can't move. The shop shows what you would weigh before you buy",
      "Q or the mouse wheel changes guns, R reloads, G throws a grenade to your cursor, F uses a medkit. Walls stop blasts",
      "A medic holds E next to a teammate to heal them, or alone to heal themselves. Nobody can bring back the dead",
      "An engineer puts down a turret or a barricade with T and builds and repairs it with E held. X changes which. Turrets see no more than you do, and nobody can be walled in",
      "An infiltrator turns invisible with E. Within 6 metres, in front of them, others may notice a shimmer. His blade is deadly from behind. An engineer's sensor finds him",
      "The plasma sniper has a scope: T or the right mouse button. You see 25 metres further along your aim, never through walls, but can't move or see who is near you",
      "Hold Shift with W to sprint. It costs energy, and you can't shoot while you do it",
      "Walk over the flag to take it, from 20 seconds into the match. The longer your team has it, the closer you are to winning: 30 seconds, and 3 more for each teammate",
      "The flag's carrier can shoot but not sprint, and everybody sees on the map where the flag is. Die and you drop it. It can't go into a safe camp",
      "With more flags in a match, your team has to hold them all at once. One soldier can carry several",
      "You see only what your soldier could see. The shaded part shows what was there when you last looked",
      "Dead? You are back in 10 seconds. Click a corner of the small map, or press 1 to 4, to choose where",
      "The low-walled camp in each corner is safe: nobody can shoot in or out, and you heal there",
      "After 20 minutes the team with the most flags wins, then whoever held one longest"],
    fun: "Having the flag is easy. Keeping it while everybody on the map knows where you are is not. Find a room with two doors, listen for boots on steel, and bounce a shot round the corner.",
  },
];

export function infoFor(slug: string): GameInfo | undefined {
  return GAMES.find((g) => g.slug === slug);
}
