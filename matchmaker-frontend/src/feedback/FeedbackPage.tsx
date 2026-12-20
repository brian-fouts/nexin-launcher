import { IdentityBadge } from '../v2/Identity'
import FeedbackForm from './FeedbackForm'
import FeedbackQueue from './FeedbackQueue'

/** Menu > Feedback: platform feedback about Nexin itself (docs/matchmaker-spec.md §12), then the queue of feedback
 *  not done yet (feedback d63a2560). */
export default function FeedbackPage() {
  return (
    <div className="v2-page">
      <div className="v2-row">
        <h1 style={{ margin: 0 }}>Feedback</h1>
        <IdentityBadge />
      </div>
      <p className="v2-muted">Ideas, problems, wishes: we read every one. Feedback on one game? Use the button on its page.</p>
      <FeedbackForm kind="platform" />
      <FeedbackQueue />
    </div>
  )
}
