-- 0006_past_groupmates_and_add_member.sql
-- Allow group admins to view and directly add users they already share another group with.

create or replace function get_known_contacts(p_group_id uuid)
returns table (
  id uuid,
  email text,
  display_name text
)
language plpgsql
security definer
stable
set search_path = public
as $$
begin
  if auth.uid() is null or not is_group_admin(p_group_id) then
    raise exception 'Only group admins can view known contacts';
  end if;

  return query
  select distinct p.id, p.email, p.display_name
  from public.profiles p
  join public.group_members gm_other on gm_other.user_id = p.id
  join public.group_members gm_me on gm_me.group_id = gm_other.group_id
  where gm_me.user_id = auth.uid()
    and p.id <> auth.uid()
    and not exists (
      select 1 from public.group_members gm_curr
      where gm_curr.group_id = p_group_id and gm_curr.user_id = p.id
    )
  order by p.display_name asc, p.email asc;
end;
$$;

create or replace function add_known_member(p_group_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not is_group_admin(p_group_id) then
    raise exception 'Only group admins can add members';
  end if;

  if not shares_group_with(p_user_id) then
    raise exception 'You can only directly add users you already share another group with';
  end if;

  insert into public.group_members (group_id, user_id, role)
  values (p_group_id, p_user_id, 'member')
  on conflict (group_id, user_id) do nothing;

  insert into public.activity_log (group_id, actor, action, payload)
  values (
    p_group_id,
    auth.uid(),
    'member_joined',
    jsonb_build_object('via', 'direct_add', 'user_id', p_user_id)
  );
end;
$$;
