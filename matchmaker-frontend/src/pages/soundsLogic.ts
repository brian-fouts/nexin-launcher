// The Sounds page's catalogue (docs/matchmaker-spec.md §16, docs/tech/sounds-page.md): every sound file a game ships,
// grouped by game, with its use, source and review state. The data lives in sounds.json (C4: node's
// scripts/tests/test_sounds_catalog.mjs reads it with no build and checks it against the files, hashes and credits);
// this module adds the types and pure helpers. No mp3 is imported (B2): the page plays the game hosts' own files.
import { artItem, type ArtRef } from '../feedback/artRef'
import data from './sounds.json'

export type SoundHost = 'arcade' | 'towerdefense' | 'holdem'

export type Sound = {
  /** `<host>.<file>`, unique (several file names exist on more than one host) */
  id: string
  /** file name in the host's public/sfx, without `.mp3` */
  file: string
  host: SoundHost
  /** every game whose code plays it; empty = shipped but played by no game */
  games: string[]
  name: string
  usedFor: string
  /** source and licence */
  source: string
  /** first 8 hex of the file's sha256 (S6: a replaced file is heard on the next play) */
  hash: string
  /** waiting for the owner's OK: one plain bullet per thing to listen for (same as the Menagerie/Effects) */
  review?: string[]
  /** marked "To be replaced", with the reason in plain words */
  replace?: string
}

export const SOUNDS: Sound[] = data.sounds as Sound[]
/** Every game, sounds or not (Checkers has none), in page order. */
export const GAMES: string[] = data.games
/** The group for sounds no game plays (listed anyway: they ship). */
export const UNUSED_GROUP = 'Not played by any game'

/** The fixed game hosts (X2: a sound URL's host never comes from the query or the data). Ports: each frontend's
 *  vite dev server (S5: `gameOrigin` falls back to the arcade's 5300 for every game). */
export const SOUND_HOSTS: Record<SoundHost, { sub: string; devPort: number }> = {
  arcade: { sub: 'arcade', devPort: 5300 },
  towerdefense: { sub: 'towerdefense', devPort: 5180 },
  holdem: { sub: 'holdem', devPort: 5200 },
}

/** Where to play a sound: the live game host next to the launcher, else the local dev server; `?v=<hash>` busts the
 *  hosts' 1 h cache when a file is replaced. */
export function soundUrl(s: Pick<Sound, 'host' | 'file' | 'hash'>, loc: { protocol: string; hostname: string }): string {
  const h = SOUND_HOSTS[s.host] ?? SOUND_HOSTS.arcade
  const path = `/sfx/${encodeURIComponent(s.file)}.mp3?v=${encodeURIComponent(s.hash)}`
  const m = /^[^.]+\.(loki-console\.com)$/.exec(loc.hostname)
  return m ? `https://${h.sub}.${m[1]}${path}` : `${loc.protocol}//${loc.hostname}:${h.devPort}${path}`
}

/** Flagged first, then to be replaced, then by name. */
export function soundOrder(a: Sound, b: Sound): number {
  const rank = (s: Sound) => (s.review?.length ? 0 : s.replace ? 1 : 2)
  return rank(a) - rank(b) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
}

/** One group per game in `games` order (a sound in several games is in each), plus the not-played group if any. */
export function groupByGame(sounds: Sound[] = SOUNDS, games: string[] = GAMES): { game: string; sounds: Sound[] }[] {
  const groups = games.map((game) => ({ game, sounds: sounds.filter((s) => s.games.includes(game)).sort(soundOrder) }))
  const unused = sounds.filter((s) => !s.games.length).sort(soundOrder)
  return unused.length ? [...groups, { game: UNUSED_GROUP, sounds: unused }] : groups
}

/** The sound a `?sound=<id>` link asks for (X1: only an id in the catalogue), or null. */
export function soundFromQuery(search: string, sounds: Sound[] = SOUNDS): Sound | null {
  const id = new URLSearchParams(search).get('sound')
  return sounds.find((s) => s.id === id) ?? null
}

/** The sounds waiting for the owner's OK. */
export const flaggedSounds = (sounds: Sound[] = SOUNDS): Sound[] => sounds.filter((s) => s.review?.length)

/** What an art feedback on a sound is about. The page id `sounds` joins ART_PAGES in step 4 (the backend accepts it). */
export const artRef = (s: Pick<Sound, 'id'>): Omit<ArtRef, 'page'> & { page: 'sounds' } => ({ page: 'sounds', item: artItem(s.id), view: '' })
