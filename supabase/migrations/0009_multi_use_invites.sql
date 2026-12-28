-- 0009_multi_use_invites.sql
-- Allow invite links to be used by multiple members until revoked or expired.

create or replace function accept_invite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_invite public.group_invites%rowtype;
  v_user_email text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select * into v_invite
  from public.group_invites
  where token_hash = hash_invite_token(p_token)
  for update;

  if not found then
    raise exception 'Invite not found';
  end if;

  if v_invite.status = 'revoked' then
    raise exception 'This invite has been revoked';
  end if;

  if v_invite.expires_at < now() then
    raise exception 'This invite has expired';
  end if;

  if v_invite.email is not null then
    select lower(email) into v_user_email from public.profiles where id = auth.uid();
    if v_user_email is distinct from lower(v_invite.email) then
      raise exception 'This invite is restricted to a different email address';
    end if;
  end if;

  -- Add user to group if not already a member (link stays active for other members)
  insert into public.group_members (group_id, user_id, role)
  values (v_invite.group_id, auth.uid(), 'member')
  on conflict (group_id, user_id) do nothing;

  insert into public.activity_log (group_id, actor, action, payload)
  values (
    v_invite.group_id,
    auth.uid(),
    'member_joined',
    jsonb_build_object('via', 'invite')
  );

  return v_invite.group_id;
end;
$$;
