-- Complète la V1 sans renommer les tables déjà utilisées.
-- Un prospect reste un compte + une opportunité, pour ne pas compter deux fois
-- la même entreprise. Un client est un compte gagné ou abonné.

alter table public.objectives alter column owner_user_id drop not null;
alter table public.objectives add column if not exists created_by uuid references auth.users(id);
update public.objectives set created_by = owner_user_id where created_by is null;

alter table public.opportunities add column if not exists source text;
alter table public.opportunities add column if not exists qualification text;
alter table public.opportunities add column if not exists next_action_at timestamptz;

alter table public.subscriptions add column if not exists discount_cents integer not null default 0;
alter table public.subscriptions add column if not exists source text;
alter table public.subscriptions drop constraint if exists subscriptions_discount_cents_check;
alter table public.subscriptions add constraint subscriptions_discount_cents_check check (discount_cents >= 0);
alter table public.subscriptions drop constraint if exists subscriptions_status_check;
alter table public.subscriptions add constraint subscriptions_status_check check (status in (
  'trial','active','past_due','suspended','paused','cancelled','expired'
));

alter table public.commercial_activities drop constraint if exists commercial_activities_activity_type_check;
alter table public.commercial_activities add constraint commercial_activities_activity_type_check check (activity_type in (
  'contact','call','email','message','response','meeting','demo','trial','follow_up','note'
));

alter table public.schedule_imports add column if not exists storage_path text;
alter table public.schedule_imports add column if not exists extracted_data jsonb not null default '[]'::jsonb;
alter table public.schedule_imports add column if not exists validated_at timestamptz;
alter table public.schedule_imports drop constraint if exists schedule_imports_status_check;
alter table public.schedule_imports add constraint schedule_imports_status_check check (status in (
  'uploaded','processing','review_required','validated','confirmed','rejected','failed'
));

-- Historique des changements de tâche
create table public.task_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  actor_user_id uuid,
  event_type text not null,
  previous_value jsonb,
  new_value jsonb,
  created_at timestamptz not null default now()
);

create index on public.task_events (task_id, created_at);

create function public.log_task_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  kind text;
begin
  if tg_op = 'INSERT' then
    insert into public.task_events (workspace_id, task_id, actor_user_id, event_type, new_value)
    values (
      new.workspace_id, new.id, auth.uid(), 'created',
      jsonb_build_object('status', new.status, 'title', new.title, 'priority', new.priority)
    );
    return new;
  end if;

  if new.status is distinct from old.status then
    kind := 'status';
  elsif new.priority is distinct from old.priority
     or new.estimated_minutes is distinct from old.estimated_minutes
     or new.due_at is distinct from old.due_at
     or new.title is distinct from old.title then
    kind := 'updated';
  else
    return new;
  end if;

  insert into public.task_events (
    workspace_id, task_id, actor_user_id, event_type, previous_value, new_value
  ) values (
    new.workspace_id, new.id, auth.uid(), kind,
    jsonb_build_object(
      'status', old.status, 'priority', old.priority,
      'estimated_minutes', old.estimated_minutes, 'due_at', old.due_at, 'title', old.title
    ),
    jsonb_build_object(
      'status', new.status, 'priority', new.priority,
      'estimated_minutes', new.estimated_minutes, 'due_at', new.due_at, 'title', new.title
    )
  );
  return new;
end;
$$;

create trigger tasks_log_event
  after insert or update on public.tasks
  for each row execute function public.log_task_event();

-- Une tâche hebdomadaire terminée ouvre la suivante. Le sommeil et les shifts
-- ne sont pas concernés : seules les tâches portent une récurrence.
create function public.spawn_weekly_task()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op <> 'UPDATE' then
    return new;
  end if;
  if new.status = 'done'
     and old.status is distinct from 'done'
     and coalesce(new.recurrence_config->>'freq', '') = 'weekly'
  then
    insert into public.tasks (
      workspace_id, owner_user_id, project_id, product_id, category_id,
      title, description, expected_result, priority, estimated_minutes,
      due_at, status, recurrence_config
    ) values (
      new.workspace_id, new.owner_user_id, new.project_id, new.product_id, new.category_id,
      new.title, new.description, new.expected_result, new.priority, new.estimated_minutes,
      coalesce(new.due_at, now()) + interval '7 days',
      'todo',
      new.recurrence_config
    );
  end if;
  return new;
end;
$$;

create trigger tasks_spawn_weekly
  after update of status on public.tasks
  for each row execute function public.spawn_weekly_task();

-- Sessions de temps. Une session ouverte ou qui chevauche une autre est refusée.
create table public.time_entries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid references public.tasks(id) on delete set null,
  plan_assignment_id uuid references public.plan_task_assignments(id) on delete set null,
  start_at timestamptz not null,
  end_at timestamptz,
  duration_minutes integer,
  entry_source text not null check (entry_source in ('manual','timer')),
  notes text,
  created_at timestamptz not null default now(),
  check (end_at is null or end_at > start_at),
  check (duration_minutes is null or duration_minutes >= 0)
);

