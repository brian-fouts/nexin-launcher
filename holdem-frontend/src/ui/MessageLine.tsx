// Hold'em's message line (owner 2026-12-13: "nothing will obscure the play area unless it can't fit on the hud"): the
// errors, notices and the fatal line that floated over the table as .toast now sit in one fixed slot in the top bar.
// One line, ellipsized, never changes the bar's size. Text goes in as React children (escaped, S1); the kind is one of
// three class names (S2). The fatal line keeps its "Back to the launcher" link, clickable, in the bar.
import { memo } from "react";
import { LAUNCHER_URL } from "../net/protocol";
import { safeColor, type Reaction } from "../game/reactions";

export type MsgKind = "normal" | "warn" | "info";
/** `reactions`: the emotes and teases waiting to show, each "name: icon label" in the sender's colour. */
export interface Message { text: string; kind: MsgKind; link: boolean; dismiss: boolean; reactions?: Reaction[] }

/** What the line shows (H2): the fatal line first (with the launcher link), then the idle warning, then an error, then why a queued action
 *  was cleared (kept at least 3 s, an emote never replaces it), then the newest emote or tease, then a notice. */
export function pickMessage(s: { fatal: string | null; error: string | null; notice: string | null;
  note?: { text: string } | null; reactions?: Reaction[]; idle?: string | null }): Message {
  if (s.fatal) return { text: s.fatal, kind: "warn", link: true, dismiss: false };
  if (s.idle) return { text: s.idle, kind: "warn", link: false, dismiss: false };
  if (s.error) return { text: s.error, kind: "warn", link: false, dismiss: false };
  if (s.note?.text) return { text: s.note.text, kind: "info", link: false, dismiss: false };
  if (s.reactions?.length) return { text: "", kind: "normal", link: false, dismiss: false, reactions: s.reactions };
  if (s.notice) return { text: s.notice, kind: "info", link: false, dismiss: true };
  return { text: "", kind: "normal", link: false, dismiss: false };
}

/** S2: only the three kinds reach the DOM, as a class. */
export const msgKind = (k: unknown): MsgKind => (k === "warn" || k === "info" ? k : "normal");

export const renders = { messageLine: 0 }; // HQ8 render-counter test

/** One line, newest sender first (a sender's burst updates their entry in place); the end is cut with an ellipsis. */
const reactionText = (r: Reaction) => `${r.icon} ${r.label}`;

export const MessageLine = memo(function MessageLine({ text, kind, link, onDismiss, reactions }: {
  text: string; kind: string; link: boolean; onDismiss?: () => void; reactions?: Reaction[];
}) {
  renders.messageLine++;
  const rs = reactions?.length ? [...reactions].reverse() : null;
  const title = rs ? rs.map((r) => `${r.from}: ${reactionText(r)}`).join(" · ") : text;
  return (
    <div className={`msg-line ${msgKind(kind)}${onDismiss ? " dismiss" : ""}`} title={title} onClick={onDismiss} role="status" aria-live="polite">
      {rs ? <span className="msg-text msg-reacts">{rs.map((r) => (
        <span key={r.from} className="msg-react"><span className="msg-name" style={{ color: safeColor(r.color) }}>{r.from}</span>: {reactionText(r)}</span>))}</span>
        : <span className="msg-text">{text}</span>}
      {link && <a className="msg-link" href={LAUNCHER_URL} onClick={(e) => e.stopPropagation()}>Back to the launcher</a>}
    </div>
  );
});
