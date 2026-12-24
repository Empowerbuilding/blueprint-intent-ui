'use client'

import { useState, type ReactNode } from 'react'
import { EmitButton } from '@/components/emit-button'
import {
  BUILDING_SECTIONS_CARD,
  CUSTOM,
  D1_BUILD,
  D1_TO_D2,
  buildingSectionsLock,
  cardDisabledReason,
  describeSelection,
  isCardDisabled,
  isConceptCode,
  needsRooms,
  offersRoomMenu,
  packageMinimum,
  resolveRoomMenuSelection,
  resolveSelection,
  type ContractSelection,
} from '@/lib/contract-selection'
import { approvalReasons, type ApprovalAsked, type ApprovalCheck, type WaitingRoom } from '@/lib/emit-approval-check'
import { cardWithoutPageStandardReasons, typedContractReasons } from '@/lib/emit-refusals'
import { nothingBuiltFor, nothingBuiltReasons, readPackRecord, type PackColumns } from '@/lib/emit-pack-check'

// The package picker of Lock & Emit (2026-12-13, Michael via Blueprint; updated 2026-12-21 sheetpick4app):
// which sheet cards, builders and rooms this contract compiles. On Draft 1 to Draft 2 (d1_to_d2), both
// the House Sheet checkboxes (with MEP cards greyed out) and the Room checkboxes render side-by-side.

export type PackageCard = {
  key: string
  title: string
  sheets: string[]
  note: string
  standards: PinnedRef[]
  needsRooms?: boolean
  disabled?: boolean
  disabledReason?: string | null
}
export type PackageBuilder = { key: string; title: string; note: string; standards: PinnedRef[] }
/** a standard a card or builder pins, at the version live now. version null = not in the library */
export type PinnedRef = { slug: string; version: number | null }
export type PackageRoom = {
  section_code: string
  name: string
  review_state: string
  blocking: number
  /** Stage C: whether this room needs 2D drawings (false = no 2D needed) */
  needs_2d?: boolean | null
  /** Stage C: whether this room is approved on both the board and the saved Designer Canvas */
  canvasApproved?: boolean
  /** Stage C: waiting detail from approvalCheck when this room is not yet approved on the canvas */
  waiting?: WaitingRoom | null
  /** Stage C: typed-contract (v2) gaps belonging specifically to this room */
  v2Errors?: string[]
}
export type CanvasApprovalMeta = {
  asked: boolean
  why: ApprovalAsked['why']
  problem: string | null
  canvasPath: string
}
/** the counts behind the lock gates of a selection-driven or room-menu contract */
export type GateCounts = { houseBlocking: number; totalBlocking: number; unassignedImages: number }

type Props = {
  projectId: string
  processKey: string
  /** the emit action and the process switch: server actions, passed down as references */
  emit: (formData: FormData) => void | Promise<void>
  switchProcess: (formData: FormData) => void | Promise<void>
  /** what this process lets a person pick */
  cards: PackageCard[]
  builders: PackageBuilder[]
  /** what is ticked to start with: the pre-loaded Draft 1 core set, or the last emission's package */
  defaults: ContractSelection | null
  rooms: PackageRoom[]
  /** true while the lock gates pass for the package the page starts from */
  gatesPass: boolean
  /** given for a Draft 1 core set, Custom, or room-menu contract: the gates then follow the rooms ticked here */
  gateCounts: GateCounts | null
  /** the emission that already holds the starting package, when one does: the button then offers to lock the next version anyway */
  current: { version: number } | null
  nextVersion: number
  /** server-rendered: the lock gates of a contract that is not selection-driven */
  gates: ReactNode
  /** server-rendered: the one-press approval of the unreviewed rooms */
  quickApprove?: ReactNode
  /** server-rendered: the non-blocking notes shown under the main button */
  warnings: ReactNode
  /** server-rendered: the fixed explanation under it all */
  footer: ReactNode
  /** why the server would refuse this contract as the page stands (a process that is not live, a typed contract that cannot be built) */
  refusals?: string[]
  /** the title of the project's process, for a reason that names it */
  processTitle?: string
  /** the pack record of the project's process as the page read it (intent_processes.pack_version, pack_keys) */
  pack?: PackColumns | null
  /** Stage C: whether this process offers the room menu on Lock & Emit (processes without pure card-only package flow and with a room board) */
  roomMenu?: boolean
  /** Stage C: board kind of the process ('rooms' | 'frame') */
  board?: string | null
  /** Stage C: canvas approval metadata so the room menu updates the canvas gate and refusal live as rooms are ticked */
  canvasApproval?: CanvasApprovalMeta | null
  /** Stage C: non-room typed-contract errors (HOUSE or vocabulary gaps) */
  houseV2Errors?: string[]
}

