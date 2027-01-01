-- 0012_cleanup_old_groups.sql
-- Automatically delete groups (and cascading data) created more than 3 months ago by the current user.

create or replace function public.cleanup_old_groups()
returns table (deleted_id uuid, deleted_name text)
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  return query
  delete from public.groups g
  where g.created_by = uid
    and g.created_at < now() - interval '3 months'
  returning g.id, g.name;
end;
$$;

grant execute on function public.cleanup_old_groups() to authenticated;
