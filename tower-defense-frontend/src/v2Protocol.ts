// Matchmaker v2 protocol for Tower Defense (docs/matchmaker-spec.md §6). Pure functions, unit-tested.
export const LAUNCHER_URL: string =
  (import.meta.env?.VITE_LAUNCHER_URL as string | undefined)?.trim() || "https://matchmaker.loki-console.com/";

/** WebSocket URL for the ticket in the page URL, or null when opened without one (start from the launcher). */
export function websocketUrl(location: { protocol: string; host: string }, search: URLSearchParams): string | null {
  const ticket = search.get("ticket");
  if (!ticket) return null;
  const q = new URLSearchParams({ ticket });
  const sessionId = search.get("session_id");
  if (sessionId) q.set("session_id", sessionId);
  return `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/ws/tower-defense/?${q.toString()}`;
}

/** Only follow redirects to our own sites (Play again ticket URLs). */
export function isSafeRedirect(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && (u.hostname === "loki-console.com" || u.hostname.endsWith(".loki-console.com"));
  } catch {
    return false;
  }
}

/** The player's browser reports game over once, when lives first reach 0. */
export function shouldReportGameOver(role: string | null, lives: number, alreadyReported: boolean, result: string | null) {
  return role === "player" && lives <= 0 && !alreadyReported && !result;
}
