-- BO-009 : validation atomique d'un planning

-- Une seule version validée par utilisateur et par semaine
create unique index weekly_plans_one_validated
  on public.weekly_plans (workspace_id, user_id, week_start)
  where status = 'validated';

create function public.validate_weekly_plan(p_plan_id uuid)
returns void
language plpgsql
set search_path = public
as $$
declare
  p public.weekly_plans;
begin
  select * into p from public.weekly_plans
  where id = p_plan_id and user_id = auth.uid();

  if not found then
    raise exception 'Planning introuvable';
  end if;
  if p.status not in ('draft', 'proposed') then
    raise exception 'Seuls les brouillons et propositions peuvent être validés';
  end if;

  update public.weekly_plans
     set status = 'archived'
   where workspace_id = p.workspace_id
     and user_id = p.user_id
     and week_start = p.week_start
     and status = 'validated';

  update public.weekly_plans
     set status = 'validated', validated_at = now()
   where id = p.id;
end;
$$;

revoke execute on function public.validate_weekly_plan(uuid) from public, anon;
grant execute on function public.validate_weekly_plan(uuid) to authenticated;
