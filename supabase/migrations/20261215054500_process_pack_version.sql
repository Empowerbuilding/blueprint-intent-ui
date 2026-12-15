-- PROCESS PACK VERSION (2026-12-15). A process records the version of the stage pack its work orders are compiled from.
-- WHY: Lock & Emit refused a contract from a process that is not live, but not one from a live process that has no pack.
--   Blueprint's compiler stops on a missing pack, and the sheets that follow do not come from the contract. From now on
--   Lock & Emit refuses such a contract and says why (src/lib/emit-refusals.ts).
-- WHO: work order of 14 December 2026, third part, change 9; yes from Mitch, barnhaus-codie-intent-app 2026-12-15 05:32:00Z.
--   Corrected the same day (ref exec-step1c-fix1-20261214-2355): the first version recorded five processes.
-- WHAT IT RECORDS: the pack version of every process that is live when it runs. The numbers are the versions of the packs
--   Blueprint compiles from (the working copies in Blueprint's workspace), as Blueprint's compiler read them on 2026-12-15.
--   The repository holds a copy of each (stages/<key>/pack.json).
-- WHAT IT DOES NOT DO: a pack that moves to a newer version after this needs another migration, or an update by hand, to
--   record it. Nothing in the app records a pack version.
-- THE CHECK AT THE END (second correction, ref exec-step1c-fix2-20261215-0003): when a process that is live still has
--   no pack version after the lines below, this migration stops with an error. The deploy then stops here, instead
--   of refusing someone's emit later.
-- Idempotent: a second run changes nothing. The column is added only when it is missing, each version is written
--   only where none is recorded yet (so a later version is never set back), and the check finds nothing to stop on.
-- To take it back: alter table public.intent_processes drop column if exists pack_version;
alter table public.intent_processes add column if not exists pack_version integer;

comment on column public.intent_processes.pack_version is
  'Version of the stage pack (stages/<key>/pack.json in the repository) that a work order of this process is compiled from. '
  'Empty until it is recorded. Lock & Emit refuses a contract while it is empty.';

-- Every process that is live now, with the version of its pack.
update public.intent_processes set pack_version = 2 where key = 'custom' and status = 'live' and pack_version is null;
update public.intent_processes set pack_version = 2 where key = 'd1_build' and status = 'live' and pack_version is null;
update public.intent_processes set pack_version = 1 where key = 'd1_to_d2' and status = 'live' and pack_version is null;
update public.intent_processes set pack_version = 1 where key = 'd2_to_d3' and status = 'live' and pack_version is null;
update public.intent_processes set pack_version = 3 where key = 'eng_frame' and status = 'live' and pack_version is null;
update public.intent_processes set pack_version = 3 where key = 'eng_frame_lite' and status = 'live' and pack_version is null;
update public.intent_processes set pack_version = 4 where key = 'study_set' and status = 'live' and pack_version is null;

-- The check: a process that is live and still has no pack version stops this migration with an error.
do $$
declare
  missing text;
begin
  select string_agg(key, ', ' order by sort)
    into missing
    from public.intent_processes
    where status = 'live' and pack_version is null;

  if missing is not null then
    raise exception 'process pack version (20261215054500): live processes without a pack version after this migration: %', missing;
  end if;
end $$;
