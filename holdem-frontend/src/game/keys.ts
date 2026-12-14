// Hotkeys (HQ5): F/C/R act or queue, Alt+1-9 send an emote. Nothing fires while typing (chat) or with another modifier.

type KeyLike = { key: string; code: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean;
  target: EventTarget | null };

/** True when focus is in a typing field: the chat input, a textarea, a select or an editable element. */
export function isTyping(target: EventTarget | null): boolean {
  const el = target as { tagName?: string; isContentEditable?: boolean } | null;
  if (!el || typeof el.tagName !== "string") return false;
  return /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable === true;
}

/** F, C or R with no modifier, outside typing fields. */
export function actionKey(e: KeyLike): "f" | "c" | "r" | null {
  if (isTyping(e.target) || e.altKey || e.ctrlKey || e.metaKey) return null;
  const k = e.key.toLowerCase();
  return k === "f" || k === "c" || k === "r" ? k : null;
}

/** Alt+1-9 (and only Alt), outside typing fields: the emote number 1-9. */
export function emoteKey(e: KeyLike): number | null {
  if (isTyping(e.target) || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return null;
  return /^Digit[1-9]$/.test(e.code) ? Number(e.code.slice(5)) : null;
}
