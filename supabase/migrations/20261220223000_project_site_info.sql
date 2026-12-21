-- SITE INFORMATION PER PROJECT (job siteinfo1app, 20 December 2026).
-- Holds one row per project for the Project Board "Site information" card:
--   1. Lot address: street, city, state, ZIP
--   2. Survey or plat: one uploaded file (picture or PDF), with when and who added it
--   3. Rough sketch: one uploaded picture (photo or scan of a hand drawing), with when and who added it
--
-- PRIVACY RULE:
--   - Files live in the PRIVATE bucket "intent-site-docs" (public = false, max 20 MB, PDF/PNG/JPEG/WEBP only).
--   - No direct anon or authenticated policy is opened on storage.objects for "intent-site-docs", so direct
--     browser/Storage API listing, public URLs, and cross-project object fetches are default-denied by RLS.
--   - All browser opens, downloads, and uploads go through /api/projects/[id]/site-info/[slot], which verifies
--     the signed-in session and project access before streaming with Cache-Control: private, no-store.
--   - Table RLS enforces the exact same project-access predicate via public.intent_can_access_project_site_info.
--
-- IDEMPOTENT: a second run changes nothing.

create table if not exists public.intent_project_site_info (
  project_id uuid primary key references public.intent_projects(id) on delete cascade,
  address_street text not null default '',
  address_city text not null default '',
  address_state text not null default '',
  address_zip text not null default '',
  address_updated_at timestamptz,
  address_updated_by text,
  survey_storage_path text,
  survey_file_name text,
  survey_mime_type text,
  survey_size_bytes integer,
  survey_uploaded_at timestamptz,
  survey_uploaded_by text,
  survey_uploaded_by_id uuid references auth.users(id) on delete set null,
  sketch_storage_path text,
  sketch_file_name text,
  sketch_mime_type text,
  sketch_size_bytes integer,
  sketch_uploaded_at timestamptz,
  sketch_uploaded_by text,
  sketch_uploaded_by_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.intent_project_site_info is 'Per-project Site information card on the Project Board: lot address, private survey/plat document, and private rough site sketch.';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'intent_project_site_info_survey_mime_check'
      and conrelid = 'public.intent_project_site_info'::regclass
  ) then
    alter table public.intent_project_site_info
      add constraint intent_project_site_info_survey_mime_check
      check (survey_mime_type is null or survey_mime_type in ('application/pdf', 'image/png', 'image/jpeg', 'image/webp'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'intent_project_site_info_sketch_mime_check'
      and conrelid = 'public.intent_project_site_info'::regclass
  ) then
    alter table public.intent_project_site_info
      add constraint intent_project_site_info_sketch_mime_check
      check (sketch_mime_type is null or sketch_mime_type in ('image/png', 'image/jpeg', 'image/webp'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'intent_project_site_info_survey_size_check'
      and conrelid = 'public.intent_project_site_info'::regclass
  ) then
    alter table public.intent_project_site_info
      add constraint intent_project_site_info_survey_size_check
      check (survey_size_bytes is null or (survey_size_bytes > 0 and survey_size_bytes <= 20971520));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'intent_project_site_info_sketch_size_check'
      and conrelid = 'public.intent_project_site_info'::regclass
  ) then
    alter table public.intent_project_site_info
      add constraint intent_project_site_info_sketch_size_check
      check (sketch_size_bytes is null or (sketch_size_bytes > 0 and sketch_size_bytes <= 20971520));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'intent_project_site_info_survey_path_check'
      and conrelid = 'public.intent_project_site_info'::regclass
  ) then
    alter table public.intent_project_site_info
      add constraint intent_project_site_info_survey_path_check
      check (
        survey_storage_path is null
        or (
          split_part(survey_storage_path, '/', 1) = project_id::text
          and split_part(survey_storage_path, '/', 2) = 'survey'
          and split_part(survey_storage_path, '/', 3) <> ''
          and position('..' in survey_storage_path) = 0
        )
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'intent_project_site_info_sketch_path_check'
      and conrelid = 'public.intent_project_site_info'::regclass
  ) then
    alter table public.intent_project_site_info
      add constraint intent_project_site_info_sketch_path_check
      check (
        sketch_storage_path is null
        or (
          split_part(sketch_storage_path, '/', 1) = project_id::text
          and split_part(sketch_storage_path, '/', 2) = 'sketch'
          and split_part(sketch_storage_path, '/', 3) <> ''
          and position('..' in sketch_storage_path) = 0
        )
      );
  end if;
end $$;

create or replace function public.intent_can_access_project_site_info(target_project_id uuid)
returns boolean
language sql
stable
security invoker
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.intent_projects p
      where p.id = target_project_id
        and (
          p.created_by = auth.uid()
          or exists (
            select 1
            from public.intent_approvers a
            where a.user_id = auth.uid()
          )
        )
    );
$$;

alter table public.intent_project_site_info enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on public.intent_project_site_info from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'grant select, insert, update, delete on public.intent_project_site_info to authenticated';
    execute 'grant execute on function public.intent_can_access_project_site_info(uuid) to authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant all on public.intent_project_site_info to service_role';
    execute 'grant execute on function public.intent_can_access_project_site_info(uuid) to service_role';
  end if;
end $$;

drop policy if exists "intent site info: project access" on public.intent_project_site_info;
create policy "intent site info: project access" on public.intent_project_site_info
  for all to authenticated
  using (public.intent_can_access_project_site_info(project_id))
  with check (public.intent_can_access_project_site_info(project_id));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'intent-site-docs',
  'intent-site-docs',
  false,
  20971520,
  array['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

do $$
declare
  is_pub boolean;
begin
  select b.public into is_pub
  from storage.buckets b
  where b.id = 'intent-site-docs';

  if is_pub is distinct from false then
    raise exception 'expected private storage bucket intent-site-docs (public=false), found public=%', is_pub;
  end if;
end $$;

notify pgrst, 'reload schema';
