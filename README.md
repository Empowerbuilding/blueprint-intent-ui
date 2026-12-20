# blueprint-intent-ui (Design Intent)

The authoring + review surface for Blueprint D2 intent contracts. Humans confirm what they mean before the AI builds — spec: `plans/work-order-ui/PLAN.md` (in the claw-workspace repo).

**Users:** Mitch + Michael · **Stack:** Next.js 16 + Supabase (Barnhaus Design OS) + Tailwind · **Deploy:** Coolify (pending) → `intent.barnhaussteelbuilders.com`

## What it does
- **Project → room board (B1–B18 + HOUSE)** with a review-state gate: every room must be `confirmed` (or defaults accepted) before Lock & Emit
- **Decisions, one line at a time** — a topic can hold many lines; each is changed, removed or put back on its own, and the earlier wording stays visible
- **Private image stores** — inspo photos and 2D outlines are only reachable through expiring signed links (src/lib/storage.ts)
- **Lessons ledger** — Blueprint proposes what it learned; only an approver (intent_approvers) accepts; Blueprint works from accepted lessons (GET /api/lessons)
- **Editable defaults** — what gets built when nobody decides is data (intent_defaults), changed by an approver, history kept (GET /api/defaults)
- **Capabilities + gap log** — Blueprint reports each machine's bridge build and command list (POST /api/capabilities); gaps are logged and closed by an approver. The app never calls a bridge
- **Rule changes re-check** drawings awaiting review; times show in the viewer's time zone
- **Typed contract (v2)** — written beside the contract at every Lock & Emit, only when nothing is missing: every room has a role and a 2D yes/no, every decision and redline note has a kind of work (`intent_kinds`, a draft list until checked against a live bridge). Gaps are listed on the emit page, never guessed. Contract v1 is unchanged (src/lib/emit-v2.ts, GET /api/contract/[id]?schema=2, GET /api/vocabulary)
- **Model checks** — the checks run on the built model (Rulebook → Model checks). Blueprint proposes; only an approver accepts; only accepted checks are attached to work items (GET /api/model-rules) A check that carries a number (a tolerance in `params`) has an edit field for approvers while it is proposed or accepted; saving keeps the status, raises the version and tells Blueprint.
- **Open questions** with blocking flag + documented defaults — resolve or accept before lock
- **Typed redline notes** (beam / cabinet_run / delete / move / keep / note) — Michael's D1 markup becomes structured intent
- **Lock & Emit writes a version only when something changed** — a press that would write exactly what the last emission holds writes nothing and messages nobody; the page then says which version is current and offers "Emit it again anyway" as a separate, worded step. The button is disabled while an emission is being written, and one (project, version) exists once in the database (src/lib/emit-same.ts, migration 20261112zd)
- **Emits** `intent.json` + `BRIEF.md` for Blueprint to compile into a work order (phase 4, pending)

## Env
```
NEXT_PUBLIC_SUPABASE_URL=https://nvsczfrljlovksrdyaix.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key>
```
No service-role key needed — all data flows through authenticated user sessions (RLS: authenticated-only).

## Dev
```
npm i && npm run dev   # http://localhost:3000
```
DB schema: `plans/work-order-ui/schema.sql` in the claw-workspace repo (already applied to Design OS — tables are `intent_*`).

## Checks before pushing
```
npm ci --include=dev
npx tsc --noEmit            # after one `next build` (generates route types)
npx eslint
node scripts/test-libs.mjs  # progress, rule wording/form mapping, diff
sh scripts/smoke/run.sh     # builds, serves every page against a mock backend + fixtures, then drives the server actions
```
The smoke test needs no network and no credentials. It proves pages render and actions send the right changes; it does not prove behaviour against the real database (permissions, cascades, storage policies).

## Guarded files (2026-12-15)
A change to one of these ships with a test and a note to Blueprint (AGENTS.md, line 6). Blueprint's compiler and runner read what they produce, so a change here can stop a work order on Blueprint's side while every test here passes. The list is kept in one place, `src/lib/guarded-files.ts`.

- `src/lib/emit-core.ts` — what a contract holds when it is emitted, and when an emit is refused
- `src/lib/processes.ts` — the processes a project can follow, with the stage pack of each
- `src/lib/progress.ts` — where a project is in its run, read from the data
- `src/app/api/emit/route.ts` — the machine route that emits a contract
- `src/app/api/run-status/route.ts` — where Blueprint's runner posts the status of a run

## Layout (2026-11-11 reorganisation)
- **Inbox** `/` — everything waiting on a person, grouped by project
- **Projects** `/projects` — progress is derived from data (`src/lib/progress.ts`), never set by hand; delete lives on the project page
- **Rulebook** `/rulebook/{checks,defaults,standards}` — `/rules` and `/standards` redirect here
- **Blueprint** `/blueprint` — dated feed of what changed

## Navigation: the canvas is home (2026-12-20)
Since stage A (19 December) the app is the canvas. Mitch, 20 December: "it should always be the canvas ... whenever you click it to another page and look at it and then click back, it goes back to the canvas." Three rules, and where each lives:

