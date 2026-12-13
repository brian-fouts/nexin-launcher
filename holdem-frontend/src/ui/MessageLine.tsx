// Hold'em's message line (owner 2026-12-13: "nothing will obscure the play area unless it can't fit on the hud"): the
// errors, notices and the fatal line that floated over the table as .toast now sit in one fixed slot in the top bar.
// One line, ellipsized, never changes the bar's size. Text goes in as React children (escaped, S1); the kind is one of
// three class names (S2). The fatal line keeps its "Back to the launcher" link, clickable, in the bar.
import { memo } from "react";
import { LAUNCHER_URL } from "../net/protocol";

export type MsgKind = "normal" | "warn" | "info";
export interface Message { text: string; kind: MsgKind; link: boolean; dismiss: boolean }

/** What the line shows: the fatal line first (with the launcher link), then an error, then a notice (click clears). */
export function pickMessage(s: { fatal: string | null; error: string | null; notice: string | null }): Message {
  if (s.fatal) return { text: s.fatal, kind: "warn", link: true, dismiss: false };
  if (s.error) return { text: s.error, kind: "warn", link: false, dismiss: false };
  if (s.notice) return { text: s.notice, kind: "info", link: false, dismiss: true };
  return { text: "", kind: "normal", link: false, dismiss: false };
}

/** S2: only the three kinds reach the DOM, as a class. */
export const msgKind = (k: unknown): MsgKind => (k === "warn" || k === "info" ? k : "normal");

export const MessageLine = memo(function MessageLine({ text, kind, link, onDismiss }: {
  text: string; kind: string; link: boolean; onDismiss?: () => void;
}) {
  return (
    <div className={`msg-line ${msgKind(kind)}${onDismiss ? " dismiss" : ""}`} title={text} onClick={onDismiss} role="status" aria-live="polite">
      <span className="msg-text">{text}</span>
      {link && <a className="msg-link" href={LAUNCHER_URL} onClick={(e) => e.stopPropagation()}>Back to the launcher</a>}
    </div>
  );
});
