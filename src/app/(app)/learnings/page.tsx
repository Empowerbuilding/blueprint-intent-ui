export const dynamic = 'force-dynamic'

import { createClient } from '@/lib/supabase/server'
import { compileDomain, } from '@/app/learnings-actions'
import { DOMAIN_DOC_SIZE_ALARM, DOMAINS, domainOfLesson, learningsSlug, type LedgerLesson, type LessonDomain } from '@/lib/learnings'
import { PageHeader } from '@/components/page-header'

// LEARNINGS (round 4, Tony-corrected): the ledger — intent_lessons, 870 rows, live
// auto-learn — is the single capture store. This card is the CURATION surface:
// lessons grouped by domain (membership = what the compile includes, confirmed here),
// the compiled learnings-<domain> docs with versions, the size alarm that flags when
// a domain needs graduation, and the compile action. Everything visual, nothing blackbox.

export default async function LearningsPage() {
  const supabase = await createClient()
  const [{ data: rows }, { data: docs }] = await Promise.all([
    supabase
      .from('intent_lessons')
      .select('id, kind, title, what_happened, accepted_rule, proposed_rule, project_name, source, source_ref, accepted_at, created_at')
      .eq('status', 'accepted')
      .order('created_at', { ascending: false }),
    supabase.from('intent_standards').select('slug, title, version, updated_at, content').in('slug', DOMAINS.map(learningsSlug)).eq('active', true),
  ])
  const lessons = (rows || []) as LedgerLesson[]
  const docBySlug = new Map(
    (((docs || []) as { slug: string; version: number; updated_at: string; content?: string | null }[]).map((d) => [
      d.slug,
      { slug: d.slug, version: d.version, updated_at: d.updated_at, size: (d.content || '').length },
    ]))
  )

  const byDomain = new Map<LessonDomain, LedgerLesson[]>()
  for (const l of lessons) {
    const d = domainOfLesson(l)
    byDomain.set(d, [...(byDomain.get(d) || []), l])
  }

  return (
    <main>
      <PageHeader back="/canvas" backLabel="Canvas" eyebrow="Lessons ledger" title="Learnings">
        <span className="text-xs text-slate-400">{lessons.length} accepted lessons · auto-learned live, vetoed here · compiled into the cards&apos; domain layer</span>
      </PageHeader>

      <div className="app-container py-8 space-y-6">
        {DOMAINS.map((domain) => {
          const mine = byDomain.get(domain) || []
          const doc = docBySlug.get(learningsSlug(domain))
          const size = doc?.size || 0
          const alarm = size > DOMAIN_DOC_SIZE_ALARM
          return (
            <section key={domain} className="card p-5 space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 className="section-title">{domain === 'interiors' ? 'Interior workers' : domain === 'exterior' ? 'Exterior workers' : domain === 'site' ? 'Site' : 'Global — every worker'}</h2>
                <span className="text-[11px] text-slate-400">
                  {mine.length} lesson{mine.length === 1 ? '' : 's'} ·{' '}
                  {doc ? (
                    <>
                      compiled <span className="text-gold-light/80">{learningsSlug(domain)} v{doc.version}</span> · {(size / 1000).toFixed(1)}KB · {new Date(String(doc.updated_at)).toISOString().slice(0, 10)}
                    </>
                  ) : (
                    'not compiled yet'
                  )}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <form action={compileDomain}>
                  <input type="hidden" name="domain" value={domain} />
                  <button className="btn-secondary-sm">{doc ? 'Recompile from the ledger' : 'Compile the domain doc'}</button>
                </form>
                <span className="text-[11px] text-slate-400">
                  Compiles {mine.length} accepted lesson{mine.length === 1 ? '' : 's'} verbatim into {learningsSlug(domain)} (versioned, pin-able) — the domain layer of every interior
                  {domain === 'global' ? '' : ' ' + domain} worker&apos;s pack. Mid-run learns feed the NEXT compile + re-emit.
                </span>
                {alarm && (
                  <span className="text-[11px] text-amber-400">
                    ⚠ over the size alarm ({(DOMAIN_DOC_SIZE_ALARM / 1000).toFixed(0)}KB) — graduation needed: promote mature lessons into their standard files
                  </span>
                )}
              </div>
              <ul className="divide-y divide-bh-border max-h-72 overflow-y-auto">
                {mine.slice(0, 60).map((l) => (
                  <li key={l.id} className="py-2 text-sm space-y-0.5">
                    <div className="text-slate-200 font-medium">{l.title || 'Untitled lesson'}</div>
                    {l.what_happened && <div className="text-xs text-slate-400">{l.what_happened}</div>}
                    {(l.accepted_rule || l.proposed_rule) && (
                      <div className="text-xs text-slate-400">
                        <span className="text-slate-400">Rule:</span> {l.accepted_rule || l.proposed_rule}
                      </div>
                    )}
                    <div className="text-[11px] text-slate-400">
                      {[l.source, l.source_ref, l.project_name, l.kind].filter(Boolean).join(' · ')}
                    </div>
                  </li>
                ))}
                {mine.length > 60 && <li className="py-2 text-xs text-slate-400">…and {mine.length - 60} more (compile to see them in the doc)</li>}
                {mine.length === 0 && <li className="py-2 text-xs text-slate-400">No accepted lessons in this domain yet.</li>}
              </ul>
            </section>
          )
        })}

        <p className="text-[11px] text-slate-400">
          The ledger (intent_lessons) is the single capture store — auto-learned live via /api/lessons with full provenance, vetoed (retired) here or by an
          approver. The compiled docs are projections: versioned, pin-able, and the compile is what a card&apos;s domain layer attaches. Graduation
          (promote a mature lesson into its real standard file, then retire the row) keeps the docs bounded — promote-first always, so a failed
          retire leaves a visible duplicate instead of a lost lesson.
        </p>
      </div>
    </main>
  )
}
