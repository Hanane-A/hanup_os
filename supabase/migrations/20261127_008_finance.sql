-- ============================================================
-- 008 — Argent : comptes, opérations, catégories, sources de revenus,
--        budgets et charges récurrentes.
-- Décision du 2026-11-27 : les données d'argent sont visibles uniquement
-- par leur propriétaire, même pour un owner ou un admin du workspace.
-- Migration additive : aucune donnée existante n'est modifiée.
-- ============================================================

-- ---------- Comptes ----------
create table public.finance_accounts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  institution text,
  kind text not null default 'checking'
    check (kind in ('checking','savings','investment','cash','other')),
  scope text not null default 'personal' check (scope in ('personal','hanup')),
  currency text not null default 'EUR',
  opening_balance_cents bigint not null default 0,
  opening_date date not null default current_date,
  status text not null default 'active' check (status in ('active','planned','archived')),
  low_balance_alert_cents bigint,
  created_at timestamptz not null default now(),
  unique (id, workspace_id),
  unique (workspace_id, user_id, name)
);

-- ---------- Catégories de dépenses ----------
create table public.transaction_categories (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  direction text not null default 'expense' check (direction in ('expense','income','both')),
  sort_order integer not null default 100,
  created_at timestamptz not null default now(),
  unique (id, workspace_id),
  unique (workspace_id, user_id, name)
);

-- ---------- Sources de revenus ----------
-- hours_source : d'où viennent les heures pour le calcul du € par heure
--   shifts       = créneaux de travail (règles « work » et événements « work »)
--   product_time = temps saisi sur les tâches du produit lié
--   none         = pas de calcul horaire
create table public.income_sources (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  kind text not null default 'other'
    check (kind in ('job','aid','business','content','freelance','other')),
  product_id uuid,
  counts_as_activity boolean not null default true,
  hours_source text not null default 'none' check (hours_source in ('shifts','product_time','none')),
  status text not null default 'active' check (status in ('active','sleeping','archived')),
  sort_order integer not null default 100,
  created_at timestamptz not null default now(),
  unique (id, workspace_id),
  unique (workspace_id, user_id, name),
  foreign key (product_id, workspace_id)
    references public.products (id, workspace_id) on delete set null (product_id)
);

-- ---------- Opérations ----------
-- amount_cents : positif = entrée, négatif = sortie.
-- kind = 'transfer' : virement entre mes propres comptes, exclu des revenus et dépenses.
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid not null,
  occurred_on date not null,
  amount_cents bigint not null check (amount_cents <> 0),
  label text not null,
  category_id uuid,
  income_source_id uuid,
  scope text not null default 'personal' check (scope in ('personal','hanup')),
  kind text not null default 'normal' check (kind in ('normal','transfer')),
  notes text,
  source text not null default 'manual' check (source in ('manual','import','capture')),
  import_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (account_id, workspace_id)
    references public.finance_accounts (id, workspace_id) on delete cascade,
  foreign key (category_id, workspace_id)
    references public.transaction_categories (id, workspace_id) on delete set null (category_id),
  foreign key (income_source_id, workspace_id)
    references public.income_sources (id, workspace_id) on delete set null (income_source_id),
  -- une source de revenu ne s'attache qu'à une entrée d'argent
  check (income_source_id is null or amount_cents > 0)
);

-- Anti-doublon des imports : une même ligne de relevé ne peut entrer deux fois sur un compte.
create unique index transactions_import_dedupe
  on public.transactions (account_id, import_hash)
  where import_hash is not null;

create index on public.transactions (workspace_id, user_id, occurred_on);
create index on public.transactions (account_id, occurred_on);

create trigger transactions_touch_updated_at
  before update on public.transactions
  for each row execute function public.touch_updated_at();

-- ---------- Budgets mensuels par catégorie ----------
create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  category_id uuid not null,
  monthly_limit_cents bigint not null check (monthly_limit_cents > 0),
  created_at timestamptz not null default now(),
  unique (workspace_id, user_id, category_id),
  foreign key (category_id, workspace_id)
    references public.transaction_categories (id, workspace_id) on delete cascade
);

-- ---------- Charges et revenus récurrents (pour la prévision) ----------
create table public.recurring_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null,
  amount_cents bigint not null check (amount_cents <> 0),
  account_id uuid,
  category_id uuid,
  income_source_id uuid,
  frequency text not null default 'monthly' check (frequency in ('weekly','monthly','yearly')),
  next_date date not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  foreign key (account_id, workspace_id)
    references public.finance_accounts (id, workspace_id) on delete set null (account_id),
  foreign key (category_id, workspace_id)
    references public.transaction_categories (id, workspace_id) on delete set null (category_id),
  foreign key (income_source_id, workspace_id)
    references public.income_sources (id, workspace_id) on delete set null (income_source_id)
);

