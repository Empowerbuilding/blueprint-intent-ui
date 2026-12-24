export const dynamic = 'force-dynamic'

import { createClient } from '@/lib/supabase/server'
import { PageHeader } from '@/components/page-header'
import { notFound } from 'next/navigation'

// LIBRARY (round 3, item 5) — the component library, readable in the app
// so component pulls can be pre-planned from what actually exists (H: families,
// the Details.rvt kit). Renders the library standards docs; content stays
// versioned in intent_standards and is pushed by Blueprint.

const LIBRARY_SLUGS = ['library-index', 'component-library'] as const

export default async function LibraryPage() {
  const supabase = await createClient()
  const { data: docs } = await supabase
    .from('intent_standards')
    .select('slug, title, version, updated_at, content')
    .in('slug', [...LIBRARY_SLUGS])
    .eq('active', true)
    .order('slug')
  if (!docs || docs.length === 0) notFound()

  return (
    <main>
      <PageHeader back="/canvas" backLabel="Canvas" eyebrow="Reference" title="Component library">
        <span className="text-xs text-slate-500">
          what exists to pull from — pre-plan component pulls here before the cards run
        </span>
      </PageHeader>
      <div className="app-container py-8 space-y-6">
        {docs.map((d) => (
          <section key={d.slug} className="card p-5 space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 className="section-title">{d.title}</h2>
              <span className="text-[11px] text-slate-500">
                v{d.version} · updated {d.updated_at ? new Date(String(d.updated_at)).toISOString().slice(0, 10) : '—'} ·{' '}
                <span className="font-mono">{d.slug}</span>
              </span>
            </div>
            <pre className="text-xs text-slate-300 whitespace-pre-wrap break-words max-h-[70vh] overflow-y-auto bg-bh-card/40 rounded-lg p-4 border border-bh-border/50">
              {String(d.content || '')}
            </pre>
          </section>
        ))}
        <p className="text-[11px] text-slate-500">
          The library is versioned with every learnings update — the cards&apos; context packs always resolve the live version, and
          runners can pin an exact one via <span className="font-mono">/api/standards?slug&amp;version</span>.
        </p>
      </div>
    </main>
  )
}
