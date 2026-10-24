-- Objectifs, bilans, CRM, abonnements, invitations, imports.
-- Aucune donnée existante n'est supprimée.

alter table public.products
  add column if not exists kpi_definitions jsonb not null default '[]'::jsonb;

alter table public.tasks
  add column if not exists completed_at timestamptz;

create or replace function public.set_task_completed_at()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'done' then
    if tg_op = 'INSERT' or old.status is distinct from 'done' then
      new.completed_at = coalesce(new.completed_at, now());
    end if;
  else
    new.completed_at = null;
  end if;
  return new;
end;
$$;

create trigger tasks_set_completed_at
  before insert or update of status on public.tasks
  for each row execute function public.set_task_completed_at();

-- Objectifs mesurables
create table public.objectives (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid,
  project_id uuid,
  title text not null,
  description text,
  horizon text not null check (horizon in
    ('daily','weekly','monthly','commercial','development','study','personal')),
  metric_name text,
  target_value numeric,
  current_value numeric not null default 0,
  unit text,
  period_start date,
  period_end date,
  status text not null default 'active'
    check (status in ('active','achieved','missed','archived')),
  created_at timestamptz not null default now(),
  check (period_end is null or period_start is null or period_end >= period_start),
  check (target_value is null or target_value >= 0),
  foreign key (product_id, workspace_id)
    references public.products (id, workspace_id) on delete set null (product_id),
  foreign key (project_id, workspace_id)
    references public.projects (id, workspace_id) on delete set null (project_id)
);

-- Bilan quotidien : une ligne par personne et par jour
create table public.daily_reviews (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  review_date date not null,
  planned_minutes integer not null default 0 check (planned_minutes >= 0),
  actual_minutes integer not null default 0 check (actual_minutes >= 0),
  focus_minutes integer not null default 0 check (focus_minutes >= 0),
  commercial_actions text,
  blockers text,
  variance_reason text,
  energy smallint check (energy is null or energy between 1 and 5),
  lesson text,
  tomorrow_priority text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, user_id, review_date)
);

create table public.daily_review_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  review_id uuid not null references public.daily_reviews(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  actual_minutes integer not null default 0 check (actual_minutes >= 0),
  completed boolean not null default false,
  unique (review_id, task_id)
);

-- Chronomètre facultatif. Le temps manuel du bilan reste la source des KPI
-- lorsqu'il est renseigné, pour éviter un double comptage.
create table public.focus_sessions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid references public.tasks(id) on delete set null,
  started_at timestamptz not null,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  check (ended_at is null or ended_at > started_at)
);

create function public.prevent_focus_overlap()
returns trigger
language plpgsql
as $$
begin
  if exists (
    select 1 from public.focus_sessions
    where user_id = new.user_id
      and id is distinct from new.id
      and started_at < coalesce(new.ended_at, 'infinity'::timestamptz)
      and coalesce(ended_at, 'infinity'::timestamptz) > new.started_at
  ) then
    raise exception 'Cette session chevauche une session focus déjà enregistrée';
  end if;
  return new;
end;
$$;

create trigger focus_sessions_no_overlap
  before insert or update on public.focus_sessions
  for each row execute function public.prevent_focus_overlap();

-- CRM
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  kind text not null default 'company' check (kind in ('company','person')),
  notes text,
  created_at timestamptz not null default now(),
  unique (id, workspace_id)
);

create unique index accounts_name_unique
  on public.accounts (workspace_id, lower(name));

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  account_id uuid not null,
  name text not null,
  email text,
  phone text,
  role_title text,
  created_at timestamptz not null default now(),
  foreign key (account_id, workspace_id)
    references public.accounts (id, workspace_id) on delete cascade
);

create table public.opportunities (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  account_id uuid not null,
  product_id uuid,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  stage text not null default 'identifie' check (stage in (
    'identifie','a_contacter','contacte','reponse','qualifie',
    'rdv','demo','essai','gagne','perdu')),
  lost_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  won_at timestamptz,
  lost_at timestamptz,
  unique (id, workspace_id),
  check (stage <> 'perdu' or (lost_reason is not null and length(btrim(lost_reason)) > 0)),
  foreign key (account_id, workspace_id)
    references public.accounts (id, workspace_id) on delete cascade,
  foreign key (product_id, workspace_id)
    references public.products (id, workspace_id) on delete set null (product_id)
);

