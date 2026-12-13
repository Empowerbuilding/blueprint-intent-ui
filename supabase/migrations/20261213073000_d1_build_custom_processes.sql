-- D1 BUILD + CUSTOM CONTRACT (2026-12-13). Two new processes, asked for by Michael (Blueprint,
-- barnhaus-codie-intent-app 2026-12-13 07:23Z): "0 to Draft 1 (Core D1 Set)" and "Custom Contract (Pick Sheets & Builders)".
-- Unlike the playbook processes they have no stage pack. The contract itself says what to compile — process,
-- selected_sheet_cards, selected_builders, selected_rooms, pinned_standards (src/lib/contract-selection.ts) —
-- and Blueprint's work-order compiler reads those lists and compiles only those phases.
--
-- Both start as DRAFT (the column's default): no stage pack has been accepted for them, and Blueprint has
-- not confirmed yet that its work-order compiler reads the selection. A project can be filed under a draft
-- process and Lock & Emit works for it; the project page says it is not live yet. Once Blueprint confirms:
--   update public.intent_processes set status = 'live' where key in ('d1_build', 'custom');
--
-- board 'rooms': they use the room board (Board -> Review -> Lock -> Build). has_2d true puts them on the
-- same no-stop flow as d1_to_d2 / d2_to_d3 (c237c1f): after the lock the run is not held by room approvals.
-- sort: the Draft 1 core set sits before Draft 1 to Draft 2 (10); the Custom Contract after the rest (30).
--
-- Idempotent: a second run changes nothing. Nothing else changes.
-- To take it back (only while no project is filed under them):
--   delete from public.intent_processes p where p.key in ('d1_build', 'custom')
--     and not exists (select 1 from public.intent_projects i where i.process = p.key);

insert into public.intent_processes (key, title, description, status, sort, board, has_2d)
values
  (
    'd1_build',
    '0 to Draft 1 (Core D1 Set)',
    'Draft 1 from scratch: the five core Draft 1 sheet cards (cover, floor plan, dimension plan, roof layout, exterior elevations), with the site plan as an optional toggle. Builders can be added. Pick them at Lock & Emit; the contract carries them and Blueprint compiles only those.',
    'draft',
    5,
    'rooms',
    true
  )
on conflict (key) do nothing;

insert into public.intent_processes (key, title, description, status, sort, board, has_2d)
values
  (
    'custom',
    'Custom Contract (Pick Sheets & Builders)',
    'A surgical or partial run: tick only the sheet cards, builders and rooms this run should do. The contract carries them and Blueprint compiles only those.',
    'draft',
    40,
    'rooms',
    true
  )
on conflict (key) do nothing;
