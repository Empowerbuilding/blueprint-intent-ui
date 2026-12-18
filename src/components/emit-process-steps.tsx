// The process of a contract, as it runs since Mitch's ruling of 17 December 2026 (follow Michael's workflow):
//   1. Board          every room reviewed
//   2. Canvas review  each room that needs 2D is drawn and approved on the Designer Canvas, BEFORE the lock
//   3. Lock & Emit    the contract is written and handed to Blueprint
//   4. Build          runs through from the lock; no room is approved inside the run
// Shown on the Lock & Emit page, above the package. It says how many rooms are approved and how many wait, and
// names each waiting room with a link to the project's Designer Canvas. The numbers come from the same check the
// server refuses on (src/lib/emit-approval-check.ts), so the page and the refusal cannot say different things.
// (C4, 18 December 2026) A room waits until its own sheet is approved ON THE CANVAS; an agreement on the board alone is not
// enough. Each waiting room says why it waits, and a saved canvas state that could not be looked at is said as an error.
// No state, no effect, plain links: it renders on the server and in the app's own tests.

import { canvasPath, waitingLabel, type ApprovalCheck } from '@/lib/emit-approval-check'

export type EmitProcessStepsProps = {
  projectId: string
  processTitle: string
  approval: ApprovalCheck
  board: { total: number; unreviewed: number }
  /** emittedVersion 0 = never emitted; holdsBoard = the last emission holds exactly what the board holds now */
  lock: { emittedVersion: number; holdsBoard: boolean }
}

/** the project's Designer Canvas, opened for a room (the canvas page reads no query yet: the link lands on the project's canvas) */
export const canvasHref = (projectId: string, roomCode: string) => canvasPath(projectId, roomCode)

export function EmitProcessSteps({ projectId, processTitle, approval, board, lock }: EmitProcessStepsProps) {
  const boardDone = board.unreviewed === 0 && board.total > 0
  const locked = lock.emittedVersion > 0 && lock.holdsBoard
  const done = [boardDone, approval.ready, locked, false]
  const now = done.findIndex((d) => !d)
  const waiting = approval.waiting.length
  const steps = [
    { label: 'Board', detail: boardDone ? 'every room reviewed' : board.total === 0 ? 'no rooms yet' : board.unreviewed + ' room' + (board.unreviewed === 1 ? '' : 's') + ' not reviewed' },
    {
      label: 'Canvas review',
      detail: approval.asked ? approval.approved + ' of ' + approval.needed + ' approved' + (waiting ? ', ' + waiting + ' waiting' : '') : 'not asked for ' + processTitle,
    },
    {
      label: 'Lock & Emit',
      detail: locked ? 'v' + lock.emittedVersion + ' holds this board' : lock.emittedVersion > 0 ? 'v' + lock.emittedVersion + ' emitted, the board has changed since' : 'not locked yet',
    },
    { label: 'Build', detail: 'runs through from the lock, no approval inside the run' },
  ]
  return (
    <section className="space-y-3" data-process-steps>
      <h2 className="section-title">How this contract runs</h2>
      <div className="card p-4 space-y-3">
        <ol className="flex flex-wrap items-stretch gap-2 text-xs">
          {steps.map((s, i) => (
            <li key={s.label} className="flex items-center gap-2">
              <span
                data-step={done[i] ? 'done' : i === now ? 'now' : 'later'}
                className={
                  'rounded-lg border px-3 py-2 ' +
                  (done[i] ? 'border-emerald-900/60 text-emerald-300' : i === now ? 'border-amber-800/70 text-amber-200' : 'border-bh-border text-slate-400')
                }
              >
                <span className="font-medium">
                  {i + 1}. {s.label}
                </span>
                <span className="block text-[11px] opacity-80">{s.detail}</span>
              </span>
              {i < steps.length - 1 && <span className="text-slate-600">→</span>}
            </li>
          ))}
        </ol>
        {!approval.asked ? (
          <div className="text-xs text-slate-500" data-approval-not-asked>
            Canvas approval is not asked before this lock: {approval.why}.
          </div>
        ) : waiting > 0 ? (
          <div className="text-sm text-amber-200 space-y-1" data-approval-waiting>
            <div className="font-medium">
              {waiting === 1 ? '1 room that needs 2D drawings is' : waiting + ' rooms that need 2D drawings are'} waiting for approval on the Designer Canvas ({approval.approved} of{' '}
              {approval.needed} approved). Lock &amp; Emit stays off until {waiting === 1 ? 'it is' : 'they are'} approved:
            </div>
            {approval.problem && (
              <div className="text-sm text-red-300" data-approval-not-looked>
                {approval.problem} This is an error, not a pass: Lock &amp; Emit stays off.
              </div>
            )}
            <ul className="space-y-0.5">
              {approval.waiting.map((w) => (
                <li key={w.section_code} data-waiting-reason={w.reason}>
                  <a href={canvasHref(projectId, w.section_code)} className="underline decoration-amber-700 hover:text-amber-100">
                    {waitingLabel(w)}
                  </a>
                </li>
              ))}
            </ul>
            <div className="text-xs text-amber-400/80">
              Open the room on the canvas, settle its sheet, press ✓ Approve (that also saves the canvas state this check reads). An agreement on the board alone is not enough: each room needs its
              own sheet approved on the canvas. A room that gets no 2D drawings: say &quot;no 2D&quot; on its room card, and it is not asked.
            </div>
          </div>
        ) : (
          <div className="text-sm text-emerald-300" data-approval-ready>
            ✓{' '}
            {approval.needed === 0
              ? 'No room of this contract needs 2D drawings.'
              : approval.needed === 1
                ? 'The 1 room that needs 2D drawings is approved on the Designer Canvas.'
                : 'All ' + approval.needed + ' rooms that need 2D drawings are approved on the Designer Canvas.'}
          </div>
        )}
      </div>
    </section>
  )
}
