'use client'

// The red notice for a server action that could not save. Dismissing it (or showing it at all) clears
// the cookie it came from, so it is not shown again on a refresh.
export function ActionNoticeBanner({ cookie, what, reason }: { cookie: string; what: string; reason: string }) {
  return (
    <div role="alert" data-action-error className="bg-red-950/50 border border-red-900 rounded-xl p-4 text-sm text-red-300">
      <div className="font-semibold">{what} was not saved.</div>
      <div className="mt-1">{reason}</div>
      <button
        type="button"
        onClick={() => {
          document.cookie = cookie + '=; max-age=0; path=/'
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
