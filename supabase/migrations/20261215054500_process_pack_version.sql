-- PROCESS PACK VERSION (2026-12-15). A process records the version of the stage pack its work orders are compiled from.
-- WHY: Lock & Emit refused a contract from a process that is not live, but not one from a live process that has no pack.
--   Draft 1 core set and the Custom Contract went live on 2026-12-13 (20261213173000) without one. Blueprint's compiler
--   stops on the missing pack, and the sheets that follow do not come from the contract. From now on Lock & Emit refuses
--   such a contract and says why (src/lib/emit-refusals.ts).
-- WHO: work order of 14 December 2026, third part, change 9; yes from Mitch, barnhaus-codie-intent-app 2026-12-15 05:32:00Z.
-- WHAT THIS LEAVES OPEN: d1_build and custom have no pack in this repository (stages/), so they stay empty here and their
--   contracts are refused until Blueprint syncs those packs and a migration records their versions, like the lines below.
-- Idempotent: a second run changes nothing. The column is added only when it is missing, and each version is written
--   only where none is recorded yet, so a later version is never set back.
-- To take it back: alter table public.intent_processes drop column if exists pack_version;
alter table public.intent_processes add column if not exists pack_version integer;

comment on column public.intent_processes.pack_version is
  'Version of the stage pack (stages/<key>/pack.json in the repository) that a work order of this process is compiled from. '
  'Empty until it is recorded. Lock & Emit refuses a contract while it is empty.';

-- The processes that are live now take the version of the pack in this repository, as it stands at this migration.
update public.intent_processes set pack_version = 1 where key = 'd1_to_d2' and status = 'live' and pack_version is null;
update public.intent_processes set pack_version = 1 where key = 'd2_to_d3' and status = 'live' and pack_version is null;
update public.intent_processes set pack_version = 2 where key = 'eng_frame' and status = 'live' and pack_version is null;
update public.intent_processes set pack_version = 1 where key = 'eng_frame_lite' and status = 'live' and pack_version is null;
update public.intent_processes set pack_version = 4 where key = 'study_set' and status = 'live' and pack_version is null;
