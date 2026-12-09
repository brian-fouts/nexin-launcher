// The arcade server caps every connection at 30 messages a second (burst 60; arcade-backend ratelimit.py, tech X1):
// over that, messages are dropped, and a client that keeps flooding is disconnected (close code 4008). Anything a
// game sends continuously (a held mouse, held keys) stays under the cap with these gaps.

/** The server's sustained cap, in messages a second (ratelimit.py RATE). */
export const SERVER_RATE = 30;
/** Fastest a held mouse target is re-sent when it moves (25 a second, whatever the display's frame rate). */
export const TARGET_GAP_MS = 40;
/** Held input that hasn't changed is re-sent this often (20 a second). */
export const RESEND_GAP_MS = 50;

/** Send a held target now? Moved: at most every TARGET_GAP_MS; unchanged: a resend every RESEND_GAP_MS. */
export function targetDue(changed: boolean, sinceLastMs: number): boolean {
  return sinceLastMs >= (changed ? TARGET_GAP_MS : RESEND_GAP_MS);
}