const isHouse = (code: string) => code.toUpperCase() === 'HOUSE'
const isConcept = (code: string) => isConceptCode(code)

export function ContractPackage({
  projectId,
  processKey,
  emit,
  switchProcess,
  cards,
  builders,
  defaults,
  rooms,
  gatesPass,
  gateCounts,
  current,
  nextVersion,
  gates,
  quickApprove,
  warnings,
  footer,
  refusals: serverRefusals = [],
  processTitle,
  pack,
  roomMenu,
  board,
  canvasApproval,
  houseV2Errors,
}: Props) {
  const showRoomMenu = roomMenu ?? offersRoomMenu(processKey, board)
  const menuRooms = rooms.filter((r) => !isHouse(r.section_code))
  const houseRows = rooms.filter((r) => isHouse(r.section_code))
  const conceptRows = rooms.filter((r) => isConcept(r.section_code))
  const interiorPickerRooms = rooms.filter((r) => !isHouse(r.section_code) && !isConcept(r.section_code))

  const initialRooms = defaults ? defaults.selected_rooms : showRoomMenu ? menuRooms.map((r) => r.section_code) : []
  const initialSectionsLock = buildingSectionsLock(processKey, initialRooms, rooms)
  const initialOffKeys = new Set(
    cards
      .filter((c) =>
        c.key === BUILDING_SECTIONS_CARD && processKey === D1_TO_D2
          ? isCardDisabled(processKey, c.key) || initialSectionsLock.locked
          : Boolean(c.disabled || isCardDisabled(processKey, c.key)),
      )
      .map((c) => c.key),
  )

  const [pickedCards, setCards] = useState<string[]>(
    (defaults?.selected_sheet_cards || []).filter(
      (k) => !initialOffKeys.has(k) && !isCardDisabled(processKey, k) && !(k === BUILDING_SECTIONS_CARD && initialSectionsLock.locked),
    ),
  )
  const [pickedBuilders, setBuilders] = useState<string[]>(defaults?.selected_builders || [])
  const [pickedRooms, setRooms] = useState<string[]>(initialRooms)

  const sectionsLock = buildingSectionsLock(processKey, pickedRooms, rooms)
  const isCardOff = (c: PackageCard): boolean =>
    c.key === BUILDING_SECTIONS_CARD && processKey === D1_TO_D2
      ? isCardDisabled(processKey, c.key) || sectionsLock.locked
      : Boolean(c.disabled || isCardDisabled(processKey, c.key))
  const cardDeferredNote = (c: PackageCard): string | null =>
    c.key === BUILDING_SECTIONS_CARD && processKey === D1_TO_D2
      ? cardDisabledReason(processKey, c.key) ?? sectionsLock.reason
      : c.disabledReason ?? cardDisabledReason(processKey, c.key)
  const enabledCards = cards.filter((c) => !isCardOff(c))
  const disabledCardKeys = new Set(cards.filter(isCardOff).map((c) => c.key))
  const isKeyOff = (key: string) =>
    disabledCardKeys.has(key) || isCardDisabled(processKey, key) || (key === BUILDING_SECTIONS_CARD && sectionsLock.locked)

  const selectionDriven = processKey === D1_BUILD || processKey === CUSTOM
  const byRooms = needsRooms({ selected_sheet_cards: pickedCards, selected_builders: pickedBuilders })

  const applyRooms = (nextRooms: string[]) => {
    setRooms(nextRooms)
    if (buildingSectionsLock(processKey, nextRooms, rooms).locked && pickedCards.includes(BUILDING_SECTIONS_CARD)) {
      setCards(pickedCards.filter((k) => k !== BUILDING_SECTIONS_CARD))
    }
  }

  const toggle = (kind: 'card' | 'builder' | 'room', key: string) => {
    if (kind === 'card' && isKeyOff(key)) return
    const flip = (list: string[]) => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key])
    if (kind === 'room') {
      applyRooms(flip(pickedRooms))
      return
    }
    const nextCards = kind === 'card' ? flip(pickedCards) : pickedCards
    const nextBuilders = kind === 'builder' ? flip(pickedBuilders) : pickedBuilders
    setCards(nextCards)
    setBuilders(nextBuilders)
    // rooms only go with room-by-room work on pure card packages: unticking the last of it drops the rooms with it
    if (!showRoomMenu && !needsRooms({ selected_sheet_cards: nextCards, selected_builders: nextBuilders })) {
      setRooms(pickedRooms.filter((r) => isConcept(r)))
    }
  }

  // ---- the lock gates of a selection-driven or room-menu contract: its ticked rooms (and the house), the blocking
  // questions on them, and the images. The rooms it does not touch are not reviewed for it and hold nothing up. ----
  const gatedRooms = rooms.filter((r) => isHouse(r.section_code) || pickedRooms.includes(r.section_code))
  const others = rooms.length - gatedRooms.length
  const unreviewedIn = gatedRooms.filter((r) => r.review_state === 'unreviewed')
  const blockingIn =
    (gateCounts?.houseBlocking || 0) +
    rooms.filter((r) => !isHouse(r.section_code) && pickedRooms.includes(r.section_code)).reduce((n, r) => n + r.blocking, 0)

  const askedInMenu = canvasApproval
    ? menuRooms.filter(
        (r) =>
          pickedRooms.includes(r.section_code) &&
          r.needs_2d !== false &&
          (canvasApproval.asked || isConcept(r.section_code)),
      )
    : []
  const effectiveApprovalAsked = Boolean(canvasApproval && (canvasApproval.asked || askedInMenu.length > 0))
  const waitingInMenu: WaitingRoom[] =
    effectiveApprovalAsked && canvasApproval
      ? askedInMenu
          .map((r) =>
            r.waiting
              ? r.waiting
              : canvasApproval.problem || r.canvasApproved !== true
                ? {
                    section_code: r.section_code,
                    name: r.name,
                    review_state: r.review_state || 'not set',
                    reason: (canvasApproval.problem ? 'not_looked' : 'board') as WaitingRoom['reason'],
                    says: canvasApproval.problem
                      ? 'its sheet on the canvas could not be looked at'
                      : 'not approved on the canvas',
                  }
                : null,
          )
          .filter((w): w is WaitingRoom => w !== null)
      : []
  const liveApprovalCheck: ApprovalCheck | null = canvasApproval
    ? {
        asked: effectiveApprovalAsked,
        why: canvasApproval.asked
          ? canvasApproval.why
          : askedInMenu.length > 0
            ? 'CONCEPT must be approved on the Designer Canvas before it is locked'
            : canvasApproval.why,
        needed: askedInMenu.length,
        approved: askedInMenu.length - waitingInMenu.length,
        waiting: waitingInMenu,
        problem: askedInMenu.length > 0 ? canvasApproval.problem : null,
        ready: waitingInMenu.length === 0 && !(askedInMenu.length > 0 && canvasApproval.problem),
      }
    : null

  const scopeWord = showRoomMenu ? 'emission' : 'package'
  const hasNonRoomWork = selectionDriven || pickedCards.length > 0 || pickedBuilders.length > 0
  const packageGates = gateCounts
    ? [
        {
          label: showRoomMenu ? 'Rooms in this emission reviewed' : 'Rooms in this package reviewed',
          ok: unreviewedIn.length === 0 && (hasNonRoomWork || pickedRooms.length > 0),
          detail: `${gatedRooms.length - unreviewedIn.length}/${gatedRooms.length} reviewed · ${others} other ${others === 1 ? 'room' : 'rooms'} not in this ${scopeWord}`,
        },
        {
          label: showRoomMenu ? 'Blocking questions in this emission answered' : 'Blocking questions in this package answered',
          ok: blockingIn === 0,
          detail:
            `${blockingIn} unresolved in this ${scopeWord}` +
            (gateCounts.totalBlocking > blockingIn ? ` · ${gateCounts.totalBlocking - blockingIn} outside it` : ''),
        },
        { label: 'All images assigned or parked', ok: gateCounts.unassignedImages === 0, detail: `${gateCounts.unassignedImages} unassigned` },
        ...(liveApprovalCheck?.asked
          ? [
              {
                label: 'Rooms that need 2D approved on the Designer Canvas',
                ok: liveApprovalCheck.ready,
                detail: `${liveApprovalCheck.approved} of ${liveApprovalCheck.needed} approved · ${liveApprovalCheck.waiting.length} waiting`,
              },
            ]
          : []),
      ]
    : null
  const gatesMet = packageGates ? packageGates.every((g) => g.ok) : gatesPass

  // the same selection rules the server applies, so the button says why before anything is sent
  const activeCards = pickedCards.filter((k) => !isKeyOff(k))
  const check = showRoomMenu
    ? resolveRoomMenuSelection(
        processKey,
        { cards: activeCards, builders: pickedBuilders, rooms: pickedRooms },
        { rooms: menuRooms.map((r) => r.section_code), last: null, board },
      )
    : resolveSelection(
        processKey,
        { cards: activeCards, builders: pickedBuilders, rooms: pickedRooms },
        { rooms: rooms.map((r) => r.section_code), last: null },
      )
  const errors = check.ok ? [] : check.errors
  const summary = describeSelection({ selected_sheet_cards: activeCards, selected_builders: pickedBuilders, selected_rooms: pickedRooms })
  const hasPicker = cards.length > 0 || builders.length > 0
  const sideBySideMenu = showRoomMenu && cards.length > 0

  // what the emit button posts: one hidden field per ticked key
  const hidden = (
    <>
      {activeCards.map((k) => (
        <input key={'c' + k} type="hidden" name="card" value={k} />
      ))}
      {pickedBuilders.map((k) => (
        <input key={'b' + k} type="hidden" name="builder" value={k} />
      ))}
      {pickedRooms.map((k) => (
        <input key={'r' + k} type="hidden" name="room" value={k} />
      ))}
    </>
  )
  const nothingBuilt =
    pack === undefined
      ? []
      : nothingBuiltReasons(
          nothingBuiltFor(
            { selected_sheet_cards: activeCards, selected_builders: pickedBuilders, selected_rooms: pickedRooms },
            { key: processKey, title: processTitle || processKey },
            readPackRecord(processKey, pack),
          ),
        )
  const hasLiveTypedErrors = showRoomMenu && (houseV2Errors !== undefined || rooms.some((r) => r.v2Errors !== undefined))
  const liveTypedRefusals = hasLiveTypedErrors
    ? typedContractReasons([...(houseV2Errors || []), ...gatedRooms.flatMap((r) => r.v2Errors || [])])
    : []
  const liveApprovalRefusals =
    (showRoomMenu || conceptRows.length > 0) && liveApprovalCheck
      ? approvalReasons(liveApprovalCheck, { pressed: false, canvasPath: canvasApproval?.canvasPath })
      : []
  const refusals = [
    ...serverRefusals,
    ...liveTypedRefusals,
    ...liveApprovalRefusals,
    ...cardWithoutPageStandardReasons(activeCards, cards),
    ...nothingBuilt,
  ]
  const minimum = packageMinimum(processKey)
  const blocked = !gatesMet || errors.length > 0 || refusals.length > 0
  const blockedLabel = refusals.length
    ? 'Cannot lock yet — see the reasons below'
    : errors.length
      ? showRoomMenu
        ? cards.length > 0
          ? 'Tick at least one sheet card or room to lock and emit'
          : 'Tick at least one room to lock and emit'
        : 'Pick what this package should run'
      : !gatesMet
        ? 'Gates not met — finish the review first'
        : 'Pick what this package should run'
  const sameAsDefaults =
    !!defaults &&
    pickedRooms.length === defaults.selected_rooms.length &&
    pickedRooms.every((r) => defaults.selected_rooms.includes(r)) &&
    pickedBuilders.length === defaults.selected_builders.length &&
    pickedBuilders.every((b) => defaults.selected_builders.includes(b)) &&
    activeCards.length === defaults.selected_sheet_cards.length &&
    activeCards.every((c) => defaults.selected_sheet_cards.includes(c))
  const activeCurrent = current && (!defaults || sameAsDefaults) ? current : null
  const gateRow = (g: { label: string; ok: boolean; detail: string }) => (
    <div key={g.label} className={'card flex items-center justify-between gap-3 p-4 ' + (g.ok ? '' : 'border-red-900/60')}>
      <div className="flex items-center gap-3 min-w-0">
        <span className={'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs ' + (g.ok ? 'bg-emerald-900/60 text-emerald-300' : 'bg-red-900/60 text-red-300')}>
          {g.ok ? '✓' : '✗'}
        </span>
        <span className="text-sm font-medium text-slate-100">{g.label}</span>
      </div>
      <span className="text-xs text-slate-400 text-right shrink-0">{g.detail}</span>
    </div>
  )

  const pins = (standards: PinnedRef[]) => (
    <span className="flex flex-wrap gap-1 mt-1">
      {standards.map((s) => (
        <span
          key={s.slug}
          className={'pill ' + (s.version == null ? 'pill-red' : 'pill-outline')}
          title={s.version == null ? 'Not in the standards library — the lock refuses it until it is pushed' : 'Pinned in the contract at the version live when it is locked'}
        >
          {s.slug}
          {s.version == null ? ' — missing' : ' v' + s.version}
        </span>
      ))}
      {standards.length === 0 && <span className="text-[11px] text-slate-400">no pinned standard named yet</span>}
    </span>
  )
  const row = (itemKey: string, on: boolean, onChange: () => void, body: ReactNode, opts?: { disabled?: boolean; dataCard?: string }) => {
    const off = opts?.disabled === true
    return (
      <label
        key={itemKey}
        {...(opts?.dataCard ? { 'data-sheet-card': opts.dataCard, 'data-card-disabled': off ? 'true' : 'false' } : {})}
        aria-disabled={off ? 'true' : undefined}
        className={
          'flex items-start gap-3 px-3 py-2.5 rounded-lg border transition-colors ' +
          (off
            ? 'border-bh-border/30 bg-bh-card/20 opacity-45 cursor-not-allowed select-none'
            : on
              ? 'border-gold/50 bg-gold/5 hover:border-gold/60 cursor-pointer'
              : 'border-bh-border/60 hover:border-gold/40 cursor-pointer')
        }
      >
        <input
          type="checkbox"
          checked={!off && on}
          disabled={off}
          onChange={() => {
            if (!off) onChange()
          }}
          className="mt-0.5 h-4 w-4 shrink-0 accent-amber-400 disabled:cursor-not-allowed"
        />
        <span className="min-w-0 flex-1">{body}</span>
      </label>
    )
  }

  const renderSheetCardRow = (c: PackageCard) => {
    const off = isCardOff(c)
    const deferredCaption = off ? cardDeferredNote(c) : null
    return row(
      c.key,
      activeCards.includes(c.key),
      () => toggle('card', c.key),
      <>
        <span className="flex flex-wrap items-center gap-2">
          <span className={'text-sm font-medium ' + (off ? 'text-slate-400' : 'text-white')}>{c.title}</span>
          {c.sheets.map((s) => (
            <span key={s} className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-bh-card text-slate-400">
              {s}
            </span>
          ))}
          {deferredCaption && (
            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-800/90 text-slate-400" data-card-deferred>
              {deferredCaption}
            </span>
          )}
        </span>
        {c.note && <span className="block text-xs text-slate-400 mt-0.5">{c.note}</span>}
        {pins(c.standards)}
      </>,
      { disabled: off, dataCard: c.key },
    )
  }

  const roomMenuSection = showRoomMenu && (
    <section className="space-y-3" data-room-menu>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="section-title">Rooms in this emission</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Tick the rooms to lock and emit now. Unticked rooms stay on the board for a later emission and do not hold this lock up.
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <span className="text-slate-400 font-mono" data-room-menu-count>
            {pickedRooms.length} of {menuRooms.length} {menuRooms.length === 1 ? 'room' : 'rooms'} ticked
          </span>
          <button
            type="button"
            onClick={() => applyRooms(menuRooms.map((r) => r.section_code))}
            className="text-gold-light hover:underline"
          >
            All rooms
          </button>
          <button
            type="button"
            onClick={() => applyRooms([])}
            className="text-slate-400 hover:text-slate-300 hover:underline"
          >
            Clear
          </button>
        </div>
      </div>

      <div className="space-y-1.5">
        {(houseRows.length > 0 ? houseRows : [{ section_code: 'HOUSE', name: 'House-level intent', review_state: 'confirmed', blocking: 0 }]).map((h) => (
          <div
            key={h.section_code}
            data-room-row={h.section_code}
            data-house-row="true"
            className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 rounded-lg border border-bh-border/60 bg-bh-card/40 text-sm"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center text-xs text-gold-light" aria-hidden="true">
                •
              </span>
              <span className="font-mono text-xs text-slate-400">{h.section_code}</span>
              <span className="font-medium text-slate-200 truncate">{h.name}</span>
              {h.review_state === 'unreviewed' && <span className="text-[11px] text-amber-400">unreviewed</span>}
            </div>
            <span className="text-[11px] font-mono uppercase tracking-wide px-2 py-0.5 rounded bg-slate-800 text-slate-300 shrink-0">
              Always in emission
            </span>
          </div>
        ))}

        {menuRooms.length === 0 ? (
          <p className="text-xs text-amber-300/80 px-1">This project has no rooms on its board yet.</p>
        ) : (
          menuRooms.map((r) => {
            const on = pickedRooms.includes(r.section_code)
            const no2d = r.needs_2d === false
            const approvedOnCanvas = !no2d && r.canvasApproved === true
            return (
              <label
                key={r.section_code}
                data-room-row={r.section_code}
                data-room-ticked={on ? 'true' : 'false'}
                className={
                  'flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 rounded-lg border transition-all cursor-pointer ' +
                  (on
                    ? 'border-gold/50 bg-gold/5 text-white'
                    : 'border-bh-border/40 bg-bh-card/20 text-slate-400 opacity-50 hover:opacity-75')
                }
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => toggle('room', r.section_code)}
                    className="h-4 w-4 shrink-0 accent-amber-400"
                  />
                  <span className="font-mono text-xs text-slate-300">{r.section_code}</span>
                  <span className="text-sm font-medium truncate">{r.name}</span>
                  {r.review_state === 'unreviewed' && (
                    <span className="text-[11px] text-amber-400">unreviewed</span>
                  )}
                  {r.blocking > 0 && (
                    <span className="text-[11px] text-red-400">{r.blocking} blocking</span>
                  )}
                  {(r.v2Errors?.length || 0) > 0 && (
                    <span className="text-[11px] text-amber-300">needs typing</span>
                  )}
                </span>
                <span className="flex items-center gap-2 shrink-0 text-xs" data-room-canvas-status>
                  {no2d ? (
                    <span className="px-2 py-0.5 rounded bg-slate-800/80 text-slate-400 text-[11px]">
                      No 2D drawing
                    </span>
                  ) : approvedOnCanvas ? (
                    <span className="px-2 py-0.5 rounded bg-emerald-900/50 text-emerald-300 text-[11px]">
                      ✓ Canvas approved
                    </span>
                  ) : canvasApproval?.asked === false && !isConcept(r.section_code) ? (
                    <span className="px-2 py-0.5 rounded bg-slate-800/80 text-slate-400 text-[11px]">
                      Canvas optional
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded bg-amber-950/70 text-amber-300 text-[11px]">
                      Not approved on canvas
                    </span>
                  )}
                </span>
              </label>
            )
          })
        )}
      </div>

      {!sideBySideMenu && errors.length > 0 && (
        <div className="text-sm space-y-1" data-room-menu-errors>
          {errors.map((e) => (
            <div key={e} className="text-amber-300">
              ⚠ {e}
            </div>
          ))}
        </div>
      )}
    </section>
  )

  const sheetMenuSection = sideBySideMenu && (
    <section className="space-y-3" data-sheet-cards-menu>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="section-title">House sheets in this emission</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Tick house sheets on their own, rooms on their own, or both together. MEP trade sheets are deferred to Draft 2 to Draft 3 / Custom Contract. Building Sections unlock when every room of the project is ticked in this contract.
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <span className="text-slate-400 font-mono" data-sheet-menu-count>
            {activeCards.length} of {enabledCards.length} {enabledCards.length === 1 ? 'sheet' : 'sheets'} ticked
          </span>
          <button
            type="button"
            onClick={() => {
              const hasNonConceptRooms = pickedRooms.some((r) => !isConcept(r))
              setCards(enabledCards.filter((c) => !c.needsRooms || hasNonConceptRooms).map((c) => c.key))
            }}
            className="text-gold-light hover:underline"
          >
            All D2 sheets
          </button>
          <button
            type="button"
            onClick={() => setCards([])}
            className="text-slate-400 hover:text-slate-300 hover:underline"
          >
            Clear
          </button>
        </div>
      </div>

      <div className="space-y-1.5">{cards.map(renderSheetCardRow)}</div>
    </section>
  )

  return (
    <div className="space-y-8">
      {sideBySideMenu ? (
        <div className="space-y-4">
          <div className="grid gap-6 lg:grid-cols-2 items-start" data-sheet-and-room-picker>
            {sheetMenuSection}
            {roomMenuSection}
          </div>
          {builders.length > 0 && (
            <section className="space-y-1.5">
              <h3 className="text-xs uppercase tracking-wide text-slate-400">Builders — model &amp; cross-sheet</h3>
              <p className="text-xs text-slate-400">Builders work on the 3D model, schedules and assets rather than one sheet. Unticked = not part of this contract.</p>
              <div className="space-y-1.5">
                {builders.map((b) =>
                  row(
                    b.key,
                    pickedBuilders.includes(b.key),
                    () => toggle('builder', b.key),
                    <>
                      <span className="text-sm font-medium text-white">{b.title}</span>
                      <span className="block text-xs text-slate-400 mt-0.5">{b.note}</span>
                      {pins(b.standards)}
                    </>,
                  ),
                )}
              </div>
            </section>
          )}
          <div className="text-sm">
            <span className="text-slate-300 font-medium">This emission: </span>
            <span className="text-slate-400">{summary}</span>
          </div>
          {errors.length > 0 && (
            <div className="text-sm space-y-1" data-room-menu-errors>
              {errors.map((e) => (
                <div key={e} className="text-amber-300">
                  ⚠ {e}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          {roomMenuSection}

          {hasPicker && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="section-title">Package — what this contract runs</h2>
                {selectionDriven && (
                  <span className="flex flex-wrap items-center gap-1 text-xs">
                    <span className="text-slate-400 mr-1">Package</span>
                    <form action={switchProcess}>
                      <input type="hidden" name="process" value={D1_BUILD} />
                      <input type="hidden" name="back" value={`/projects/${projectId}/emit`} />
                      <button type="submit" disabled={processKey === D1_BUILD} className={processKey === D1_BUILD ? 'btn-secondary-sm border-gold text-gold-light' : 'btn-secondary-sm'}>
                        Draft 1 core set
                      </button>
                    </form>
                    <form action={switchProcess}>
                      <input type="hidden" name="process" value={CUSTOM} />
                      <input type="hidden" name="back" value={`/projects/${projectId}/emit`} />
                      <button type="submit" disabled={processKey === CUSTOM} className={processKey === CUSTOM ? 'btn-secondary-sm border-gold text-gold-light' : 'btn-secondary-sm'}>
                        Custom — pick cards
                      </button>
                    </form>
                  </span>
                )}
              </div>
              {selectionDriven && (
                <p className="text-sm text-slate-400 leading-relaxed">
                  {processKey === D1_BUILD
                    ? '0 to Draft 1: the five core Draft 1 sheet cards are pre-loaded, with the site plan as an optional toggle. Blueprint compiles only what is ticked here.'
                    : 'Custom Contract: tick only the cards, builders and rooms this run should do — a surgical or partial run, nothing else.'}
                  {minimum && <span data-package-minimum> {minimum}.</span>}
                </p>
              )}
              {!showRoomMenu && conceptRows.length > 0 && (
                <div className="space-y-1.5" data-concept-menu>
                  <h3 className="text-xs uppercase tracking-wide text-slate-400">Concept &amp; massing</h3>
                  <div className="space-y-1.5">
                    {conceptRows.map((r) => {
                      const on = pickedRooms.includes(r.section_code)
                      const no2d = r.needs_2d === false
                      const approvedOnCanvas = !no2d && r.canvasApproved === true
                      return (
                        <label
                          key={r.section_code}
                          data-room-row={r.section_code}
                          data-room-ticked={on ? 'true' : 'false'}
                          className={
                            'flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 rounded-lg border transition-all cursor-pointer ' +
                            (on
                              ? 'border-gold/50 bg-gold/5 text-white'
                              : 'border-bh-border/60 hover:border-gold/40 text-slate-300')
                          }
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={on}
                              onChange={() => toggle('room', r.section_code)}
                              className="h-4 w-4 shrink-0 accent-amber-400"
                            />
                            <span className="font-mono text-xs text-slate-300">{r.section_code}</span>
                            <span className="text-sm font-medium truncate">{r.name}</span>
                            {r.review_state === 'unreviewed' && (
                              <span className="text-[11px] text-amber-400">unreviewed</span>
                            )}
                            {r.blocking > 0 && (
                              <span className="text-[11px] text-red-400">{r.blocking} blocking</span>
                            )}
                          </span>
                          <span className="flex items-center gap-2 shrink-0 text-xs" data-room-canvas-status>
                            {no2d ? (
                              <span className="px-2 py-0.5 rounded bg-slate-800/80 text-slate-400 text-[11px]">
                                No 2D drawing
                              </span>
                            ) : approvedOnCanvas ? (
                              <span className="px-2 py-0.5 rounded bg-emerald-900/50 text-emerald-300 text-[11px]">
                                ✓ Canvas approved
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-amber-950/70 text-amber-300 text-[11px]">
                                Not approved on canvas
                              </span>
                            )}
                          </span>
                        </label>
                      )
                    })}
                  </div>
                </div>
              )}
              {cards.length > 0 && (
                <div className="space-y-1.5">
                  <h3 className="text-xs uppercase tracking-wide text-slate-400">Sheet / page cards</h3>
                  <div className="space-y-1.5">{cards.map(renderSheetCardRow)}</div>
                </div>
              )}

              {builders.length > 0 && (
                <div className="space-y-1.5">
                  <h3 className="text-xs uppercase tracking-wide text-slate-400">Builders — model &amp; cross-sheet</h3>
                  <p className="text-xs text-slate-400">Builders work on the 3D model, schedules and assets rather than one sheet. Unticked = not part of this contract.</p>
                  <div className="space-y-1.5">
                    {builders.map((b) =>
                      row(
                        b.key,
                        pickedBuilders.includes(b.key),
                        () => toggle('builder', b.key),
                        <>
                          <span className="text-sm font-medium text-white">{b.title}</span>
                          <span className="block text-xs text-slate-400 mt-0.5">{b.note}</span>
                          {pins(b.standards)}
                        </>,
                      ),
                    )}
                  </div>
                </div>
              )}

              {/* rooms go with room-by-room work only on pure card packages: the interior room sheets and the targeted 3D room builder */}
              {!showRoomMenu &&
                (byRooms ? (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs uppercase tracking-wide text-slate-400">Rooms for the room-by-room work</h3>
                      <span className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setRooms([
                              ...pickedRooms.filter((r) => isConcept(r)),
                              ...interiorPickerRooms.map((r) => r.section_code),
                            ])
                          }
                          className="text-xs text-gold-light hover:underline"
                        >
                          All rooms
                        </button>
                        <button
                          type="button"
                          onClick={() => setRooms(pickedRooms.filter((r) => isConcept(r)))}
                          className="text-xs text-slate-400 hover:text-slate-300"
                        >
                          None
                        </button>
                      </span>
                    </div>
                    {interiorPickerRooms.length === 0 ? (
                      <p className="text-xs text-amber-300">This project has no rooms on its board yet — push the room scan first, or untick the room-by-room work.</p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {interiorPickerRooms.map((r) =>
                          row(
                            r.section_code,
                            pickedRooms.includes(r.section_code),
                            () => toggle('room', r.section_code),
                            <span className="flex items-center justify-between gap-2 text-sm">
                              <span className="text-slate-200 truncate">
                                <span className="font-mono text-xs text-slate-400 mr-1.5">{r.section_code}</span>
                                {r.name}
                              </span>
                              {r.review_state === 'unreviewed' && <span className="text-[11px] text-amber-400 shrink-0">unreviewed</span>}
                            </span>,
                          ),
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  selectionDriven &&
                  conceptRows.length === 0 && (
                    <p className="text-xs text-slate-400">Rooms: none. Tick Interior Room Sheets or the Targeted 3D Room Builder to pick rooms.</p>
                  )
                ))}

              <div className="text-sm">
                <span className="text-slate-300 font-medium">This package: </span>
                <span className="text-slate-400">{summary}</span>
                {!showRoomMenu &&
                  errors.map((e) => (
                    <div key={e} className="text-amber-300 mt-1">
                      ⚠ {e}
                    </div>
                  ))}
              </div>
            </section>
          )}
        </>
      )}

      {refusals.length > 0 && (
        <div className="bg-red-950/40 border border-red-900/70 rounded-lg px-4 py-3 text-sm text-red-200 space-y-1" data-refusals>
          <div className="font-semibold">This contract cannot be locked yet:</div>
          {refusals.map((r) => (
            <div key={r}>• {r}</div>
          ))}
        </div>
      )}

      {packageGates ? (
        <section className="space-y-3">
          <h2 className="section-title">Lock Gates</h2>
          {packageGates.map(gateRow)}
          {quickApprove}
        </section>
      ) : (
        gates
      )}

      <section className="space-y-3">
        {activeCurrent ? (
          <div className="card p-5 space-y-4 border-amber-800/60 bg-amber-950/20">
            <div className="space-y-1">
              <div className="font-semibold text-amber-200">Contract v{activeCurrent.version} is saved — ready to lock Contract v{nextVersion}</div>
              <div className="text-xs text-slate-300 leading-relaxed">
                Click below to lock <span className="font-semibold text-gold-light">Contract v{nextVersion}</span> with all latest standards, compiled learnings, and active
                decision lines. This ensures Blueprint and all Revit workers run against the exact pinned rules.
                {hasPicker && ' Change the package above first if this run should do something else.'}
              </div>
            </div>
            <form action={emit}>
              <input type="hidden" name="project_id" value={projectId} />
              <input type="hidden" name="again" value="1" />
              {hidden}
              <EmitButton
                enabled={!blocked}
                label={blocked ? blockedLabel : `Lock & Emit Contract v${nextVersion}`}
                busy={`Locking & Emitting Contract v${nextVersion}…`}
                className={`w-full ${blocked ? 'btn-secondary cursor-not-allowed opacity-50' : 'btn-primary'} !py-3 font-semibold text-sm`}
              />
            </form>
          </div>
        ) : (
          <>
            <form action={emit}>
              <input type="hidden" name="project_id" value={projectId} />
              {hidden}
              <EmitButton
                enabled={!blocked}
                label={blocked ? blockedLabel : `Lock & Emit contract v${nextVersion}`}
                busy={`Emitting contract v${nextVersion}…`}
                className={`w-full ${blocked ? 'btn-secondary cursor-not-allowed opacity-50' : 'btn-primary'} !py-3`}
              />
            </form>
            {warnings}
          </>
        )}
        {footer}
      </section>
    </div>
  )
}
