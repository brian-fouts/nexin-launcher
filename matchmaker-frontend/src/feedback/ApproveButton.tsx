// "Approve" beside a flagged art item or sound (owner 2026-12-20: "if the asset is in review mode there should be an
// approve button"). Only for staff (identity/me says so; the server checks again, 403 for anyone else) and only while
// the item is flagged. A press records the approval; the owner's feedback flow clears the flag on main and the next
// deploy drops it from the page, so until then the button reads "Approved". Sits in the name line or the sound's
// panel, never over the view.
import { QueryClientContext, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useContext } from 'react'
import { v2 } from '../v2/api'
import { useIdentity } from '../v2/Identity'
import { artItem, type ArtPage } from './artRef'

export const APPROVALS_KEY = ['v2', 'art-approvals']

/** Whether `item` on `page` already has an approval waiting. */
export function isApproved(list: { art_page: string; art_item: string }[] | undefined, page: ArtPage, item: string): boolean {
  const id = artItem(item)
  return !!list?.some((a) => a.art_page === page && a.art_item === id)
}

type Props = { page: ArtPage; item: string; flagged: boolean }

/** Nothing for an unflagged item, nor outside the app's query client (a page rendered bare in a unit test). */
export default function ApproveButton(props: Props) {
  const client = useContext(QueryClientContext)
  if (!props.flagged || !client) return null
  return <Approve {...props} />
}

function Approve({ page, item, flagged }: Props) {
  const me = useIdentity()
  const staff = !!me.data?.staff
  const qc = useQueryClient()
  const waiting = useQuery({ queryKey: APPROVALS_KEY, queryFn: v2.approvals, enabled: staff && flagged, staleTime: 30_000 })
  const send = useMutation({
    mutationFn: () => v2.approve(page, artItem(item)),
    onSuccess: () => qc.invalidateQueries({ queryKey: APPROVALS_KEY }),
  })
  if (!flagged || !staff) return null
  const done = send.isSuccess || isApproved(waiting.data, page, item)
  return (
    <span className="mng-approve-wrap">
      <button type="button" className={'mng-approve' + (done ? ' done' : '')} data-testid="approve" disabled={done || send.isPending}
        title={done ? 'Approved: the Review flag goes with the next update' : 'Approve: clears the Review flag'}
        onClick={() => send.mutate()}>
        {done ? '✓ Approved' : 'Approve'}
      </button>
      {send.isError && <small className="mng-approve-err" role="status">Could not approve</small>}
    </span>
  )
}
