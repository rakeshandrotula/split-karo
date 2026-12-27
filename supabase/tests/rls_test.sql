-- supabase/tests/rls_test.sql
-- Automated RLS isolation test for split-karo.
-- Run against a Supabase/Postgres database after applying migrations 0001 and 0002.
-- Executes inside a transaction and rolls back so no test data persists.

begin;

-- Create two mock auth users
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'alice@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'bob@example.com');

-- Act as Alice
set local role authenticated;
set local "request.jwt.claims" = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

-- Alice creates a group
insert into public.groups (id, name, currency, created_by)
values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Alice Private Group', 'INR', '11111111-1111-1111-1111-111111111111');

-- Alice adds an expense
select public.add_expense(
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'Dinner',
  10000,
  '11111111-1111-1111-1111-111111111111',
  'equal',
  current_date,
  'Secret dinner',
  '[{"user_id":"11111111-1111-1111-1111-111111111111","owed_cents":10000}]'::jsonb
);

-- Alice creates an invite
select public.create_invite('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', null) as raw_token \gset

-- Now switch to Bob (NOT a member of Alice's group)
set local "request.jwt.claims" = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

do $$
declare
  v_count int;
begin
  -- Bob must see 0 rows in groups
  select count(*) into v_count from public.groups where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  if v_count <> 0 then raise exception 'FAIL: Bob saw Alice group'; end if;

  -- Bob must see 0 rows in group_members
  select count(*) into v_count from public.group_members where group_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  if v_count <> 0 then raise exception 'FAIL: Bob saw Alice group_members'; end if;

  -- Bob must see 0 rows in group_invites
  select count(*) into v_count from public.group_invites where group_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  if v_count <> 0 then raise exception 'FAIL: Bob saw Alice group_invites'; end if;

  -- Bob must see 0 rows in expenses
  select count(*) into v_count from public.expenses where group_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  if v_count <> 0 then raise exception 'FAIL: Bob saw Alice expenses'; end if;

  -- Bob must see 0 rows in expense_splits
  select count(*) into v_count from public.expense_splits;
  if v_count <> 0 then raise exception 'FAIL: Bob saw Alice expense_splits'; end if;

  -- Bob must see 0 rows in settlements
  select count(*) into v_count from public.settlements where group_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  if v_count <> 0 then raise exception 'FAIL: Bob saw Alice settlements'; end if;

  -- Bob must see 0 rows in activity_log
  select count(*) into v_count from public.activity_log where group_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  if v_count <> 0 then raise exception 'FAIL: Bob saw Alice activity_log'; end if;

  -- Bob must see 0 rows for Alice's profile
  select count(*) into v_count from public.profiles where id = '11111111-1111-1111-1111-111111111111';
  if v_count <> 0 then raise exception 'FAIL: Bob saw Alice profile'; end if;

  -- Bob calling group_balances must raise
  begin
    perform public.group_balances('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
    raise exception 'FAIL: Bob called group_balances without error';
  exception when others then
    if sqlerrm not like '%Not a member%' then
      raise;
    end if;
  end;

  raise notice 'PASS: All RLS isolation assertions succeeded for Bob.';
end;
$$;

rollback;
