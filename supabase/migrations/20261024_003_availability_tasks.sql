-- BO-005 / BO-006 : disponibilités, événements fixes, tâches

create table public.availability_rules (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  weekday smallint not null check (weekday between 1 and 7), -- 1 = lundi, 7 = dimanche
  start_time time not null,
  end_time time not null,
  valid_from date not null default current_date,
  valid_until date,
  rule_type text not null check (rule_type in
    ('work','school','transport','meal','sleep','sport','rest','personal','available')),
  timezone text not null default 'Europe/Paris',
  source text not null default 'manual',
  created_at timestamptz not null default now(),
  check (start_time <> end_time),
  check (valid_until is null or valid_until >= valid_from)
);

create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  event_type text not null check (event_type in
    ('school','work','appointment','transport','personal','unavailable')),
  start_at timestamptz not null,
  end_at timestamptz not null,
  timezone text not null default 'Europe/Paris',
  location text,
  source text not null default 'manual',
  import_id uuid,
  status text not null default 'confirmed' check (status in ('confirmed','cancelled')),
  created_at timestamptz not null default now(),
  check (end_at > start_at)
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid,
  product_id uuid,
  category_id uuid,
  title text not null,
  description text,
  expected_result text,
  priority smallint not null default 2 check (priority between 1 and 4), -- 1 = la plus haute
  estimated_minutes integer not null check (estimated_minutes between 5 and 1440),
  due_at timestamptz,
  status text not null default 'todo' check (status in
    ('todo','in_progress','done','postponed','cancelled')),
  recurrence_config jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, workspace_id),
  foreign key (project_id, workspace_id)
    references public.projects (id, workspace_id) on delete set null (project_id),
  foreign key (product_id, workspace_id)
    references public.products (id, workspace_id) on delete set null (product_id),
  foreign key (category_id, workspace_id)
    references public.categories (id, workspace_id) on delete set null (category_id)
);

create index on public.availability_rules (workspace_id, user_id);
create index on public.calendar_events (workspace_id, user_id, start_at);
create index on public.tasks (workspace_id, owner_user_id, status);
create index on public.tasks (due_at);

create function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger tasks_touch_updated_at
  before update on public.tasks
  for each row execute function public.touch_updated_at();

alter table public.availability_rules enable row level security;
alter table public.calendar_events enable row level security;
alter table public.tasks enable row level security;

-- Disponibilités et événements : privés à chaque utilisateur
-- (owner/admin peuvent les consulter pour le pilotage d'équipe)
create policy "availability_select" on public.availability_rules
  for select to authenticated
  using (public.is_workspace_member(workspace_id)
    and (user_id = auth.uid()
      or public.has_workspace_role(workspace_id, array['owner','admin'])));
create policy "availability_insert" on public.availability_rules
  for insert to authenticated
  with check (public.is_workspace_member(workspace_id) and user_id = auth.uid());
create policy "availability_update" on public.availability_rules
  for update to authenticated
  using (public.is_workspace_member(workspace_id) and user_id = auth.uid())
  with check (public.is_workspace_member(workspace_id) and user_id = auth.uid());
create policy "availability_delete" on public.availability_rules
  for delete to authenticated
  using (public.is_workspace_member(workspace_id) and user_id = auth.uid());

create policy "events_select" on public.calendar_events
  for select to authenticated
  using (public.is_workspace_member(workspace_id)
    and (user_id = auth.uid()
      or public.has_workspace_role(workspace_id, array['owner','admin'])));
create policy "events_insert" on public.calendar_events
  for insert to authenticated
  with check (public.is_workspace_member(workspace_id) and user_id = auth.uid());
create policy "events_update" on public.calendar_events
  for update to authenticated
  using (public.is_workspace_member(workspace_id) and user_id = auth.uid())
  with check (public.is_workspace_member(workspace_id) and user_id = auth.uid());
create policy "events_delete" on public.calendar_events
  for delete to authenticated
  using (public.is_workspace_member(workspace_id) and user_id = auth.uid());

-- Tâches : visibles par les membres, modifiables par leur responsable ou owner/admin
create policy "tasks_select" on public.tasks
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "tasks_insert" on public.tasks
  for insert to authenticated
  with check (public.is_workspace_member(workspace_id) and owner_user_id = auth.uid());
create policy "tasks_update" on public.tasks
  for update to authenticated
  using (public.is_workspace_member(workspace_id)
    and (owner_user_id = auth.uid()
      or public.has_workspace_role(workspace_id, array['owner','admin'])))
  with check (public.is_workspace_member(workspace_id)
    and (owner_user_id = auth.uid()
      or public.has_workspace_role(workspace_id, array['owner','admin'])));
create policy "tasks_delete" on public.tasks
  for delete to authenticated
  using (public.is_workspace_member(workspace_id)
    and (owner_user_id = auth.uid()
      or public.has_workspace_role(workspace_id, array['owner','admin'])));
