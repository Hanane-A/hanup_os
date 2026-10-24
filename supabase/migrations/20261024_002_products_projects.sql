-- BO-004 : produits, projets, catégories

create table public.products (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  slug text not null,
  description text,
  status text not null default 'active' check (status in ('active', 'archived')),
  created_at timestamptz not null default now(),
  unique (workspace_id, slug),
  unique (id, workspace_id)
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  category_type text not null default 'custom',
  created_at timestamptz not null default now(),
  unique (workspace_id, name),
  unique (id, workspace_id)
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  product_id uuid,
  name text not null,
  status text not null default 'active' check (status in ('active', 'paused', 'done', 'archived')),
  description text,
  created_at timestamptz not null default now(),
  unique (id, workspace_id),
  -- un projet ne peut référencer qu'un produit du même workspace
  foreign key (product_id, workspace_id)
    references public.products (id, workspace_id) on delete set null (product_id)
);

create index on public.products (workspace_id);
create index on public.categories (workspace_id);
create index on public.projects (workspace_id);
create index on public.projects (product_id);

alter table public.products enable row level security;
alter table public.categories enable row level security;
alter table public.projects enable row level security;

-- Produits et catégories : lecture pour tous les membres, écriture owner/admin
create policy "products_select" on public.products
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "products_insert" on public.products
  for insert to authenticated
  with check (public.has_workspace_role(workspace_id, array['owner', 'admin']));
create policy "products_update" on public.products
  for update to authenticated
  using (public.has_workspace_role(workspace_id, array['owner', 'admin']))
  with check (public.has_workspace_role(workspace_id, array['owner', 'admin']));
create policy "products_delete" on public.products
  for delete to authenticated
  using (public.has_workspace_role(workspace_id, array['owner', 'admin']));

create policy "categories_select" on public.categories
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "categories_insert" on public.categories
  for insert to authenticated
  with check (public.has_workspace_role(workspace_id, array['owner', 'admin']));
create policy "categories_update" on public.categories
  for update to authenticated
  using (public.has_workspace_role(workspace_id, array['owner', 'admin']))
  with check (public.has_workspace_role(workspace_id, array['owner', 'admin']));
create policy "categories_delete" on public.categories
  for delete to authenticated
  using (public.has_workspace_role(workspace_id, array['owner', 'admin']));

-- Projets : tous les membres peuvent lire et gérer
create policy "projects_select" on public.projects
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "projects_insert" on public.projects
  for insert to authenticated with check (public.is_workspace_member(workspace_id));
create policy "projects_update" on public.projects
  for update to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));
create policy "projects_delete" on public.projects
  for delete to authenticated
  using (public.has_workspace_role(workspace_id, array['owner', 'admin']));

-- Données initiales (modifiables ensuite), réservées owner/admin, sans doublon
create function public.seed_default_data(ws uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_workspace_role(ws, array['owner', 'admin']) then
    raise exception 'Accès refusé';
  end if;

  insert into public.products (workspace_id, name, slug, description) values
    (ws, 'HANUP Desk', 'hanup-desk', 'Logiciel de gestion pour professionnels de la coiffure et salons'),
    (ws, 'HANUP Pro', 'hanup-pro', 'Plateforme sélective de professionnels beauté, coiffure et grooming'),
    (ws, 'HANUP Express', 'hanup-express', 'Service de cotransportage de colis entre voyageurs et expéditeurs'),
    (ws, 'HANUP Restaurant', 'hanup-restaurant', 'Logiciel de gestion et d''hygiène pour établissements de restauration')
  on conflict (workspace_id, slug) do nothing;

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

revoke execute on function public.seed_default_data(uuid) from public, anon;
grant execute on function public.seed_default_data(uuid) to authenticated;
