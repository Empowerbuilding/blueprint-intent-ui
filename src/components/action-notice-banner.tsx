'use client'

import { useEffect } from 'react'

// The red notice for a server action that could not save. The cookie it came from is cleared as soon as
// the notice is shown, so it is not shown again on a refresh, and not after a later save that worked.
// "Dismiss" only takes the box down.
export function ActionNoticeBanner({ cookie, what, reason }: { cookie: string; what: string; reason: string }) {
  useEffect(() => {
    document.cookie = cookie + '=; max-age=0; path=/'
  }, [cookie])

  return (
    <div role="alert" data-action-error className="bg-red-950/50 border border-red-900 rounded-xl p-4 text-sm text-red-300">
      <div className="font-semibold">{what} was not saved.</div>
      <div className="mt-1">{reason}</div>
      <button
        type="button"
        onClick={() => {
          const box = document.querySelector('[data-action-error]')
          if (box) box.remove()
        }}
        className="mt-2 text-xs underline underline-offset-2 text-red-200/80 hover:text-red-100"
      >
        Dismiss
      </button>
    </div>
  )
}
