-- BO-009 : plannings hebdomadaires versionnés et blocs planifiés

create table public.weekly_plans (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  week_start date not null,
  version integer not null check (version >= 1),
  status text not null default 'draft'
    check (status in ('draft','proposed','validated','archived')),
  generation_config jsonb not null default '{}'::jsonb,
  engine_version text,
  result jsonb not null default '{}'::jsonb, -- tâches non placées, avertissements, charge
  generated_at timestamptz not null default now(),
  validated_at timestamptz,
  created_at timestamptz not null default now(),
  unique (workspace_id, user_id, week_start, version),
  unique (id, workspace_id),
  check (extract(isodow from week_start) = 1) -- toujours un lundi
);

create table public.plan_task_assignments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  weekly_plan_id uuid not null,
  task_id uuid not null,
  scheduled_start timestamptz not null,
  scheduled_end timestamptz not null,
  assignment_status text not null default 'planned'
    check (assignment_status in ('planned','done','skipped','moved')),
  placement_reason text,
  created_at timestamptz not null default now(),
  check (scheduled_end > scheduled_start),
  foreign key (weekly_plan_id, workspace_id)
    references public.weekly_plans (id, workspace_id) on delete cascade,
  foreign key (task_id, workspace_id)
    references public.tasks (id, workspace_id) on delete cascade
);

create index on public.weekly_plans (workspace_id, user_id, week_start);
create index on public.plan_task_assignments (weekly_plan_id);
create index on public.plan_task_assignments (task_id);

-- Un planning validé est protégé : seul l'archivage est permis
create function public.protect_validated_plan()
returns trigger
language plpgsql
as $$
begin
  if old.status = 'validated' then
    if new.status not in ('validated', 'archived')
       or new.week_start <> old.week_start
       or new.version <> old.version
       or new.generation_config is distinct from old.generation_config
       or new.result is distinct from old.result then
      raise exception 'Un planning validé ne peut pas être modifié, seulement archivé';
    end if;
  end if;
  return new;
end;
$$;

create trigger weekly_plans_protect_validated
  before update on public.weekly_plans
  for each row execute function public.protect_validated_plan();

alter table public.weekly_plans enable row level security;
alter table public.plan_task_assignments enable row level security;

create policy "plans_select" on public.weekly_plans
  for select to authenticated
  using (public.is_workspace_member(workspace_id)
    and (user_id = auth.uid()
      or public.has_workspace_role(workspace_id, array['owner','admin'])));
create policy "plans_insert" on public.weekly_plans
  for insert to authenticated
  with check (public.is_workspace_member(workspace_id)
    and user_id = auth.uid()
    and status in ('draft','proposed'));
create policy "plans_update" on public.weekly_plans
  for update to authenticated
  using (public.is_workspace_member(workspace_id) and user_id = auth.uid())
  with check (public.is_workspace_member(workspace_id) and user_id = auth.uid());
create policy "plans_delete" on public.weekly_plans
  for delete to authenticated
  using (public.is_workspace_member(workspace_id)
    and user_id = auth.uid()
    and status in ('draft','proposed'));

create policy "assignments_select" on public.plan_task_assignments
  for select to authenticated
  using (public.is_workspace_member(workspace_id)
    and exists (
      select 1 from public.weekly_plans p
      where p.id = weekly_plan_id and p.workspace_id = workspace_id));

-- Les blocs ne se modifient que tant que le planning n'est pas validé
create policy "assignments_insert" on public.plan_task_assignments
  for insert to authenticated
  with check (exists (
    select 1 from public.weekly_plans p
    where p.id = weekly_plan_id and p.workspace_id = workspace_id
      and p.user_id = auth.uid() and p.status in ('draft','proposed')));
create policy "assignments_update" on public.plan_task_assignments
  for update to authenticated
  using (exists (
    select 1 from public.weekly_plans p
    where p.id = weekly_plan_id and p.workspace_id = workspace_id
      and p.user_id = auth.uid() and p.status in ('draft','proposed')))
  with check (exists (
    select 1 from public.weekly_plans p
    where p.id = weekly_plan_id and p.workspace_id = workspace_id
      and p.user_id = auth.uid() and p.status in ('draft','proposed')));
create policy "assignments_delete" on public.plan_task_assignments
  for delete to authenticated
  using (exists (
    select 1 from public.weekly_plans p
    where p.id = weekly_plan_id and p.workspace_id = workspace_id
      and p.user_id = auth.uid() and p.status in ('draft','proposed')));
