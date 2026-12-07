// What the lobby shows for a game: pitch, controls, and why it's fun. Each game's frontend has its own (src/info.ts).
export interface GameInfo {
  slug: string;
  name: string;
  tagline: string;
  controls: string[];
  fun: string;
  accent: string;
}