create table public.opportunity_stage_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  opportunity_id uuid not null,
  from_stage text,
  to_stage text not null,
  changed_at timestamptz not null default now(),
  changed_by uuid,
  foreign key (opportunity_id, workspace_id)
    references public.opportunities (id, workspace_id) on delete cascade
);

-- BEFORE : dates de gain / perte. AFTER : historique, une fois la ligne insérée.
create function public.prepare_opportunity_stage()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' and new.stage is not distinct from old.stage then
    new.updated_at = now();
    return new;
  end if;
  if new.stage = 'gagne' then
    new.won_at = coalesce(new.won_at, now());
    new.lost_at = null;
    new.lost_reason = null;
  elsif new.stage = 'perdu' then
    new.lost_at = coalesce(new.lost_at, now());
    new.won_at = null;
  else
    new.won_at = null;
    new.lost_at = null;
  end if;
  new.updated_at = now();
  return new;
end;
$$;

create function public.log_opportunity_stage()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and new.stage is not distinct from old.stage then
    return null;
  end if;
  insert into public.opportunity_stage_events
    (workspace_id, opportunity_id, from_stage, to_stage, changed_by)
  values (
    new.workspace_id,
    new.id,
    case when tg_op = 'UPDATE' then old.stage else null end,
    new.stage,
    auth.uid()
  );
  return null;
end;
$$;

create trigger opportunities_prepare_stage
  before insert or update on public.opportunities
  for each row execute function public.prepare_opportunity_stage();

create trigger opportunities_log_stage
  after insert or update on public.opportunities
  for each row execute function public.log_opportunity_stage();

create table public.commercial_activities (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  account_id uuid not null,
  opportunity_id uuid,
  product_id uuid,
  user_id uuid not null references auth.users(id) on delete cascade,
  activity_type text not null check (activity_type in
    ('contact','response','meeting','demo','trial','note')),
  happened_at timestamptz not null default now(),
  summary text not null,
  next_action text,
  next_action_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (account_id, workspace_id)
    references public.accounts (id, workspace_id) on delete cascade,
  foreign key (opportunity_id, workspace_id)
    references public.opportunities (id, workspace_id) on delete set null (opportunity_id),
  foreign key (product_id, workspace_id)
    references public.products (id, workspace_id) on delete set null (product_id)
);

-- Montant récurrent saisi, pas un encaissement.
-- MRR = amount_cents si mensuel, amount_cents/12 si annuel.
-- Un essai ne compte pas dans le MRR, même si un montant est saisi.
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  account_id uuid not null,
  product_id uuid,
  opportunity_id uuid,
  status text not null check (status in
    ('trial','active','past_due','suspended','cancelled')),
  amount_cents integer not null default 0 check (amount_cents >= 0),
  currency text not null default 'EUR',
  billing_interval text not null default 'month' check (billing_interval in ('month','year')),
  started_at date not null default current_date,
  cancelled_at date,
  notes text,
  created_at timestamptz not null default now(),
  check (cancelled_at is null or cancelled_at >= started_at),
  check (status <> 'cancelled' or cancelled_at is not null),
  foreign key (account_id, workspace_id)
    references public.accounts (id, workspace_id) on delete cascade,
  foreign key (product_id, workspace_id)
    references public.products (id, workspace_id) on delete set null (product_id),
  foreign key (opportunity_id, workspace_id)
    references public.opportunities (id, workspace_id) on delete set null (opportunity_id)
);

-- Compteurs propres à un produit (définitions dans products.kpi_definitions).
create table public.product_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  product_id uuid not null,
  event_key text not null,
  occurred_on date not null default current_date,
  quantity integer not null default 1 check (quantity between 1 and 10000),
  notes text,
  recorded_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  foreign key (product_id, workspace_id)
    references public.products (id, workspace_id) on delete cascade
);

