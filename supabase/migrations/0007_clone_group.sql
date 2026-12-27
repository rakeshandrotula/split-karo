-- 0007_clone_group.sql
-- Clone a group's settings and members into a fresh group (no expenses copied).

create or replace function clone_group(p_source_group_id uuid, p_new_name text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_source public.groups%rowtype;
  v_new_group_id uuid;
  v_name text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if not is_group_member(p_source_group_id) then
    raise exception 'Not a member of this group';
  end if;

  select * into v_source from public.groups where id = p_source_group_id;
  if not found then
    raise exception 'Source group not found';
  end if;

  v_name := coalesce(nullif(trim(p_new_name), ''), left(v_source.name, 72) || ' (Copy)');

  insert into public.groups (name, currency, created_by)
  values (v_name, v_source.currency, auth.uid())
  returning id into v_new_group_id;

  -- Copy all other members from source group (creator was already added as admin by trigger)
  insert into public.group_members (group_id, user_id, role)
  select v_new_group_id, gm.user_id, 'member'
  from public.group_members gm
  where gm.group_id = p_source_group_id
    and gm.user_id <> auth.uid()
  on conflict (group_id, user_id) do nothing;

  insert into public.activity_log (group_id, actor, action, payload)
  values (
    v_new_group_id,
    auth.uid(),
    'group_cloned',
    jsonb_build_object('source_group_id', p_source_group_id, 'source_name', v_source.name)
  );

  return v_new_group_id;
end;
$$;
