/** Shown while the launcher lobby's players arrive (at most ~10 s; docs/matchmaker-spec.md §13). A loading state:
 *  static, no seats to pick, no buttons, no Start, no Invite. The table and its seats were settled in the lobby. */
export function Starting() {
  return (
    <div className="starting" role="status">
      <img className="starting-logo" src="/nexin-logo.png" alt="Nexin" />
      <h1>Texas Hold'em</h1>
      <p className="muted">Starting…</p>
    </div>
  );
}
