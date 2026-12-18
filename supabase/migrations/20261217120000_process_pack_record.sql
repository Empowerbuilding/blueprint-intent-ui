-- THE PACK RECORD OF A PROCESS (17 December 2026; plan row B7 part 2, build report part 5 G8).
-- WHY: a sheet card or a builder ticked at Lock & Emit, for which Blueprint's stage pack has no phase or no work, was
-- emitted all the same; the work-order compiler refused the contract afterwards (seven of the eight builders have no
-- work item in the packs of 17 December), or built nothing for it and said nothing (a builder added to a Draft 1 to
-- Draft 2 / Draft 2 to Draft 3 contract). The app could not know: it holds the list of what can be ticked, not what
-- the pack has work for.
-- WHAT: three columns on intent_processes. Blueprint writes them at every pack push (automation/pack_sync.py ->
-- POST /api/processes); src/lib/emit-pack-check.ts reads them and Lock & Emit refuses, with a reason that names it,
-- a ticked key nothing would be built for.
--   pack_version    pack.json "pack_version" of the pack the record was made from
--   pack_keys       { "format": 1, "stage", "pack_version", "selection": true|false,
--                     "cards":    { "<key>": { "serves": bool, "by_room": bool } },
--                     "builders": { "<key>": { "serves": bool, "by_room": bool, "item": bool } } }
--   pack_synced_at  when the record was written
-- A process with no record refuses a package that ticks a card or a builder (the reason names the fix: a pack push).
-- A contract that ticks neither is never held up by the record.
-- Idempotent: a second run changes nothing. No row is added or removed.
-- To take it back: alter table public.intent_processes drop column if exists pack_keys, drop column if exists
--   pack_version, drop column if exists pack_synced_at;  (the app of before reads none of them)
alter table public.intent_processes add column if not exists pack_version integer;
alter table public.intent_processes add column if not exists pack_keys jsonb;
alter table public.intent_processes add column if not exists pack_synced_at timestamptz;
comment on column public.intent_processes.pack_keys is 'Pack record written by Blueprint (pack_sync.py, POST /api/processes): which sheet cards and builders the stage pack has work for. Read by src/lib/emit-pack-check.ts at Lock & Emit';

-- FILLED ONCE, so that no emit waits for Blueprint's first push: the records of the four processes that offer builders,
-- made on 17 December 2026 from Blueprint's packs (custom v2, d1_build v2, d1_to_d2 v1, d2_to_d3 v1) by the function
-- that pack_sync.py is to carry (pack_record). Only where no record is there yet; the next pack push replaces it.
update public.intent_processes set pack_version = 2, pack_synced_at = now(), pack_keys = '{"builders":{"builder-hybrid-framing-check":{"by_room":false,"item":false,"serves":true},"builder-interior-room-3d":{"by_room":true,"item":false,"serves":true},"builder-material-enscape":{"by_room":false,"item":false,"serves":true},"builder-model-tightener":{"by_room":false,"item":false,"serves":true},"builder-opening-schedule":{"by_room":false,"item":false,"serves":true},"builder-room-program-frank":{"by_room":false,"item":false,"serves":true},"builder-set-qa-packager":{"by_room":false,"item":true,"serves":true},"builder-site-grading":{"by_room":false,"item":false,"serves":true}},"cards":{"a100":{"by_room":false,"serves":true},"a100-1":{"by_room":false,"serves":true},"a100-2":{"by_room":false,"serves":true},"a101":{"by_room":false,"serves":true},"a102":{"by_room":false,"serves":true},"a103":{"by_room":false,"serves":true},"a105-a106":{"by_room":false,"serves":true},"a106-4":{"by_room":false,"serves":true},"a106-6-8":{"by_room":false,"serves":true},"a107":{"by_room":true,"serves":true},"a108-1":{"by_room":false,"serves":true},"a109-1":{"by_room":false,"serves":true},"a110":{"by_room":false,"serves":true}},"format":1,"pack_version":2,"selection":true,"stage":"custom"}'::jsonb
  where key = 'custom' and pack_keys is null;
update public.intent_processes set pack_version = 2, pack_synced_at = now(), pack_keys = '{"builders":{"builder-hybrid-framing-check":{"by_room":false,"item":false,"serves":true},"builder-interior-room-3d":{"by_room":true,"item":false,"serves":true},"builder-material-enscape":{"by_room":false,"item":false,"serves":true},"builder-model-tightener":{"by_room":false,"item":false,"serves":true},"builder-opening-schedule":{"by_room":false,"item":false,"serves":true},"builder-room-program-frank":{"by_room":false,"item":false,"serves":true},"builder-set-qa-packager":{"by_room":false,"item":true,"serves":true},"builder-site-grading":{"by_room":false,"item":false,"serves":true}},"cards":{"a100":{"by_room":false,"serves":true},"a100-2":{"by_room":false,"serves":true},"a101":{"by_room":false,"serves":true},"a102":{"by_room":false,"serves":true},"a103":{"by_room":false,"serves":true},"a105-a106":{"by_room":false,"serves":true}},"format":1,"pack_version":2,"selection":true,"stage":"d1_build"}'::jsonb
  where key = 'd1_build' and pack_keys is null;
update public.intent_processes set pack_version = 1, pack_synced_at = now(), pack_keys = '{"builders":{},"cards":{},"format":1,"pack_version":1,"selection":false,"stage":"d1_to_d2"}'::jsonb
  where key = 'd1_to_d2' and pack_keys is null;
update public.intent_processes set pack_version = 1, pack_synced_at = now(), pack_keys = '{"builders":{},"cards":{},"format":1,"pack_version":1,"selection":false,"stage":"d2_to_d3"}'::jsonb
  where key = 'd2_to_d3' and pack_keys is null;

-- PostgREST must see the new columns before the app selects them
notify pgrst, 'reload schema';
