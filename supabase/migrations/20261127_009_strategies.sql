-- ============================================================
-- 009 — Stratégies : expériences, points d'étape, journal de décisions,
--        et objectifs reliés à une métrique calculée.
-- Migration additive : aucune donnée existante n'est modifiée.
-- ============================================================

-- Métriques calculées automatiquement à partir des données de HANUP OS.
--   commercial_actions : actions commerciales (filtre facultatif : produit, types d'activité)
--   new_prospects      : opportunités créées (filtre : produit)
--   trials_started     : opportunités passées à l'étape « essai » (filtre : produit)
--   deals_won          : opportunités passées à « gagné » (filtre : produit)
--   tasks_done         : tâches terminées (filtre : produit)
--   focus_minutes      : minutes de focus sur des tâches (filtre : produit)
--   income_cents       : entrées d'argent (filtre : source de revenu)
--   manual             : dernière valeur saisie dans un point d'étape

-- ---------- Expériences ----------
create table public.experiments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (length(btrim(title)) > 0),
  product_id uuid,
  hypothesis text not null,
  action_plan text,
  metric_key text not null check (metric_key in (
    'commercial_actions','new_prospects','trials_started','deals_won',
    'tasks_done','focus_minutes','income_cents','manual')),
  metric_filter jsonb not null default '{}'::jsonb,
  metric_label text,
  target_value numeric not null check (target_value > 0),
  start_date date not null default current_date,
  end_date date not null,
  budget_minutes integer check (budget_minutes is null or budget_minutes > 0),
  budget_cents bigint check (budget_cents is null or budget_cents > 0),
  status text not null default 'active' check (status in ('active','closed')),
  verdict text check (verdict in ('continue','adjust','stop')),
  verdict_reason text,
  final_value numeric,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, workspace_id),
  check (end_date >= start_date),
  check (status = 'active' or (verdict is not null and closed_at is not null)),
  foreign key (product_id, workspace_id)
    references public.products (id, workspace_id) on delete set null (product_id)
);

create index on public.experiments (workspace_id, owner_user_id, status);

create trigger experiments_touch_updated_at
  before update on public.experiments
  for each row execute function public.touch_updated_at();

-- Règle de pilotage : au plus 3 expériences actives par personne.
create function public.enforce_active_experiment_limit()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status = 'active' and (
    select count(*) from public.experiments e
    where e.owner_user_id = new.owner_user_id
      and e.workspace_id = new.workspace_id
      and e.status = 'active'
      and e.id <> new.id
  ) >= 3 then
    raise exception 'Trois expériences sont déjà actives : tranche-en une avant d''en lancer une autre.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger experiments_active_limit
  before insert or update of status on public.experiments
  for each row execute function public.enforce_active_experiment_limit();

-- ---------- Points d'étape ----------
create table public.experiment_checkins (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  experiment_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  checkin_date date not null default current_date,
  value numeric,
  note text,
  created_at timestamptz not null default now(),
  foreign key (experiment_id, workspace_id)
    references public.experiments (id, workspace_id) on delete cascade,
  check (value is not null or (note is not null and length(btrim(note)) > 0))
);

create index on public.experiment_checkins (experiment_id, checkin_date);

-- ---------- Journal de décisions ----------
create table public.decisions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  decided_on date not null default current_date,
  subject text not null default 'Général',
  decision text not null check (length(btrim(decision)) > 0),
  reason text,
  experiment_id uuid,
  review_on date,
  status text not null default 'active' check (status in ('active','reviewed','replaced')),
  review_note text,
  created_at timestamptz not null default now(),
  foreign key (experiment_id, workspace_id)
    references public.experiments (id, workspace_id) on delete set null (experiment_id)
);

create index on public.decisions (workspace_id, decided_on desc);

-- ---------- Objectifs reliés à une métrique ----------
alter table public.objectives add column if not exists metric_key text
  check (metric_key is null or metric_key in (
    'commercial_actions','new_prospects','trials_started','deals_won',
    'tasks_done','focus_minutes','income_cents'));
alter table public.objectives add column if not exists metric_filter jsonb not null default '{}'::jsonb;

-- ---------- Sécurité ----------
-- Visibles par les membres du workspace ; modifiables par leur auteur (ou owner / admin).
alter table public.experiments enable row level security;
alter table public.experiment_checkins enable row level security;
alter table public.decisions enable row level security;

create policy "experiments_select" on public.experiments
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "experiments_insert" on public.experiments
  for insert to authenticated
  with check (public.is_workspace_member(workspace_id) and owner_user_id = auth.uid());
create policy "experiments_update" on public.experiments
  for update to authenticated
  using (public.is_workspace_member(workspace_id)
    and (owner_user_id = auth.uid() or public.has_workspace_role(workspace_id, array['owner','admin'])))
  with check (public.is_workspace_member(workspace_id)
    and (owner_user_id = auth.uid() or public.has_workspace_role(workspace_id, array['owner','admin'])));
create policy "experiments_delete" on public.experiments
  for delete to authenticated
  using (public.is_workspace_member(workspace_id)
    and (owner_user_id = auth.uid() or public.has_workspace_role(workspace_id, array['owner','admin'])));

create policy "experiment_checkins_select" on public.experiment_checkins
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "experiment_checkins_insert" on public.experiment_checkins
  for insert to authenticated
  with check (public.is_workspace_member(workspace_id) and user_id = auth.uid());
create policy "experiment_checkins_update" on public.experiment_checkins
  for update to authenticated
  using (public.is_workspace_member(workspace_id) and user_id = auth.uid())
  with check (public.is_workspace_member(workspace_id) and user_id = auth.uid());
create policy "experiment_checkins_delete" on public.experiment_checkins
  for delete to authenticated
  using (public.is_workspace_member(workspace_id) and user_id = auth.uid());

create policy "decisions_select" on public.decisions
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "decisions_insert" on public.decisions
  for insert to authenticated
  with check (public.is_workspace_member(workspace_id) and user_id = auth.uid());
create policy "decisions_update" on public.decisions
  for update to authenticated
  using (public.is_workspace_member(workspace_id)
    and (user_id = auth.uid() or public.has_workspace_role(workspace_id, array['owner','admin'])))
  with check (public.is_workspace_member(workspace_id)
    and (user_id = auth.uid() or public.has_workspace_role(workspace_id, array['owner','admin'])));
create policy "decisions_delete" on public.decisions
  for delete to authenticated
  using (public.is_workspace_member(workspace_id)
    and (user_id = auth.uid() or public.has_workspace_role(workspace_id, array['owner','admin'])));