-- Dépenses d'acquisition saisies. Sans ligne, le CAC n'est pas calculé.
create table public.acquisition_costs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  product_id uuid,
  period_start date not null,
  period_end date not null,
  amount_cents integer not null check (amount_cents >= 0),
  currency text not null default 'EUR',
  notes text,
  created_at timestamptz not null default now(),
  check (period_end >= period_start),
  foreign key (product_id, workspace_id)
    references public.products (id, workspace_id) on delete set null (product_id)
);

create table public.workspace_invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email text not null,
  role text not null check (role in ('admin','member')),
  token uuid not null default gen_random_uuid() unique,
  status text not null default 'pending' check (status in ('pending','accepted','revoked')),
  invited_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '14 days')
);

-- Le fichier source n'est pas conservé : seuls les créneaux confirmés le sont.
create table public.schedule_imports (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  filename text not null,
  mime_type text not null,
  byte_size integer not null check (byte_size > 0 and byte_size <= 5000000),
  status text not null check (status in ('confirmed','rejected')),
  extractor text not null,
  created_at timestamptz not null default now()
);

create index on public.objectives (workspace_id, owner_user_id, status);
create index on public.daily_reviews (workspace_id, user_id, review_date);
create index on public.focus_sessions (user_id, started_at);
create index on public.accounts (workspace_id);
create index on public.contacts (account_id);
create index on public.opportunities (workspace_id, stage);
create index on public.opportunities (product_id);
create index on public.opportunity_stage_events (opportunity_id, changed_at);
create index on public.commercial_activities (workspace_id, happened_at);
create index on public.subscriptions (workspace_id, status);
create index on public.product_events (product_id, occurred_on);
create index on public.workspace_invitations (workspace_id, status);

create trigger daily_reviews_touch
  before update on public.daily_reviews
  for each row execute function public.touch_updated_at();

