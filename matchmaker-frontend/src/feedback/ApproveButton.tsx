// "Approve" beside a flagged art item or sound (owner 2026-12-20: "if the asset is in review mode there should be an
// approve button"). Shown to every visitor while the item is flagged: the site has no authentication, "anyone can hit
// any button", so a press only records a note, "<name> approved this", like a feedback entry. It clears nothing: the
// owner picks which approvals to accept in session (scripts/feedback.sh approvals), and only then is the flag removed
// on main. So after a press the button says "noted", never that the flag is gone. Sits in the name line or the
// sound's panel, never over the view.
import { QueryClientContext, useMutation } from '@tanstack/react-query'
import { useContext } from 'react'
import { ApiError, v2 } from '../v2/api'
import { artItem, type ArtPage } from './artRef'

type Props = { page: ArtPage; item: string; flagged: boolean }

/** What a failed press says: no name yet (401), too many presses (429), anything else. */
export function approveError(e: unknown): string {
  if (e instanceof ApiError && e.status === 401) return 'Pick a name in Feedback first'
  if (e instanceof ApiError && e.status === 429) return 'Too many, try again in a minute'
  return 'Could not send'
}

/** Nothing for an unflagged item, nor outside the app's query client (a page rendered bare in a unit test). */
export default function ApproveButton(props: Props) {
  const client = useContext(QueryClientContext)
  if (!props.flagged || !client) return null
  return <Approve {...props} />
}

function Approve({ page, item }: Props) {
  const id = artItem(item)
  const send = useMutation({ mutationFn: (key: string) => v2.approve(page, key) })
  const mine = send.variables === id // the press was for the item showing now (pages swap items in place)
  const done = mine && send.isSuccess
  return (
    <span className="mng-approve-wrap">
      <button type="button" className={'mng-approve' + (done ? ' done' : '')} data-testid="approve"
        disabled={done || (mine && send.isPending)}
        title={done ? 'Noted for the owner to review. The Review flag stays until the owner accepts it.'
          : 'Approve: sends the owner a note that you approve this'}
        onClick={() => send.mutate(id)}>
        {done ? '✓ Approved — noted' : 'Approve'}
      </button>
      {mine && send.isError && <small className="mng-approve-err" role="status">{approveError(send.error)}</small>}
    </span>
  )
}
