# How-to-play synopsis + phone layout (CTO requirements)

Plan: `docs/matchmaker-spec.md` §14 (owner 2026-12-13). Scope: matchmaker-frontend only (`src/v2/synopsis.ts`,
`GamesPage.tsx`, `GamePage.tsx`, `index.css`, `App.tsx`). No backend, API, DB or pod-resource change.

Facts checked (origin/main 37c95d6d): the sidebar (`<aside>`, width 256, padding 2rem 1rem, column flex), its
wrapper (`display:flex`) and `<main>` (padding 2.5rem) are styled **inline** in `App.tsx`; a CSS media query cannot
override inline styles without `!important`. Header padding is `1rem 2rem` (inline); the user menu dropdown is
absolute, 176 px, right-aligned. `listingArt.ts` already has the own-key lookup (`own()`) to reuse.

## Security / text safety
- **S1 Static text only.** Synopses come from the `synopsis.ts` constant, rendered as React text children. No
  `dangerouslySetInnerHTML`, no markdown/HTML parsing, no text from API data. Test: grep-style test that
  `synopsis.ts`/`GamesPage.tsx`/`GamePage.tsx` contain no `dangerouslySetInnerHTML`.
- **S2 Own-key lookup.** `synopsis(name)` uses `Object.prototype.hasOwnProperty` (reuse `own` from `listingArt.ts`,
  export it rather than copy). `constructor`, `__proto__`, `toString` -> undefined. Test covers all three.
- **S3 Hostile game names.** A game name like `<img src=x onerror=alert(1)>` renders as literal text and gets no
  synopsis (test in `GamesPage.test.tsx`, already in the plan).

## Bundle / runtime
- **B1** No new dependencies. `synopsis.ts` <= 3 KB raw; JS bundle grows <= 2 KB gzip (compare `vite build` output
  before/after in the step report).
- **B2** No extra requests, effects or state: the lookup is a pure synchronous map read during render.

## Layout / CLS
- **L1 No shift on poll or load.** The synopsis renders in the same render as its card (synchronous map), so the
  3 s poll adds no layout shift; the `<p>` node is reused across polls (test in plan). Picture slot stays reserved.
- **L2 Never clipped.** No `line-clamp`, `text-overflow`, `overflow:hidden` or fixed height on `.v2-synopsis` or
  its card; `overflow-wrap: anywhere` is allowed. Test: `index.css` `.v2-synopsis` rule has none of these.
- **L3 Phone layout must actually win (risky design, see change 1).** At <= 640 px the wrapper stacks
  (column), the sidebar becomes a wrapping row of the same links above main with no fixed width and no right border
  gradient overflow, `<main>` padding 1rem, header padding <= 1rem horizontally. Desktop (> 640 px) computed
  styles unchanged: sidebar 256 px, main padding 2.5rem, header 1rem 2rem.
- **L4 No horizontal overflow** at 360 and 390 px on `/` and `/games/<id>`, menu open and closed:
  `document.documentElement.scrollWidth <= clientWidth` (verifier, real browser; jsdom can't evaluate media queries).
- **L5 Tap targets.** Phone-row nav links >= 40 px tall (padding, not font size), all links on at most 3 rows at 360 px.

## Changes for the planner
1. Step 3: `App.tsx` must **move** the layout styles (wrapper `display/flex-direction`, aside `width/padding/
   flex-direction/border`, main `padding`, header `padding`) from inline `style` into classes in `index.css`
   (e.g. `.nexin-shell`, `.nexin-sidebar`, `.nexin-main`, `.nexin-header`). Adding class names alone does nothing
   against inline styles. Test: those elements carry the classes and their `style` attribute has no `width`,
   `padding` or `flexDirection` keys (replaces the weak "index.css contains 640px" string test, or add to it).
2. Step 3 Done means: add L4 (scrollWidth check at 360/390 on `/` and `/games/<id>`, user menu open) and the
   desktop-unchanged check at 1280 px (sidebar 256 px wide, left of main).
3. Step 2: export and reuse `own()` from `listingArt.ts` (S2); add the no-`dangerouslySetInnerHTML` test (S1)
   and the `.v2-synopsis` no-clamp test (L2).
4. Step 2/3 report: bundle size before/after (B1).