-- Invitations
create function public.invite_member(p_workspace uuid, p_email text, p_role text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  clean_email text;
  new_id uuid;
begin
  if not public.has_workspace_role(p_workspace, array['owner','admin']) then
    raise exception 'Accès refusé';
  end if;
  if p_role not in ('admin','member') then
    raise exception 'Rôle invalide';
  end if;
  clean_email = lower(btrim(p_email));
  if clean_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Email invalide';
  end if;
  insert into public.workspace_invitations (workspace_id, email, role, invited_by)
  values (p_workspace, clean_email, p_role, auth.uid())
  returning id into new_id;
  return new_id;
end;
$$;

create function public.preview_invitation(p_token uuid)
returns table (workspace_name text, email text, role text, status text, expired boolean)
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Non authentifié';
  end if;
  return query
  select w.name, i.email, i.role, i.status, (i.expires_at <= now())
  from public.workspace_invitations i
  join public.workspaces w on w.id = i.workspace_id
  where i.token = p_token;
end;
$$;

create function public.accept_invitation(p_token uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  inv public.workspace_invitations;
  caller_email text;
begin
  if auth.uid() is null then
    raise exception 'Non authentifié';
  end if;
  select * into inv from public.workspace_invitations
  where token = p_token and status = 'pending' and expires_at > now();
  if not found then
    raise exception 'Invitation invalide ou expirée';
  end if;
  caller_email = lower(coalesce(auth.jwt() ->> 'email', ''));
  if caller_email is distinct from inv.email then
    raise exception 'Cette invitation est destinée à une autre adresse email';
  end if;
  insert into public.workspace_members (workspace_id, user_id, role, status)
  values (inv.workspace_id, auth.uid(), inv.role, 'active')
  on conflict (workspace_id, user_id)
  do update set role = excluded.role, status = 'active';
  update public.workspace_invitations set status = 'accepted' where id = inv.id;
  return inv.workspace_id;
end;
$$;

create function public.revoke_invitation(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  ws uuid;
begin
  select workspace_id into ws from public.workspace_invitations where id = p_id;
  if ws is null then
    raise exception 'Invitation introuvable';
  end if;
  if not public.has_workspace_role(ws, array['owner','admin']) then
    raise exception 'Accès refusé';
  end if;
  update public.workspace_invitations
     set status = 'revoked'
   where id = p_id and status = 'pending';
end;
$$;

-- Le créateur reçoit les produits et catégories initiaux.
create or replace function public.create_workspace(p_name text, p_slug text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Non authentifié';
  end if;
  insert into public.workspaces (name, slug) values (p_name, p_slug)
    returning id into new_id;
  insert into public.workspace_members (workspace_id, user_id, role)
    values (new_id, auth.uid(), 'owner');
  perform public.seed_default_data(new_id);
  return new_id;
end;
$$;

create or replace function public.seed_default_data(ws uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_workspace_role(ws, array['owner','admin']) then
    raise exception 'Accès refusé';
  end if;

  insert into public.products (workspace_id, name, slug, description, kpi_definitions) values
    (ws, 'HANUP Desk', 'hanup-desk',
      'Logiciel de gestion pour professionnels de la coiffure et salons',
      '[{"key":"salons_identifies","label":"Salons identifiés"},{"key":"salons_contactes","label":"Salons contactés"},{"key":"demonstrations","label":"Démonstrations"},{"key":"essais","label":"Essais"},{"key":"clients_payants","label":"Clients payants"},{"key":"abonnements_actifs","label":"Abonnements actifs"}]'::jsonb),
    (ws, 'HANUP Pro', 'hanup-pro',
      'Plateforme sélective de professionnels beauté, coiffure et grooming',
      '[{"key":"professionnels_qualifies","label":"Professionnels qualifiés"},{"key":"candidatures","label":"Candidatures"},{"key":"membres_acceptes","label":"Membres acceptés"},{"key":"membres_actifs","label":"Membres actifs"},{"key":"abonnements","label":"Abonnements"}]'::jsonb),
    (ws, 'HANUP Express', 'hanup-express',
      'Service de cotransportage de colis entre voyageurs et expéditeurs',
      '[{"key":"utilisateurs_inscrits","label":"Utilisateurs inscrits"},{"key":"trajets_publies","label":"Trajets publiés"},{"key":"demandes_livraison","label":"Demandes de livraison"},{"key":"livraisons_realisees","label":"Livraisons réalisées"},{"key":"utilisateurs_actifs","label":"Utilisateurs actifs"}]'::jsonb),
    (ws, 'HANUP Restaurant', 'hanup-restaurant',
      'Logiciel de gestion et d''hygiène pour établissements de restauration',
      '[{"key":"etablissements_identifies","label":"Établissements identifiés"},{"key":"etablissements_contactes","label":"Établissements contactés"},{"key":"demonstrations","label":"Démonstrations"},{"key":"essais","label":"Essais"},{"key":"clients_payants","label":"Clients payants"}]'::jsonb)
  on conflict (workspace_id, slug) do update
    set kpi_definitions = excluded.kpi_definitions
    where public.products.kpi_definitions = '[]'::jsonb;

  insert into public.categories (workspace_id, name, category_type) values
    (ws, 'Produit', 'product'),
    (ws, 'Commercial', 'commercial'),
    (ws, 'Master', 'study'),
    (ws, 'Administratif', 'admin'),
    (ws, 'Santé', 'health'),
    (ws, 'Personnel', 'personal')
  on conflict (workspace_id, name) do nothing;
end;
$$;

revoke execute on function public.invite_member(uuid, text, text) from public, anon;
revoke execute on function public.preview_invitation(uuid) from public, anon;
revoke execute on function public.accept_invitation(uuid) from public, anon;
revoke execute on function public.revoke_invitation(uuid) from public, anon;
grant execute on function public.invite_member(uuid, text, text) to authenticated;
grant execute on function public.preview_invitation(uuid) to authenticated;
grant execute on function public.accept_invitation(uuid) to authenticated;
grant execute on function public.revoke_invitation(uuid) to authenticated;

-- RLS
alter table public.objectives enable row level security;
alter table public.daily_reviews enable row level security;
alter table public.daily_review_items enable row level security;
alter table public.focus_sessions enable row level security;
alter table public.accounts enable row level security;
alter table public.contacts enable row level security;
alter table public.opportunities enable row level security;
alter table public.opportunity_stage_events enable row level security;
alter table public.commercial_activities enable row level security;
alter table public.subscriptions enable row level security;
alter table public.product_events enable row level security;
alter table public.acquisition_costs enable row level security;
alter table public.workspace_invitations enable row level security;
alter table public.schedule_imports enable row level security;

create policy "objectives_select" on public.objectives
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "objectives_insert" on public.objectives
  for insert to authenticated
  with check (public.is_workspace_member(workspace_id) and owner_user_id = auth.uid());
create policy "objectives_update" on public.objectives
  for update to authenticated
  using (public.is_workspace_member(workspace_id)
    and (owner_user_id = auth.uid()
      or public.has_workspace_role(workspace_id, array['owner','admin'])))
  with check (public.is_workspace_member(workspace_id)
    and (owner_user_id = auth.uid()
      or public.has_workspace_role(workspace_id, array['owner','admin'])));
create policy "objectives_delete" on public.objectives
  for delete to authenticated
  using (public.is_workspace_member(workspace_id)
    and (owner_user_id = auth.uid()
      or public.has_workspace_role(workspace_id, array['owner','admin'])));

create policy "reviews_select" on public.daily_reviews
  for select to authenticated
  using (public.is_workspace_member(workspace_id)
    and (user_id = auth.uid()
      or public.has_workspace_role(workspace_id, array['owner','admin'])));
create policy "reviews_insert" on public.daily_reviews
  for insert to authenticated
  with check (public.is_workspace_member(workspace_id) and user_id = auth.uid());
create policy "reviews_update" on public.daily_reviews
  for update to authenticated
  using (public.is_workspace_member(workspace_id) and user_id = auth.uid())
  with check (public.is_workspace_member(workspace_id) and user_id = auth.uid());
create policy "reviews_delete" on public.daily_reviews
  for delete to authenticated
  using (public.is_workspace_member(workspace_id) and user_id = auth.uid());

create policy "review_items_select" on public.daily_review_items
  for select to authenticated
  using (public.is_workspace_member(workspace_id)
    and exists (
      select 1 from public.daily_reviews r
      where r.id = review_id
        and (r.user_id = auth.uid()
          or public.has_workspace_role(workspace_id, array['owner','admin']))));
create policy "review_items_insert" on public.daily_review_items
  for insert to authenticated
  with check (public.is_workspace_member(workspace_id)
    and exists (
      select 1 from public.daily_reviews r
      where r.id = review_id
        and r.workspace_id = daily_review_items.workspace_id
        and r.user_id = auth.uid()));
create policy "review_items_update" on public.daily_review_items
  for update to authenticated
  using (exists (
    select 1 from public.daily_reviews r
    where r.id = review_id and r.user_id = auth.uid()))
  with check (exists (
    select 1 from public.daily_reviews r
    where r.id = review_id
      and r.workspace_id = daily_review_items.workspace_id
      and r.user_id = auth.uid()));
create policy "review_items_delete" on public.daily_review_items
  for delete to authenticated
  using (exists (
    select 1 from public.daily_reviews r
    where r.id = review_id and r.user_id = auth.uid()));

create policy "focus_select" on public.focus_sessions
  for select to authenticated
  using (public.is_workspace_member(workspace_id)
    and (user_id = auth.uid()
      or public.has_workspace_role(workspace_id, array['owner','admin'])));
create policy "focus_insert" on public.focus_sessions
  for insert to authenticated
  with check (public.is_workspace_member(workspace_id) and user_id = auth.uid());
create policy "focus_update" on public.focus_sessions
  for update to authenticated
  using (public.is_workspace_member(workspace_id) and user_id = auth.uid())
  with check (public.is_workspace_member(workspace_id) and user_id = auth.uid());
create policy "focus_delete" on public.focus_sessions
  for delete to authenticated
  using (public.is_workspace_member(workspace_id) and user_id = auth.uid());

create policy "accounts_select" on public.accounts
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "accounts_write" on public.accounts
  for insert to authenticated with check (public.is_workspace_member(workspace_id));
create policy "accounts_update" on public.accounts
  for update to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));
create policy "accounts_delete" on public.accounts
  for delete to authenticated
  using (public.has_workspace_role(workspace_id, array['owner','admin']));

create policy "contacts_select" on public.contacts
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "contacts_insert" on public.contacts
  for insert to authenticated with check (public.is_workspace_member(workspace_id));
create policy "contacts_update" on public.contacts
  for update to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));
create policy "contacts_delete" on public.contacts
  for delete to authenticated
  using (public.has_workspace_role(workspace_id, array['owner','admin']));

create policy "opportunities_select" on public.opportunities
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "opportunities_insert" on public.opportunities
  for insert to authenticated
  with check (public.is_workspace_member(workspace_id) and owner_user_id = auth.uid());
create policy "opportunities_update" on public.opportunities
  for update to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));