create index on public.time_entries (user_id, start_at);

create function public.guard_time_entry()
returns trigger
language plpgsql
as $$
begin
  if new.end_at is not null and new.duration_minutes is null then
    new.duration_minutes := greatest(1, round(extract(epoch from (new.end_at - new.start_at)) / 60.0));
  end if;
  if exists (
    select 1 from public.time_entries
    where user_id = new.user_id
      and id is distinct from new.id
      and start_at < coalesce(new.end_at, 'infinity'::timestamptz)
      and coalesce(end_at, 'infinity'::timestamptz) > new.start_at
  ) then
    raise exception 'Ce créneau chevauche un temps déjà saisi';
  end if;
  return new;
end;
$$;

create trigger time_entries_guard
  before insert or update on public.time_entries
  for each row execute function public.guard_time_entry();

create table public.subscription_changes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  actor_user_id uuid,
  previous_value jsonb,
  new_value jsonb,
  created_at timestamptz not null default now()
);

create index on public.subscription_changes (subscription_id, created_at);

create function public.log_subscription_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.subscription_changes (workspace_id, subscription_id, actor_user_id, new_value)
    values (
      new.workspace_id, new.id, auth.uid(),
      jsonb_build_object(
        'status', new.status, 'amount_cents', new.amount_cents,
        'discount_cents', new.discount_cents, 'billing_interval', new.billing_interval
      )
    );
    return new;
  end if;
  if new.status is distinct from old.status
     or new.amount_cents is distinct from old.amount_cents
     or new.discount_cents is distinct from old.discount_cents
     or new.billing_interval is distinct from old.billing_interval
  then
    insert into public.subscription_changes (
      workspace_id, subscription_id, actor_user_id, previous_value, new_value
    ) values (
      new.workspace_id, new.id, auth.uid(),
      jsonb_build_object(
        'status', old.status, 'amount_cents', old.amount_cents,
        'discount_cents', old.discount_cents, 'billing_interval', old.billing_interval
      ),
      jsonb_build_object(
        'status', new.status, 'amount_cents', new.amount_cents,
        'discount_cents', new.discount_cents, 'billing_interval', new.billing_interval
      )
    );
  end if;
  return new;
end;
$$;

create trigger subscriptions_log_change
  after insert or update on public.subscriptions
  for each row execute function public.log_subscription_change();

insert into storage.buckets (id, name, public)
values ('schedule-imports', 'schedule-imports', false)
on conflict (id) do nothing;

drop policy if exists "schedule_imports_storage_select" on storage.objects;
drop policy if exists "schedule_imports_storage_insert" on storage.objects;
drop policy if exists "schedule_imports_storage_delete" on storage.objects;

create policy "schedule_imports_storage_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'schedule-imports'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
create policy "schedule_imports_storage_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'schedule-imports'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
create policy "schedule_imports_storage_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'schedule-imports'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

alter table public.task_events enable row level security;
alter table public.time_entries enable row level security;
alter table public.subscription_changes enable row level security;

create policy "task_events_select" on public.task_events
  for select to authenticated using (public.is_workspace_member(workspace_id));

create policy "time_entries_select" on public.time_entries
  for select to authenticated
  using (public.is_workspace_member(workspace_id)
    and (user_id = auth.uid() or public.has_workspace_role(workspace_id, array['owner','admin'])));
create policy "time_entries_insert" on public.time_entries
  for insert to authenticated
  with check (public.is_workspace_member(workspace_id) and user_id = auth.uid());
create policy "time_entries_update" on public.time_entries
  for update to authenticated
  using (public.is_workspace_member(workspace_id) and user_id = auth.uid())
  with check (public.is_workspace_member(workspace_id) and user_id = auth.uid());
create policy "time_entries_delete" on public.time_entries
  for delete to authenticated
  using (public.is_workspace_member(workspace_id) and user_id = auth.uid());

create policy "subscription_changes_select" on public.subscription_changes
  for select to authenticated using (public.is_workspace_member(workspace_id));

drop policy if exists "objectives_insert" on public.objectives;
create policy "objectives_insert" on public.objectives
  for insert to authenticated
  with check (
    public.is_workspace_member(workspace_id)
    and created_by = auth.uid()
    and (owner_user_id is null or owner_user_id = auth.uid())
  );

drop policy if exists "objectives_update" on public.objectives;
create policy "objectives_update" on public.objectives
  for update to authenticated
  using (
    public.is_workspace_member(workspace_id)
    and (
      owner_user_id = auth.uid()
      or owner_user_id is null
      or public.has_workspace_role(workspace_id, array['owner','admin'])
    )
  )
  with check (
    public.is_workspace_member(workspace_id)
    and (owner_user_id is null or owner_user_id = auth.uid()
      or public.has_workspace_role(workspace_id, array['owner','admin']))
  );
