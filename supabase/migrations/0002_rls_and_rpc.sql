-- 0002_rls_and_rpc.sql
-- Row Level Security policies and atomic RPC functions for split-karo

-- ============================================================
-- Helper functions
-- ============================================================

create or replace function is_group_member(gid uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.group_members
    where group_id = gid
      and user_id = auth.uid()
  );
$$;

create or replace function is_group_admin(gid uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.group_members
    where group_id = gid
      and user_id = auth.uid()
      and role = 'admin'
  );
$$;

create or replace function shares_group_with(target_user_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.group_members gm1
    join public.group_members gm2 on gm1.group_id = gm2.group_id
    where gm1.user_id = auth.uid()
      and gm2.user_id = target_user_id
  );
$$;

-- ============================================================
-- Enable RLS on every table
-- ============================================================

alter table profiles enable row level security;
alter table groups enable row level security;
alter table group_members enable row level security;
alter table group_invites enable row level security;
alter table expenses enable row level security;
alter table expense_splits enable row level security;
alter table settlements enable row level security;
alter table activity_log enable row level security;

-- Revoke all access from anon role explicitly
revoke all on table profiles, groups, group_members, group_invites, expenses, expense_splits, settlements, activity_log from anon;

-- ============================================================
-- Policies
-- ============================================================

-- profiles: select self or users sharing a group; update self only
create policy profiles_select on profiles
  for select to authenticated
  using (id = auth.uid() or shares_group_with(id));

create policy profiles_update on profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- groups: select member; insert own; update/delete admin
create policy groups_select on groups
  for select to authenticated
  using (is_group_member(id));

create policy groups_insert on groups
  for insert to authenticated
  with check (created_by = auth.uid());

create policy groups_update on groups
  for update to authenticated
  using (is_group_admin(id))
  with check (is_group_admin(id));

create policy groups_delete on groups
  for delete to authenticated
  using (is_group_admin(id));

-- group_members: select member; insert via RPC/trigger only; update admin; delete self or admin
create policy group_members_select on group_members
  for select to authenticated
  using (is_group_member(group_id));

create policy group_members_update on group_members
  for update to authenticated
  using (is_group_admin(group_id))
  with check (is_group_admin(group_id));

create policy group_members_delete on group_members
  for delete to authenticated
  using (user_id = auth.uid() or is_group_admin(group_id));

-- group_invites: admin select only; mutations via RPC
create policy group_invites_select on group_invites
  for select to authenticated
  using (is_group_admin(group_id));

-- expenses: select member; insert/update/delete member
create policy expenses_select on expenses
  for select to authenticated
  using (is_group_member(group_id));

create policy expenses_insert on expenses
  for insert to authenticated
  with check (
    is_group_member(group_id)
    and created_by = auth.uid()
    and exists (
      select 1 from public.group_members gm
      where gm.group_id = expenses.group_id and gm.user_id = expenses.paid_by
    )
  );

create policy expenses_update on expenses
  for update to authenticated
  using (is_group_member(group_id))
  with check (is_group_member(group_id));

create policy expenses_delete on expenses
  for delete to authenticated
  using (is_group_member(group_id));

-- expense_splits: select member of expense's group; mutations via RPC only
create policy expense_splits_select on expense_splits
  for select to authenticated
  using (
    exists (
      select 1 from public.expenses e
      where e.id = expense_splits.expense_id
        and is_group_member(e.group_id)
    )
  );

-- settlements: select member; insert member with both users members; delete creator or admin
create policy settlements_select on settlements
  for select to authenticated
  using (is_group_member(group_id));

create policy settlements_insert on settlements
  for insert to authenticated
  with check (
    is_group_member(group_id)
    and created_by = auth.uid()
    and exists (
      select 1 from public.group_members gm
      where gm.group_id = settlements.group_id and gm.user_id = settlements.from_user
    )
    and exists (
      select 1 from public.group_members gm
      where gm.group_id = settlements.group_id and gm.user_id = settlements.to_user
    )
  );

create policy settlements_delete on settlements
  for delete to authenticated
  using (created_by = auth.uid() or is_group_admin(group_id));

-- activity_log: select member; insert via RPC/trigger only
create policy activity_log_select on activity_log
  for select to authenticated
  using (is_group_member(group_id));

