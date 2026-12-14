// Sprite atlas JSONs at content-versioned URLs (live check 2026-12-14: Chonk Sticks' items.json is served with an hour's
// cache through CloudFront, whose cache policy ignores query strings, so a re-baked icon atlas showed the old icons for
// up to an hour). The atlas images already carry a content hash in their names (items-<hash>.png), but the JSON that
// names them did not. The build hashes every .json under public/sprites (paths and contents) into SPRITE_VER
// (vite.config.ts `__SPRITE_VER__`), and every /sprites/....json is requested as /sprites/_v/<SPRITE_VER>/....json;
// nginx.conf maps that back to the same file with a year's cache. Dev server and tests: no version.
declare const __SPRITE_VER__: string | undefined;

export const SPRITE_VER: string = typeof __SPRITE_VER__ === "string" ? __SPRITE_VER__ : "";

const SPRITE_JSON = /^(\w+:\/\/[^/]+)?\/sprites\/(?!_v\/)([^?#]+\.json)$/;

/** `url` with the sprite version in its path, if it is a /sprites/....json URL not versioned yet (else as is). */
export function spriteJsonUrl(url: string, ver: string = SPRITE_VER): string {
  if (!ver) return url;
  return url.replace(SPRITE_JSON, (_m, origin: string | undefined, rest: string) => `${origin ?? ""}/sprites/_v/${ver}/${rest}`);
}


/** dist/nginx-versions.conf (vite.config.ts writes it, the Dockerfile installs it): this build's real ART_VER and
 *  SPRITE_VER for nginx.conf, which serves only these hashes under /art/_v/ and /sprites/_v/. */
export const NGINX_VERSIONS = "nginx-versions.conf";
export function nginxVersions(art: string, sprite: string): string {
  if (!/^[0-9a-f]+$/.test(art) || !/^[0-9a-f]+$/.test(sprite)) throw new Error("versions must be hex hashes");
  return `set $art_ver "${art}";\nset $sprite_ver "${sprite}";\n`;
}