1. **`/` and `/canvas` open the canvas this browser had open last.** The canvas stores the project id in the cookie `intent_last_canvas` (`lastCanvasCookie` in `src/lib/canvas/slim.ts`). A cookie for a project that no longer exists, or no cookie, opens the newest project's canvas, as before. No project: the project list. `canvasHomeHref` (`src/lib/canvas-home.ts`) decides; the logo in the header goes to `/`.
2. **Every other page carries one link "← Canvas" back to it.** The pages of a project (Lock & Emit, Pictures, the project board, a room card, a sheet card) link to that project's canvas; a room card opens the canvas on its room (`canvasHref`). The project list, Decisions, Library, Learnings and the Rulebook and Blueprint pages link to `/canvas`. A project on the project list opens on its canvas.
3. **The canvas opens where the browser tab left it.** The open tab and room are kept per project in the browser tab's session storage (`readCanvasPlace` / `writeCanvasPlace`). A link that names a room (`/projects/<id>/canvas?room=<code>`) wins over them.

Tests: `scripts/tests/canvas-home.test.mjs`. Not changed: the pages' own content, every server action, every API route, the lock, the contract. The "next step" links on the Decisions page (`src/lib/progress.ts`, a guarded file) still lead to the page that holds the next step.

## Processes (2026-11-17)
A project follows one process (table `intent_processes`, column `intent_projects.process`, default `d1_to_d2`). The process picks the stage pack Blueprint compiles the work order from (`stages/<key>/` in Blueprint's workspace). It is picked in the New project form and can be changed on the project page until the first Lock & Emit. The dropdown starts empty and is required, and the action refuses a create with no process from the list: the process is chosen by a person before anything starts on the project. For the same reason `POST /api/prefill` never creates a project: a push for a project that is not in the app answers 404 with `code: project_not_created` and writes nothing (2026-11-17). A new process is a row in `intent_processes` (a migration), not a code change. `status`: `live` = an accepted stage pack exists; `draft` = the playbook is written but not accepted, a project can be filed under it and no work order is compiled yet. Machine read: `GET /api/processes` (x-prefill-secret); `GET /api/projects` answers `process` per project. The pages after the picker (room board, Lock & Emit, 2D, build) are still the Draft 1 to Draft 2 steps: a project on another process is told so on its page.

## Packages: the Draft 1 core set and the Custom Contract (2026-12-13)
Two processes have no stage pack — `d1_build` ("0 to Draft 1 (Core D1 Set)", the five core Draft 1 sheet cards pre-loaded and the site plan as an optional toggle) and `custom` ("Custom Contract (Pick Sheets & Builders)", any subset) — and the eight builders can also be added to a `d1_to_d2` / `d2_to_d3` contract. The contract itself says what to compile. `intent.json` of a `d1_build` or `custom` contract carries:

```
process                  "d1_build" | "custom"
selected_sheet_cards[]   keys of SHEET_CARDS in src/lib/contract-selection.ts (13 page cards: a100, a100-1, a100-2, a101, a102, a103, a105-a106, a106-4, a106-6-8, a107, a108-1, a109-1, a110)
selected_builders[]      keys of BUILDERS there (builder-model-tightener, builder-opening-schedule, builder-material-enscape, builder-site-grading, builder-room-program-frank, builder-interior-room-3d, builder-hybrid-framing-check, builder-set-qa-packager)
selected_rooms[]         room numbers (section_code) of the rooms picked for room-by-room work; [] = none
pinned_standards[]       {slug, version} of every standard the picked cards and builders pin, at the version live when the contract was locked
```

A `d1_to_d2` / `d2_to_d3` contract with builders added carries only `selected_builders`, `pinned_standards` and (with the Targeted 3D Room Builder) `selected_rooms`: it names no sheet cards and no process, so its work order still comes from its playbook. In every case Blueprint's work-order compiler reads the lists and compiles only those phases.

- Lock & Emit shows the picker (`src/components/contract-package.tsx`): sheet cards, builders, rooms. What a process offers, the starting package, and every check is in `src/lib/contract-selection.ts`; the server checks every posted key again.
- The lock gates of a `d1_build` / `custom` contract look at its package: the picked rooms, the house rows, the house-level blocking questions, and the images. The other rooms are not reviewed for a package and hold nothing up (`src/lib/emit-core.ts`); the progress tracker follows (flow `package`).
- A pinned standard that is not in `intent_standards` refuses the lock — the runner hard-stops on a missing pin, so a contract never leaves with one.
- A project can switch between `d1_build` and `custom` at any time, after a lock included: each contract names its own package. Any other process is set at the first Lock & Emit.
- Rows: migration `20261213073000`. Both start `draft` and work end to end; they are marked `live` once Blueprint confirms its compiler reads the selection.

## Model scan → room board (the intake flow)

The room board should be born from the **actual model**, not a template. Before any intent capture, run the intake scan and push it:

```
POST /api/prefill   (header: x-prefill-secret)
{
  "project": {"name": "Whitaker"},
  "rooms": [
    {"section_code": "104", "name": "Kitchen",              // Revit room number + name
     "source": "model_scan", "area_sf": 386.1,
     "model_state": {"windows": 3, "island": true, "casework_runs": 6}}
  ]
}
```

- `section_code` = the Revit **room number**, `name` = the Revit room name — the board mirrors the model 1:1
- `model_state` = whatever the scan knows (counts, existing elements, ceiling state) — rendered per-room and carried into the emitted contract/BRIEF
- Rooms arrive `unreviewed`; transcript decisions + redlines then attach to real rooms
- The standard template (`B1–B18 + HOUSE`) is the fallback for greenfield work with no model yet — don't mix both on one project
- Scanner owner: **Blueprint** — at intake (runbook §0), after the room scan, POST this payload. `scripts/prefill.py` is the reference pusher