create policy "opportunities_delete" on public.opportunities
  for delete to authenticated
  using (public.has_workspace_role(workspace_id, array['owner','admin']));

create policy "stage_events_select" on public.opportunity_stage_events
  for select to authenticated using (public.is_workspace_member(workspace_id));

create policy "activities_select" on public.commercial_activities
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "activities_insert" on public.commercial_activities
  for insert to authenticated
  with check (public.is_workspace_member(workspace_id) and user_id = auth.uid());
create policy "activities_update" on public.commercial_activities
  for update to authenticated
  using (public.is_workspace_member(workspace_id) and user_id = auth.uid())
  with check (public.is_workspace_member(workspace_id) and user_id = auth.uid());
create policy "activities_delete" on public.commercial_activities
  for delete to authenticated
  using (public.is_workspace_member(workspace_id)
    and (user_id = auth.uid()
      or public.has_workspace_role(workspace_id, array['owner','admin'])));

create policy "subscriptions_select" on public.subscriptions
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "subscriptions_insert" on public.subscriptions
  for insert to authenticated with check (public.is_workspace_member(workspace_id));
create policy "subscriptions_update" on public.subscriptions
  for update to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));
create policy "subscriptions_delete" on public.subscriptions
  for delete to authenticated
  using (public.has_workspace_role(workspace_id, array['owner','admin']));

