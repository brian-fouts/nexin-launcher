// The review note on the art pages (owner 2026-12-19: "bullet point lists of small things", for humans): one plain
// bullet per thing that changed, in the side list under the item's name (never over the view).

/** The title line's tooltip: the bullets on one line. */
export function reviewTip(review: string[] | undefined, prefix = 'For review: '): string | undefined {
  return review?.length ? prefix + review.join(' · ') : undefined
}

/** The bulleted note under an item in the side list. */
export function ReviewNote({ review }: { review?: string[] }) {
  if (!review?.length) return null
  return (
    <ul className="mng-review">
      {review.map((b) => <li key={b}>{b}</li>)}
    </ul>
  )
}
