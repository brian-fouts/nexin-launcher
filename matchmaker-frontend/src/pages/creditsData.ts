// Where every asset in our games came from (owner: a credits page listing them). Keep in step with the CREDITS.txt /
// LICENSE.md files next to the assets and with docs/art/README.md.

export type Credit = { what: string; by: string; url: string; license: string; licenseUrl?: string; usedIn: string; note?: string }
export type Section = { title: string; items: Credit[] }

const CC0 = { license: 'CC0 1.0 (public domain)', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/' }
const CCBY3 = { license: 'CC BY 3.0', licenseUrl: 'https://creativecommons.org/licenses/by/3.0/' }
const MIT = { license: 'MIT' }
const CCBY4 = { license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/' }

export const CREDITS: Section[] = [
  {
    title: 'Characters and creatures',
    items: [
      { what: 'Characters and animations (Ganfaul and the other people and monsters)', by: 'Adobe Mixamo', url: 'https://www.mixamo.com',
        license: 'Mixamo terms: free for use in games', licenseUrl: 'https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html',
        usedIn: 'Menagerie', note: 'Shipped inside the games only; never published as loose files.' },
      { what: 'Bling My Grunt shop icons (renders of the Warrok grunt; axe, armour and boots made in code; flame and glow effects)', by: 'Adobe Mixamo (Warrok); Nexin',
        url: 'https://www.mixamo.com', license: 'Mixamo terms: free for use in games', licenseUrl: 'https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html',
        usedIn: 'Bling My Grunt', note: 'Rendered by arcade-frontend/tools/shop-bake; only the baked icons ship.' },
      { what: 'Chonk Sticks shop icons (renders of Warrok; meat hook, chain, haunch and pauldron made in code; dust effect)', by: 'Adobe Mixamo (Warrok); Nexin',
        url: 'https://www.mixamo.com', license: 'Mixamo terms: free for use in games', licenseUrl: 'https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html', usedIn: 'Chonk Sticks', note: 'Rendered by arcade-frontend/tools/shop-bake; only the baked icons ship.' },
      { what: 'European Dragon (our fire and ice dragons: recoloured, clips renamed, breath effects added)', by: 'ReginaCachoa (Sketchfab)',
        url: 'https://sketchfab.com/3d-models/european-dragon-82f393a2e6c048ad80c171ce3b3a7b87', ...CCBY4, usedIn: 'Menagerie' },
      { what: 'Centauro (our centaur: walk, gallop, rear and fall made in code, game LOD)', by: 'AndresHM99 (Sketchfab)',
        url: 'https://sketchfab.com/3d-models/centauro-c5ac47809610490e9cf35fd54205f188', ...CCBY4, usedIn: 'Menagerie' },
      { what: 'Minotaur Berserker (our minotaur: clips renamed, Mixamo attack/die/run/hit/roar added, game LOD)', by: 'Yury Misiyuk / Tim0 (Sketchfab)',
        url: 'https://sketchfab.com/3d-models/minotaur-berserker-free-game-ready-character-42da47ae59574ed5a6b86b49734294cc', ...CCBY4, usedIn: 'Menagerie' },
      { what: 'Wendigo (our wendigo: its stand removed, the Mutant\'s Mixamo clips added, game LOD)', by: 'ThatVincentGuy (Sketchfab)',
        url: 'https://sketchfab.com/3d-models/f5914415149a48d184480540aa5873ac', ...CCBY4, usedIn: 'Menagerie' },
      { what: 'Weekly 37 Harpy cleanup (our harpy: rigged and animated on Mixamo, recoloured, game LOD)', by: 'caffeinepainter (Sketchfab)',
        url: 'https://sketchfab.com/3d-models/756739260dc04c4b89bc38f31683eb27', ...CCBY4, usedIn: 'Menagerie, Castle Squabble' },
      { what: 'Leshy Foggy Faun (our fae: decimated, rigged on Mixamo with Mixamo clips (crouched walk, zombie swipe, flinch, falling back death), spine and floor contact adjusted, game LOD)', by: 'viky.zhohova (Sketchfab)',
        url: 'https://sketchfab.com/3d-models/leshy-foggy-faun-710f985f55f845b98c350bfd10a858cf', ...CCBY4, usedIn: 'Menagerie' },
      { what: 'Skeleton animated (our Skeleton: its own rig replaced by a Mixamo auto-rig, bone colour lightened, Mixamo clips (zombie idle, walk, run, right-hand attack, hit reaction, falling death), floor contact adjusted, game LOD)', by: 'danielmclogan (Sketchfab)',
        url: 'https://sketchfab.com/3d-models/skeleton-animated-9210377c7a514cf6b48a31b9d3991ff3', ...CCBY4, usedIn: 'Menagerie' },
      { what: 'Albine Vampire (our Vampire: tail removed, ragged clothes added (Poly Haven CC0 denim and jersey), recoloured ash grey with blood, wings split off and rigged on added wing bones, body rigged on Mixamo with Mixamo clips, game LOD)', by: 'Pebegou (Sketchfab)',
        url: 'https://sketchfab.com/3d-models/albine-vampire-96dc3c5227f746ab988e8fcbdb3f611b', ...CCBY4, usedIn: 'Menagerie' },
      { what: 'Howling (our Werewolf: straightened from its crouch, decimated, source fur cards thinned and a mane, forearm and calf fur cards added, torn trousers and shirt shreds added (Poly Haven CC0 denim and linen), blood added, one atlas, Mixamo auto-rig with Mixamo clips (Howl and die adjusted), game LOD) (parked, not shown)', by: 'danieledefilippis (Sketchfab)',
        url: 'https://sketchfab.com/3d-models/howling-dcfbf9904cd64ea598d5600e7451a6d1', ...CCBY4, usedIn: 'Menagerie (parked, not shown)' },
      { what: 'Denim Fabric (our Werewolf\'s torn trousers: darkened, faded and dirtied, frayed edges) (parked, not shown)', by: 'Rob Tuytel, Poly Haven',
        url: 'https://polyhaven.com/a/denim_fabric', ...CC0, usedIn: 'Menagerie (parked, not shown)' },
      { what: 'Hessian 230 (our Scarecrow: Mixamo\'s Peasant Man stretched lanky and slimmed, his head replaced by a burlap sack of this weave with a stitched grin, cut eye holes and a twine tie, battered hat, straw cards, twig-sickle claws, clothes regraded, Mixamo clips, game LOD)', by: 'colormass and Rico Cilliers, Poly Haven',
        url: 'https://polyhaven.com/a/hessian_230', ...CC0, usedIn: 'Menagerie' },
      { what: 'Reed Roof 04 (our Scarecrow\'s straw: strands painted from its colours on alpha cards)', by: 'Rob Tuytel, Poly Haven',
        url: 'https://polyhaven.com/a/reed_roof_04', ...CC0, usedIn: 'Menagerie' },
      { what: 'Bark Willow 02 (our Scarecrow\'s twig hands and sickle claws: darkened, iron-dark tips with dried blood)', by: 'Charlotte Baglioni, Poly Haven',
        url: 'https://polyhaven.com/a/bark_willow_02', ...CC0, usedIn: 'Menagerie' },
      { what: 'Rough Linen (our Mummy: Mixamo\'s Romero wrapped in bandage strips painted over this linen weave, eye slit and torn mouth, loose strips added, Mixamo clips, floor contact adjusted, game LOD)', by: 'colormass and Rico Cilliers, Poly Haven',
        url: 'https://polyhaven.com/a/rough_linen', ...CC0, usedIn: 'Menagerie' },
      { what: 'Arissa (our Gunner: her bow and daggers removed, face paint and tattoo cleaned off, midriff and arms covered in painted leather (jerkin, sleeves), leather and hooded cloak regraded to warm brown with oxblood trim, cloak made to fall with her in death, Mixamo rifle clips (idle, walk, run, fire, hit, death, aim, kneel, dodge roll), game LOD)', by: 'Adobe Mixamo',
        url: 'https://www.mixamo.com', license: 'Mixamo terms: free for use in games', licenseUrl: 'https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html', usedIn: 'Menagerie' },
      { what: 'Low-poly blunderbuss (our Blunderbuss, the Gunner\'s swappable long gun: barrel slimmed and bell widened, fore-stock slimmed, rescaled to 1.0 m with grip/support/muzzle/butt anchors, decimated, regraded to walnut and black iron, smaller textures; game LOD built from its measurements)', by: 'Luka92 (Sketchfab)',
        url: 'https://sketchfab.com/3d-models/low-poly-blunderbuss-34418471b8f541749a64bb12592226a8', ...CCBY4, usedIn: 'Menagerie, Effects' },
      { what: 'Mountain Ogre (our frost giant: tinted ice blue with a cold glow, clips renamed, a Mixamo hit added, game LOD)', by: 'Sam.Hendy (Sketchfab)',
        url: 'https://sketchfab.com/3d-models/f18e6fb4a07b445095b5fcb5bec7fa7a', ...CCBY4, usedIn: 'Menagerie' },
      { what: 'Medieval Castle (our Fortress: its ground and water left out, smaller textures)', by: 'UgurYksk (Sketchfab)',
        url: 'https://sketchfab.com/3d-models/2964776c3847493ba908fd192e071ca3', ...CCBY4, usedIn: 'Stronghold' },
      { what: 'Medieval Fortress Kit (smaller textures)', by: 'ayarady (Sketchfab)',
        url: 'https://sketchfab.com/3d-models/f246ce47e15f407b8399c1b270d782bd', ...CCBY4, usedIn: 'Stronghold' },
      { what: 'Tower and Castle Walls (our wall tower, battlement wall and gatehouse: split into pieces)', by: 'LucasPresoto (Sketchfab)',
        url: 'https://sketchfab.com/3d-models/fca85f8450604e6f98952a2739f92672', ...CCBY4, usedIn: 'Stronghold' },
      { what: 'Medieval Tower (our mage tower)', by: 'dfomenco (Sketchfab)',
        url: 'https://sketchfab.com/3d-models/6c821f2aae3b4e8db5d94c6f48fb568b', ...CCBY4, usedIn: 'Stronghold' },
      { what: 'Asset medieval log building (our log houses and log tower: split into pieces)', by: 'kifir (Sketchfab)',
        url: 'https://sketchfab.com/3d-models/af38c38a25c14f979e094f6477d77316', ...CCBY4, usedIn: 'Stronghold' },
      { what: 'Procedural animals (spiders, wolves, rats, bears, snakes)', by: 'Majid Manzarpour, three.js Procedural Animals',
        url: 'https://github.com/majidmanzarpour/threejs-procedural-animals', ...MIT, usedIn: 'Menagerie, Tower Defense' },
    ],
  },
  {
    title: '3D models and nature',
    items: [
      { what: 'Realistic trees and bushes (ez-tree)', by: 'Daniel Greenheck', url: 'https://github.com/dgreenheck/ez-tree', ...MIT, usedIn: 'Tower Defense' },
      { what: 'Nature Kit (fallback trees)', by: 'Kenney', url: 'https://kenney.nl/assets/nature-kit', ...CC0, usedIn: 'Tower Defense' },
      { what: 'Castle Kit', by: 'Kenney', url: 'https://kenney.nl/assets/castle-kit', ...CC0, usedIn: 'Tower Defense, Stronghold, Castle Squabble (castle, every building incl. the Archery Range roof tower-slant-roof and the Siege Workshop siege-trebuchet, the Catapult Wagon: siege-catapult + flag + rocks), Menagerie (Buildings group), Bling My Grunt (Garage, tower, barricade), Chonk Sticks (shop stall base, baked by arcade-frontend/tools/stall-bake)' },
      { what: 'three.js (3D engine)', by: 'three.js authors', url: 'https://threejs.org', ...MIT, usedIn: 'Tower Defense, Menagerie, Terrain, Ice Shenanigans, Polar Pickup' },
    ],
  },
  {
    title: 'Textures and sky',
    items: [
      { what: 'Grass004 (grass)', by: 'ambientCG', url: 'https://ambientcg.com/view?id=Grass004', ...CC0, usedIn: 'Tower Defense, Menagerie' },
      { what: 'Snow006 (snow drifts)', by: 'ambientCG', url: 'https://ambientcg.com/view?id=Snow006', ...CC0, usedIn: 'Terrain, Ice Shenanigans, Polar Pickup' },
      { what: 'Snow010A (packed snow)', by: 'ambientCG', url: 'https://ambientcg.com/view?id=Snow010A', ...CC0, usedIn: 'Terrain, Ice Shenanigans, Polar Pickup' },
      { what: 'Ice002, Ice003 (ice)', by: 'ambientCG', url: 'https://ambientcg.com/view?id=Ice002', ...CC0, usedIn: 'Terrain, Ice Shenanigans, Polar Pickup' },
      { what: 'Rock035 (boulders)', by: 'ambientCG', url: 'https://ambientcg.com/view?id=Rock035', ...CC0, usedIn: 'Terrain, Ice Shenanigans, Polar Pickup' },
      { what: 'cobblestone_floor_08 (paving)', by: 'Rob Tuytel, Poly Haven', url: 'https://polyhaven.com/a/cobblestone_floor_08', ...CC0, usedIn: 'Castle Squabble paving, Bling My Grunt' },
      { what: 'brown_mud_dry (road)', by: 'Poly Haven', url: 'https://polyhaven.com/a/brown_mud_dry', ...CC0, usedIn: 'Tower Defense' },
      { what: 'coast_sand_01 (river banks)', by: 'Poly Haven', url: 'https://polyhaven.com/a/coast_sand_01', ...CC0, usedIn: 'Tower Defense' },
      { what: 'forest_leaves_02 (forest floor)', by: 'Poly Haven', url: 'https://polyhaven.com/a/forest_leaves_02', ...CC0, usedIn: 'Tower Defense' },
      { what: 'mossy_rock (rocks, cave)', by: 'Poly Haven', url: 'https://polyhaven.com/a/mossy_rock', ...CC0, usedIn: 'Tower Defense' },
      { what: 'kloofendal_48d_partly_cloudy_puresky (sky light)', by: 'Poly Haven',
        url: 'https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky', ...CC0, usedIn: 'Tower Defense' },
    ],
  },
  {
    title: 'Cards and chips',
    items: [
      { what: 'Boardgame Pack (cards, chips)', by: 'Kenney', url: 'https://kenney.nl/assets/boardgame-pack', ...CC0, usedIn: "Texas Hold'em" },
    ],
  },
  {
    title: 'Sounds',
    items: [
      { what: 'Sound effects', by: 'BigSoundBank (Joseph Sardin)', url: 'https://bigsoundbank.com/', ...CC0, usedIn: "Tower Defense, Texas Hold'em, Arcade" },
      { what: 'The Free Firearm Sound Library', by: 'OpenGameArt contributors', url: 'https://opengameart.org/content/the-free-firearm-sound-library', ...CC0,
        usedIn: 'Tower Defense, Arcade' },
      { what: '150 Combat Sound Effects', by: 'Kenney, CoMiGo, Kronbits, lentikula', url: 'https://opengameart.org/node/195932', ...CC0,
        usedIn: 'Tower Defense, Arcade' },
      { what: 'Casino Audio', by: 'Kenney', url: 'https://kenney.nl/assets/casino-audio', ...CC0, usedIn: "Texas Hold'em, Arcade" },
      { what: '"Sad Trombone"', by: 'Joe Lamb (Wikimedia Commons)', url: 'https://commons.wikimedia.org/wiki/File:Sad_Trombone-Joe_Lamb-665429450.ogg',
        ...CCBY3, usedIn: "Texas Hold'em, Arcade", note: 'Trimmed and normalized.' },
      { what: '"KazooA"', by: 'NoiseCollector (Wikimedia Commons)', url: 'https://commons.wikimedia.org/wiki/File:NoiseCollector_KazooA.wav',
        ...CCBY3, usedIn: "Texas Hold'em", note: 'Trimmed and normalized.' },
    ],
  },
]
