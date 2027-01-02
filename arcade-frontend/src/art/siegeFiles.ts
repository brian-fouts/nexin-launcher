// Nexin Siege's own downloads (its code, soldier, rifle, textures, map, sounds). Only a match of it fetches them: vite.config.ts
// leaves them out of /preload.json, which every player of every game downloads ahead, and audio.ts never lists them.
/** A file of the built site ("art/siege/soldier.glb") that only Nexin Siege uses. */
export const isSiegeFile = (path: string): boolean => /^\/?((art|art-textures)\/(_v\/[^/]+\/)?siege|models\/siege|siege)\/|^\/?sfx\/n[sb]_|^\/?assets\/siege(Dig)?-/.test(path);
