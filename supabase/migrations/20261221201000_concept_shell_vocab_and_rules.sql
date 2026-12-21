-- Register structure.shell_create vocabulary kind and the four B0 shell.* model rules
-- (job conceptwire1app / conceptapprelease1, 21 December 2026).
-- Idempotent: both statements use ON CONFLICT DO NOTHING so a second run changes nothing.

-- 1. Vocabulary kind: structure.shell_create in public.intent_kinds
insert into public.intent_kinds (
  kind,
  family,
  label,
  description,
  executable,
  status,
  stage_scope,
  active,
  sort_order,
  bridge_commands,
  locked_build,
  locked_at,
  status_note,
  backing,
  recipe,
  target_need,
  params,
  params_note
) values (
  'structure.shell_create',
  'structure',
  $v$Concept shell: create$v$,
  $v$Create levels, floor and porch slabs, exterior and interior walls, house and porch roofs with wall-to-roof attachment, and rooms from the approved CONCEPT file.$v$,
  true,
  'locked',
  'd1_build',
  true,
  205,
  '["revit.create_level","revit.create_floor","revit.set_parameter_value","revit.create_wall","revit.create_roof","revit.attach_walls_to_roof","revit.invoke_method","revit.create_room","revit.get_room_boundary"]'::jsonb,
  'f98f724',
  now(),
  null,
  'command',
  null,
  'none',
  null,
  null
)
on conflict (kind) do nothing;

-- 2. Four B0 shell readback checks in public.intent_model_rules
insert into public.intent_model_rules (
  rule_key,
  description,
  status,
  kinds,
  params,
  checker,
  checker_status,
  source,
  version,
  proposed_by,
  decided_by_email,
  decided_at,
  decision_note
) values
  (
    'shell.levels_match_concept',
    $v$Every storey in the approved CONCEPT file has a matching Revit level at its exact elevation.$v$,
    'proposed',
    array['structure.shell_create']::text[],
    '{}'::jsonb,
    $v$automation/revit_concept_shell.py --check (passes its tests on prepared data; not yet run on a model)$v$,
    'tool',
    $v$stages/d1_build/pack.json phase B0$v$,
    1,
    'blueprint',
    null,
    null,
    null
  ),
  (
    'shell.footprint_within_1in_of_concept',
    $v$Every exterior wall segment of each storey matches the approved CONCEPT envelope within 1 in.$v$,
    'proposed',
    array['structure.shell_create']::text[],
    '{}'::jsonb,
    $v$automation/revit_concept_shell.py --check (passes its tests on prepared data; not yet run on a model)$v$,
    'tool',
    $v$stages/d1_build/pack.json phase B0$v$,
    1,
    'blueprint',
    null,
    null,
    null
  ),
  (
    'shell.rooms_enclosed',
    $v$Every room in the approved CONCEPT file exists once in the model with a positive enclosed area, a closed boundary loop, and its concept interior point inside that boundary.$v$,
    'proposed',
    array['structure.shell_create']::text[],
    '{}'::jsonb,
    $v$automation/revit_concept_shell.py --check (passes its tests on prepared data; not yet run on a model)$v$,
    'tool',
    $v$stages/d1_build/pack.json phase B0$v$,
    1,
    'blueprint',
    null,
    null,
    null
  ),
  (
    'shell.walls_attached_to_roof',
    $v$Every house and covered-porch roof covers its CONCEPT footprint at its storey wall-top elevation, and every wall under a house roof is top-attached within the roof elevation bounds.$v$,
    'proposed',
    array['structure.shell_create']::text[],
    '{}'::jsonb,
    $v$automation/revit_concept_shell.py --check (passes its tests on prepared data; not yet run on a model)$v$,
    'tool',
    $v$stages/d1_build/pack.json phase B0$v$,
    1,
    'blueprint',
    null,
    null,
    null
  )
on conflict (rule_key) do nothing;
