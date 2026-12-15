'use client'

import { useEffect, useState } from 'react'

// The red notice for a server action that could not save. The cookie it came from is cleared as soon as the
// notice is shown, and once more for each failure in a row, so it is not shown again on a refresh, and not
// after a later save that worked.
// "Dismiss" hides the box through the component's state, so the box stays React's and a failure that follows
// is drawn. Each failure gets a banner of its own (action-notice.tsx), so one that was dismissed does not
// hide the next.
export function ActionNoticeBanner({ cookie, what, reason }: { cookie: string; what: string; reason: string }) {
  const [dismissed, setDismissed] = useState(false)

  // It depends on the failure itself, not only on the cookie's name: two failures in a row have the same name.
  useEffect(() => {
    document.cookie = cookie + '=; max-age=0; path=/'
  }, [cookie, what, reason])

  if (dismissed) return null

  return (
    <div role="alert" data-action-error className="bg-red-950/50 border border-red-900 rounded-xl p-4 text-sm text-red-300">
      <div className="font-semibold">{what} was not saved.</div>
      <div className="mt-1">{reason}</div>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        className="mt-2 text-xs underline underline-offset-2 text-red-200/80 hover:text-red-100"
      >
        Dismiss
      </button>
    </div>
  )
}
