-- THE OWNER'S CHANNEL, STORED ON THE PROJECT (17 December 2026).
-- WHY: whose project an emit is decides the lane its run starts on (Michael's: emit is the go; Mitch's: his go) and the
-- channel its notices go to. Until now the app worked it out at every use: who created the project -> that user's
-- email -> the person the portal has under that email -> the Blueprint channel named for that person. One row of the
-- portal's list of users, read at every emit and every contract fetch, decided it (job 2 of 16 December, report part 3).
-- WHAT: one column. The app reads it first (src/lib/owner-channel.ts); the look-up stays only as a fall-back for a
-- project that stores none, and is reported when it is used. A new project is created with it (src/app/actions.ts).
--   owner_channel  the Blueprint channel of the project's owner, as the portal names it (blueprint-michael,
--                  blueprint-mitch). NULL only on a project made before this migration and not filled yet.
-- FILLED ONCE, AFTER THE DEPLOY, BY THE APP: the look-up reads the portal, which is another database, so this file
-- cannot fill the column. With the app of 17 December deployed, run once (the answer lists what was filled and what
-- was not):
--   POST /api/projects/owner-channel   header x-prefill-secret, body {}          (body {"dry": true} writes nothing)
-- and for each project it lists under not_found:
--   POST /api/projects/owner-channel   body {"project_id": "<id>", "channel": "blueprint-michael"}
-- THE ORDER: the deploy applies this file with the app of 17 December; then the fill. The trigger that refuses a new
-- project without the channel is a second, later change (LATER_second_change/ of the hand-over), not part of this one.
-- The column is nullable and has no default: the app of before, which does not write it, creates projects as before.
-- Idempotent: a second run changes nothing.
-- To take it back: alter table public.intent_projects drop constraint if exists intent_projects_owner_channel_shape;
--   alter table public.intent_projects drop column if exists owner_channel;  (deploy the app of before first: the app
--   of 17 December reads a database without the column, but its createProject writes the column)
alter table public.intent_projects add column if not exists owner_channel text;
comment on column public.intent_projects.owner_channel is 'The Blueprint channel of the project''s owner (blueprint-michael, blueprint-mitch): the lane of its runs and the channel of its notices. Set when the project is created; read by src/lib/owner-channel.ts';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'intent_projects_owner_channel_shape' and conrelid = 'public.intent_projects'::regclass) then
    alter table public.intent_projects add constraint intent_projects_owner_channel_shape
      check (owner_channel is null or owner_channel ~ '^blueprint-[a-z0-9][a-z0-9-]*$');
  end if;
end $$;

-- PostgREST must see the new column before the app writes it
notify pgrst, 'reload schema';
