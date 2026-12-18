// Of Fire and Fang step 9: the results screen's story, a few lines from the server's match log (fang_bots.story):
// who was caught outside, what broke, how a nest was found or burned. Text only via textContent (S2); at most 6 lines.
export type StoryDoc = Pick<Document, "createElement">;

export const STORY_MAX = 6;

/** The story lines the summary carries (strings only, trimmed, at most STORY_MAX of 160 chars). */
export function storyLines(sum: { story?: unknown } | null | undefined): string[] {
  const s = sum?.story;
  if (!Array.isArray(s)) return [];
  return s.filter((x): x is string => typeof x === "string" && x.trim() !== "").slice(0, STORY_MAX).map((x) => x.trim().slice(0, 160));
}

/** A heading and a list (null when there is no story). */
export function storyBlock(doc: StoryDoc, sum: { story?: unknown }): HTMLElement | null {
  const lines = storyLines(sum);
  if (!lines.length) return null;
  const wrap = doc.createElement("div");
  wrap.className = "summary-story";
  const h = doc.createElement("h2");
  h.textContent = "How it went";
  const ul = doc.createElement("ul");
  for (const l of lines) {
    const li = doc.createElement("li");
    li.textContent = l;
    ul.append(li);
  }
  wrap.append(h, ul);
  return wrap;
}