create policy "product_events_select" on public.product_events
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "product_events_insert" on public.product_events
  for insert to authenticated
  with check (public.is_workspace_member(workspace_id) and recorded_by = auth.uid());
create policy "product_events_delete" on public.product_events
  for delete to authenticated
  using (public.has_workspace_role(workspace_id, array['owner','admin']));

create policy "costs_select" on public.acquisition_costs
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "costs_insert" on public.acquisition_costs
  for insert to authenticated
  with check (public.has_workspace_role(workspace_id, array['owner','admin']));
create policy "costs_delete" on public.acquisition_costs
  for delete to authenticated
  using (public.has_workspace_role(workspace_id, array['owner','admin']));

create policy "invitations_select" on public.workspace_invitations
  for select to authenticated
  using (public.has_workspace_role(workspace_id, array['owner','admin']));

create policy "imports_select" on public.schedule_imports
  for select to authenticated
  using (public.is_workspace_member(workspace_id) and user_id = auth.uid());
create policy "imports_insert" on public.schedule_imports
  for insert to authenticated
  with check (public.is_workspace_member(workspace_id) and user_id = auth.uid());

alter table public.calendar_events
  add constraint calendar_events_import_fk
  foreign key (import_id) references public.schedule_imports(id) on delete set null;

-- Les coéquipiers d'un workspace peuvent voir les noms affichés.
create policy "profiles_select_teammates" on public.profiles
  for select to authenticated
  using (exists (
    select 1
    from public.workspace_members me
    join public.workspace_members them on them.workspace_id = me.workspace_id
    where me.user_id = auth.uid()
      and me.status = 'active'
      and them.user_id = profiles.user_id
      and them.status = 'active'
  ));