-- ---------- Sécurité : tout est privé au propriétaire ----------
do $$
declare
  t text;
begin
  foreach t in array array[
    'finance_accounts','transaction_categories','income_sources',
    'transactions','budgets','recurring_items'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for select to authenticated
         using (public.is_workspace_member(workspace_id) and user_id = auth.uid())',
      t || '_select', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated
         with check (public.is_workspace_member(workspace_id) and user_id = auth.uid())',
      t || '_insert', t);
    execute format(
      'create policy %I on public.%I for update to authenticated
         using (public.is_workspace_member(workspace_id) and user_id = auth.uid())
         with check (public.is_workspace_member(workspace_id) and user_id = auth.uid())',
      t || '_update', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated
         using (public.is_workspace_member(workspace_id) and user_id = auth.uid())',
      t || '_delete', t);
  end loop;
end $$;

-- ---------- Valeurs de départ ----------
-- Appelée par l'application à la première ouverture du Trésor.
-- security invoker : les politiques ci-dessus s'appliquent, elle n'écrit que pour l'utilisateur connecté.
-- Idempotente : on peut la rappeler sans créer de doublon.
create function public.seed_finance_defaults(p_workspace uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null or not public.is_workspace_member(p_workspace) then
    raise exception 'Accès refusé';
  end if;

  insert into public.finance_accounts (workspace_id, user_id, name, institution, kind, scope, status)
  values
    (p_workspace, uid, 'BNP Paribas', 'BNP Paribas', 'checking', 'personal', 'active'),
    (p_workspace, uid, 'Deblock', 'Deblock', 'checking', 'personal', 'active'),
    (p_workspace, uid, 'Trade Republic', 'Trade Republic', 'investment', 'personal', 'planned')
  on conflict (workspace_id, user_id, name) do nothing;

  insert into public.transaction_categories (workspace_id, user_id, name, direction, sort_order)
  values
    (p_workspace, uid, 'Logement', 'expense', 10),
    (p_workspace, uid, 'Courses', 'expense', 20),
    (p_workspace, uid, 'Restaurants et sorties', 'expense', 30),
    (p_workspace, uid, 'Transport', 'expense', 40),
    (p_workspace, uid, 'Abonnements', 'expense', 50),
    (p_workspace, uid, 'Téléphone et internet', 'expense', 60),
    (p_workspace, uid, 'Santé', 'expense', 70),
    (p_workspace, uid, 'Shopping', 'expense', 80),
    (p_workspace, uid, 'Études', 'expense', 90),
    (p_workspace, uid, 'Matériel et logiciels création', 'expense', 100),
    (p_workspace, uid, 'HANUP : outils et hébergement', 'expense', 110),
    (p_workspace, uid, 'HANUP : marketing', 'expense', 120),
    (p_workspace, uid, 'Impôts et frais bancaires', 'expense', 130),
    (p_workspace, uid, 'Cadeaux', 'expense', 140),
    (p_workspace, uid, 'Divers', 'both', 900)
  on conflict (workspace_id, user_id, name) do nothing;

  insert into public.income_sources
    (workspace_id, user_id, name, kind, counts_as_activity, hours_source, status, sort_order)
  values
    (p_workspace, uid, 'Job étudiant', 'job', true, 'shifts', 'active', 10),
    (p_workspace, uid, 'Pourboires', 'job', true, 'shifts', 'active', 20),
    (p_workspace, uid, 'APL', 'aid', false, 'none', 'active', 30),
    (p_workspace, uid, 'YouTube', 'content', true, 'none', 'sleeping', 60),
    (p_workspace, uid, 'Twitch', 'content', true, 'none', 'sleeping', 70),
    (p_workspace, uid, 'Partenariats réseaux', 'content', true, 'none', 'sleeping', 80),
    (p_workspace, uid, 'Missions 3D et freelance', 'freelance', true, 'none', 'sleeping', 90),
    (p_workspace, uid, 'Autre', 'other', true, 'none', 'active', 900)
  on conflict (workspace_id, user_id, name) do nothing;

  -- Une source par produit HANUP actif, liée au produit pour le € par heure.
  insert into public.income_sources
    (workspace_id, user_id, name, kind, product_id, counts_as_activity, hours_source, status, sort_order)
  select p_workspace, uid, p.name, 'business', p.id, true, 'product_time', 'active', 40
  from public.products p
  where p.workspace_id = p_workspace and p.status = 'active'
  on conflict (workspace_id, user_id, name) do nothing;
end;
$$;

revoke execute on function public.seed_finance_defaults(uuid) from public, anon;
grant execute on function public.seed_finance_defaults(uuid) to authenticated;