-- ============================================================
-- Helper: hash raw invite token (sha256 hex)
-- ============================================================

create or replace function hash_invite_token(p_token text)
returns text
language sql
immutable
as $$
  select encode(digest(p_token, 'sha256'), 'hex');
$$;

-- ============================================================
-- RPC: Invite functions
-- ============================================================

create or replace function create_invite(p_group_id uuid, p_email text default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_raw_token text;
  v_token_hash text;
  v_email text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if not is_group_admin(p_group_id) then
    raise exception 'Only group admins can create invites';
  end if;

  v_email := nullif(lower(trim(coalesce(p_email, ''))), '');

  -- Generate 32 random bytes encoded as base64url (no +, /, or =)
  v_raw_token := translate(encode(gen_random_bytes(32), 'base64'), '+/=', '-_');
  v_raw_token := replace(v_raw_token, E'\n', '');
  v_token_hash := hash_invite_token(v_raw_token);

  insert into public.group_invites (group_id, email, token_hash, invited_by, status, expires_at)
  values (p_group_id, v_email, v_token_hash, auth.uid(), 'pending', now() + interval '7 days');

  insert into public.activity_log (group_id, actor, action, payload)
  values (
    p_group_id,
    auth.uid(),
    'invite_created',
    jsonb_build_object('email', v_email)
  );

  return v_raw_token;
end;
$$;

-- Public-safe preview: returns only group name, currency, status, expires_at, email_restricted flag
create or replace function get_invite_preview(p_token text)
returns table (
  group_name text,
  currency char(3),
  status text,
  expires_at timestamptz,
  email_restricted boolean,
  is_expired boolean
)
language sql
security definer
stable
set search_path = public
as $$
  select
    g.name as group_name,
    g.currency as currency,
    gi.status as status,
    gi.expires_at as expires_at,
    (gi.email is not null) as email_restricted,
    (gi.expires_at < now()) as is_expired
  from public.group_invites gi
  join public.groups g on g.id = gi.group_id
  where gi.token_hash = hash_invite_token(p_token)
  limit 1;
$$;

grant execute on function get_invite_preview(text) to anon, authenticated;

create or replace function accept_invite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = public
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

  if v_invite.status = 'accepted' then
    raise exception 'This invite has already been used';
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

  -- Mark invite accepted (single-use)
  update public.group_invites
  set status = 'accepted'
  where id = v_invite.id;

  -- Add user to group if not already a member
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

create or replace function revoke_invite(p_invite_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group_id uuid;
begin
  select group_id into v_group_id
  from public.group_invites
  where id = p_invite_id;

  if v_group_id is null then
    raise exception 'Invite not found';
  end if;

  if not is_group_admin(v_group_id) then
    raise exception 'Only group admins can revoke invites';
  end if;

  update public.group_invites
  set status = 'revoked'
  where id = p_invite_id and status = 'pending';

  insert into public.activity_log (group_id, actor, action, payload)
  values (v_group_id, auth.uid(), 'invite_revoked', jsonb_build_object('invite_id', p_invite_id));
end;
$$;

-- ============================================================
-- RPC: Expense functions (atomic insert / update / soft delete)
-- ============================================================

create or replace function add_expense(
  p_group_id uuid,
  p_description text,
  p_amount_cents bigint,
  p_paid_by uuid,
  p_split_type text,
  p_date date,
  p_notes text,
  p_splits jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_expense_id uuid;
  v_split_sum bigint := 0;
  v_split jsonb;
  v_user_id uuid;
  v_owed bigint;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if not is_group_member(p_group_id) then
    raise exception 'Not a member of this group';
  end if;

  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'Amount must be greater than zero';
  end if;

  if p_split_type not in ('equal', 'exact', 'percent', 'shares') then
    raise exception 'Invalid split type';
  end if;

  if not exists (
    select 1 from public.group_members where group_id = p_group_id and user_id = p_paid_by
  ) then
    raise exception 'Payer must be a member of the group';
  end if;

  if p_splits is null or jsonb_typeof(p_splits) <> 'array' or jsonb_array_length(p_splits) = 0 then
    raise exception 'At least one participant split is required';
  end if;

  -- Validate every split entry and sum owed_cents
  for v_split in select * from jsonb_array_elements(p_splits) loop
    v_user_id := (v_split->>'user_id')::uuid;
    v_owed := (v_split->>'owed_cents')::bigint;

    if v_owed is null or v_owed < 0 then
      raise exception 'Split amounts must be non-negative integers';
    end if;

    if not exists (
      select 1 from public.group_members where group_id = p_group_id and user_id = v_user_id
    ) then
      raise exception 'All split participants must be members of the group';
    end if;

    v_split_sum := v_split_sum + v_owed;
  end loop;

  if v_split_sum <> p_amount_cents then
    raise exception 'Split total (%) must equal expense amount (%)', v_split_sum, p_amount_cents;
  end if;

  insert into public.expenses (
    group_id, description, amount_cents, paid_by, split_type, expense_date, notes, created_by
  )
  values (
    p_group_id,
    trim(p_description),
    p_amount_cents,
    p_paid_by,
    p_split_type,
    coalesce(p_date, current_date),
    nullif(trim(coalesce(p_notes, '')), ''),
    auth.uid()
  )
  returning id into v_expense_id;

  insert into public.expense_splits (expense_id, user_id, owed_cents)
  select
    v_expense_id,
    (s->>'user_id')::uuid,
    (s->>'owed_cents')::bigint
  from jsonb_array_elements(p_splits) as s;

  insert into public.activity_log (group_id, actor, action, payload)
  values (
    p_group_id,
    auth.uid(),
    'expense_added',
    jsonb_build_object(
      'expense_id', v_expense_id,
      'description', trim(p_description),
      'amount_cents', p_amount_cents
    )
  );

  return v_expense_id;
end;
$$;

create or replace function update_expense(
  p_expense_id uuid,
  p_description text,
  p_amount_cents bigint,
  p_paid_by uuid,
  p_split_type text,
  p_date date,
  p_notes text,
  p_splits jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group_id uuid;
  v_split_sum bigint := 0;
  v_split jsonb;
  v_user_id uuid;
  v_owed bigint;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select group_id into v_group_id
  from public.expenses
  where id = p_expense_id and deleted_at is null;

  if v_group_id is null then
    raise exception 'Expense not found';
  end if;

  if not is_group_member(v_group_id) then
    raise exception 'Not a member of this group';
  end if;

  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'Amount must be greater than zero';
  end if;

  if p_split_type not in ('equal', 'exact', 'percent', 'shares') then
    raise exception 'Invalid split type';
  end if;

  if not exists (
    select 1 from public.group_members where group_id = v_group_id and user_id = p_paid_by
  ) then
    raise exception 'Payer must be a member of the group';
  end if;

  if p_splits is null or jsonb_typeof(p_splits) <> 'array' or jsonb_array_length(p_splits) = 0 then
    raise exception 'At least one participant split is required';
  end if;

  for v_split in select * from jsonb_array_elements(p_splits) loop
    v_user_id := (v_split->>'user_id')::uuid;
    v_owed := (v_split->>'owed_cents')::bigint;

    if v_owed is null or v_owed < 0 then
      raise exception 'Split amounts must be non-negative integers';
    end if;

    if not exists (
      select 1 from public.group_members where group_id = v_group_id and user_id = v_user_id
    ) then
      raise exception 'All split participants must be members of the group';
    end if;

    v_split_sum := v_split_sum + v_owed;
  end loop;

  if v_split_sum <> p_amount_cents then
    raise exception 'Split total (%) must equal expense amount (%)', v_split_sum, p_amount_cents;
  end if;

  update public.expenses
  set
    description = trim(p_description),
    amount_cents = p_amount_cents,
    paid_by = p_paid_by,
    split_type = p_split_type,
    expense_date = coalesce(p_date, expense_date),
    notes = nullif(trim(coalesce(p_notes, '')), '')
  where id = p_expense_id;

  delete from public.expense_splits where expense_id = p_expense_id;

  insert into public.expense_splits (expense_id, user_id, owed_cents)
  select
    p_expense_id,
    (s->>'user_id')::uuid,
    (s->>'owed_cents')::bigint
  from jsonb_array_elements(p_splits) as s;

  insert into public.activity_log (group_id, actor, action, payload)
  values (
    v_group_id,
    auth.uid(),
    'expense_edited',
    jsonb_build_object(
      'expense_id', p_expense_id,
      'description', trim(p_description),
      'amount_cents', p_amount_cents
    )
  );

  return p_expense_id;
end;
$$;

create or replace function delete_expense(p_expense_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group_id uuid;
  v_description text;
  v_amount bigint;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select group_id, description, amount_cents
  into v_group_id, v_description, v_amount
  from public.expenses
  where id = p_expense_id and deleted_at is null;

  if v_group_id is null then
    raise exception 'Expense not found';
  end if;

  if not is_group_member(v_group_id) then
    raise exception 'Not a member of this group';
  end if;

  update public.expenses
  set deleted_at = now()
  where id = p_expense_id;

  insert into public.activity_log (group_id, actor, action, payload)
  values (
    v_group_id,
    auth.uid(),
    'expense_deleted',
    jsonb_build_object(
      'expense_id', p_expense_id,
      'description', v_description,
      'amount_cents', v_amount
    )
  );
end;
$$;

-- ============================================================
-- RPC: Settlements
-- ============================================================

create or replace function record_settlement(
  p_group_id uuid,
  p_from uuid,
  p_to uuid,
  p_amount_cents bigint,
  p_date date default current_date
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_settlement_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if not is_group_member(p_group_id) then
    raise exception 'Not a member of this group';
  end if;

  if p_from = p_to then
    raise exception 'Cannot settle with yourself';
  end if;

  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'Settlement amount must be greater than zero';
  end if;

  if not exists (
    select 1 from public.group_members where group_id = p_group_id and user_id = p_from
  ) or not exists (
    select 1 from public.group_members where group_id = p_group_id and user_id = p_to
  ) then
    raise exception 'Both users must be group members';
  end if;

  insert into public.settlements (group_id, from_user, to_user, amount_cents, settled_on, created_by)
  values (p_group_id, p_from, p_to, p_amount_cents, coalesce(p_date, current_date), auth.uid())
  returning id into v_settlement_id;

  insert into public.activity_log (group_id, actor, action, payload)
  values (
    p_group_id,
    auth.uid(),
    'settled',
    jsonb_build_object(
      'settlement_id', v_settlement_id,
      'from_user', p_from,
      'to_user', p_to,
      'amount_cents', p_amount_cents
    )
  );

  return v_settlement_id;
end;
$$;

-- ============================================================
-- RPC: Balances
-- ============================================================

-- net = paid - owed + settlements_sent - settlements_received
-- positive net = group owes this user; negative = this user owes the group
create or replace function group_balances(gid uuid)
returns table (
  user_id uuid,
  net_cents bigint
)
language plpgsql
security definer
stable
set search_path = public
as $$
begin
  if auth.uid() is null or not is_group_member(gid) then
    raise exception 'Not a member of this group';
  end if;

  return query
  with members as (
    select gm.user_id
    from public.group_members gm
    where gm.group_id = gid
  ),
  paid as (
    select e.paid_by as user_id, coalesce(sum(e.amount_cents), 0)::bigint as total
    from public.expenses e
    where e.group_id = gid and e.deleted_at is null
    group by e.paid_by
  ),
  owed as (
    select es.user_id, coalesce(sum(es.owed_cents), 0)::bigint as total
    from public.expense_splits es
    join public.expenses e on e.id = es.expense_id
    where e.group_id = gid and e.deleted_at is null
    group by es.user_id
  ),
  sent as (
    select s.from_user as user_id, coalesce(sum(s.amount_cents), 0)::bigint as total
    from public.settlements s
    where s.group_id = gid
    group by s.from_user
  ),
  received as (
    select s.to_user as user_id, coalesce(sum(s.amount_cents), 0)::bigint as total
    from public.settlements s
    where s.group_id = gid
    group by s.to_user
  )
  select
    m.user_id,
    (
      coalesce(p.total, 0)
      - coalesce(o.total, 0)
      + coalesce(se.total, 0)
      - coalesce(r.total, 0)
    )::bigint as net_cents
  from members m
  left join paid p on p.user_id = m.user_id
  left join owed o on o.user_id = m.user_id
  left join sent se on se.user_id = m.user_id
  left join received r on r.user_id = m.user_id;
end;
$$;
