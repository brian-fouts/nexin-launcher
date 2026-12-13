/** Invite friends from the lobby (matchmaker spec §10 step 5, tech/sharing-links.md S8/S9): a link to the launcher's
 *  invite page for this match, handed over like the launcher's own Share (matchmaker-frontend/src/v2/share.ts). */

/** Session ids are uuid4 from the SDK; anything else hides the button (S1/S9). */
const UUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

/** The invite link, built from the launcher constant (never a query parameter), or null when the id isn't a UUID. */
export function lobbyInviteUrl(sessionId: string, launcher: string): string | null {
  return UUID.test(sessionId) ? new URL("join/" + sessionId.toLowerCase(), launcher).href : null;
}

/** The share sheet's title: a plain string, whatever the names hold (S8). */
export function inviteTitle(gameName: string, hostName: string): string {
  return hostName ? `Join ${hostName}'s ${gameName} game on Nexin` : `Join my ${gameName} game on Nexin`;
}

/** shared: share sheet done · cancelled: user closed it · copied: on the clipboard · manual: show the link to copy. */
export type ShareResult = "shared" | "cancelled" | "copied" | "manual";

/** Phones and tablets (coarse pointer) get the OS share sheet. Desktop Chrome/Edge/Safari have navigator.share too,
 *  but there Share copies the link instead (matchmaker spec §10). */
export function isTouchDevice(): boolean {
  try {
    return typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  } catch {
    return false;
  }
}

/** Web Share API on touch devices that have it, else the clipboard, else the caller shows a copy box.
 *  Cancelling the share sheet is not an error. */
export async function shareLink(url: string, title: string, nav: any = typeof navigator === "undefined" ? undefined : navigator, touch: boolean = isTouchDevice()): Promise<ShareResult> {
  if (touch && nav && typeof nav.share === "function") {
    try { await nav.share({ title, url }); return "shared"; }
    catch (e) { if ((e as { name?: string })?.name === "AbortError") return "cancelled"; }
  }
  if (nav?.clipboard && typeof nav.clipboard.writeText === "function") {
    try { await nav.clipboard.writeText(url); return "copied"; } catch { /* blocked: the copy box */ }
  }
  return "manual";
}

/** The "Invite friends" control: a button, "Link copied" for 2 s, or a read-only link box. Built once and moved into
 *  each lobby render, so its state survives lobby updates. Text only (textContent / value), never HTML. */
export function inviteControl(doc: Document, url: string, title: () => string, nav?: any): HTMLElement {
  const wrap = doc.createElement("span");
  wrap.className = "invite";
  const btn = doc.createElement("button");
  btn.className = "btn ghost";
  btn.textContent = "Invite friends";
  const note = doc.createElement("span");
  note.className = "invite-note";
  const box = doc.createElement("input");
  box.className = "invite-box";
  box.readOnly = true;
  box.value = url;
  box.hidden = true;
  box.onfocus = () => box.select();
  let timer: ReturnType<typeof setTimeout> | undefined;
  btn.onclick = async () => {
    const r = await shareLink(url, title(), nav);
    clearTimeout(timer);
    note.textContent = r === "copied" ? "Link copied" : "";
    box.hidden = r !== "manual";
    if (r === "copied") timer = setTimeout(() => { note.textContent = ""; }, 2000);
    if (r === "manual") box.focus();
  };
  wrap.append(btn, note, box);
  return wrap;
}
