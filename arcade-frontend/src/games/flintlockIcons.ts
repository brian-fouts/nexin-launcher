// Capture the Flag's pictures (plan flintlock-flags.md 2026-12-28 step 3 e2, tech CH3/CH4; the atlas is step 5's): one
// atlas, public/sprites/capture-the-flag/shop.json, fetched once for the bottom bar and both popovers. Frames may be
// wider than high (guns 160 x 112). While the atlas isn't shipped, or a frame is missing, the old glyph shows.
import { atlasImageUrl, atlasProblems, atlasUrl, hasAtlas, spriteCss, type Atlas } from "./shopLogic";
import { SPRITE_VER, spriteJsonUrl } from "../spriteVersion";

export const ICON_GAME = "capture-the-flag";
/** Every frame of the atlas, with the glyph that stands in for it. */
export const ICON_GLYPH: Readonly<Record<string, string>> = {
  musket: "🎯", blunderbuss: "💥", volley: "⚙️", mortar: "🎆", bomb: "💣", tar: "🟤", keg: "🛢️", mantlet: "🛡️", tonic: "🧪",
  jump: "🦘", supplies: "🛒", armory: "🔫",
};
/** The room for a picture on a 70 px bar tile (guns fill the width, square pictures the height). */
export const BAR_PIC = { w: 52, h: 36 } as const;

let loading: Promise<Atlas | null> | null = null;
/** The game's atlas, or null (not shipped, or not usable). One request a page; a failed one is tried again next match. */
export function loadIcons(shipped = hasAtlas(ICON_GAME)): Promise<Atlas | null> {
  if (!shipped) return Promise.resolve(null);
  return loading ??= (async () => {
    const url = atlasUrl(ICON_GAME), keys = Object.keys(ICON_GLYPH);
    try {
      const r = await fetch(spriteJsonUrl(url), SPRITE_VER ? {} : { cache: "no-cache" });
      if (!r.ok) throw new Error(`${url}: ${r.status}`);
      const a = await r.json(), bad = atlasProblems(a, keys, keys); // a missing frame only costs its own picture
      if (bad.length) throw new Error(bad.join("; "));
      return { ...a, image: atlasImageUrl(url, a.image) } as Atlas;
    } catch (e) {
      console.warn("[capture-the-flag] no pictures:", e);
      loading = null;
      return null;
    }
  })();
}

/** A bar tile's picture as markup (constant keys and our own atlas, never player text): the frame, whole and in its own
 *  shape, or the glyph. */
export function iconHtml(a: Atlas | null, key: string): string {
  const f = a?.frames[key];
  if (!a || !f) return ICON_GLYPH[key] ?? "";
  const s = spriteCss(a, f, BAR_PIC.w, BAR_PIC.h), px = (v: number) => Math.round(v * 100) / 100;
  return `<span class="ff-ic" data-icon="${key}" style="width:${px(s.w)}px;height:${px(s.h)}px;background-image:url('${a.image}');background-size:${s.size};background-position:${s.pos}"></span>`;
}
