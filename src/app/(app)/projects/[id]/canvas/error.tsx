'use client'

// Project Canvas error boundary — same contract as /canvas/error.tsx,
// scoped to the project-scoped route.

import { useEffect } from 'react'
import Link from 'next/link'

export default function ProjectCanvasError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error('[project-canvas] render error:', error)
  }, [error])

  return (
    <div className="app-container py-10">
      <div className="rounded-xl border border-bh-border bg-bh-card p-8 max-w-xl">
        <h1 className="text-lg font-semibold text-white mb-2">Canvas hit an unexpected error</h1>
        <p className="text-sm text-slate-400 leading-relaxed">
          The studio tab failed to render for this project. This is a bug, not your session — the
          rest of the app is unaffected. Try again below; if it keeps happening, say so in the
          portal (barnhaus-codie-intent-app) and Codie will fix it.
        </p>
        {error.digest && (
          <p className="mt-3 font-mono text-[10px] text-slate-600">digest: {error.digest}</p>
        )}
        <div className="mt-5 flex gap-2">
          <button className="btn-primary" onClick={reset}>
            Try again
          </button>
          <Link className="btn-secondary" href="/projects">
            Back to Projects
          </Link>
        </div>
      </div>
    </div>
  )
}
