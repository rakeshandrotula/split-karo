-- 0003_grants.sql
-- Grant table-level privileges to the authenticated role so RLS policies apply.
-- anon remains revoked on all tables.

grant usage on schema public to authenticated;

grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.groups to authenticated;
grant select, update, delete on public.group_members to authenticated;
grant select on public.group_invites to authenticated;
grant select, insert, update, delete on public.expenses to authenticated;
grant select on public.expense_splits to authenticated;
grant select, insert, delete on public.settlements to authenticated;
grant select on public.activity_log to authenticated;
