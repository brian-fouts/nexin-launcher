// Art URLs that change when the art changes (live check of level art step 3, 2026-12-11: CloudFront and browsers kept
// serving the old /art/textures/flintlock/* for up to an hour after the art image was regraded, and CloudFront's cache
// policy ignores query strings). The build hashes the contents of public/art (the private art image) and
// public/art-textures into ART_VER (vite.config.ts `__ART_VER__`), and every /art/... and /art-textures/... URL is
// requested as /art/_v/<ART_VER>/... ; nginx.conf maps that back to the same file. Dev server and tests: no version.
declare const __ART_VER__: string | undefined;

export const ART_VER: string = typeof __ART_VER__ === "string" ? __ART_VER__ : "";

const ART_PATH = /^(\w+:\/\/[^/]+)?\/(art|art-textures)\/(?!_v\/)/;

/** `url` with the art version in its path, if it is an /art/ or /art-textures/ URL not versioned yet (else as is). */
export function artUrl(url: string, ver: string = ART_VER): string {
  if (!ver) return url;
  return url.replace(ART_PATH, (_m, origin: string | undefined, dir: string) => `${origin ?? ""}/${dir}/_v/${ver}/`);
}
