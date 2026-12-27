-- 0004_fix_groups_select_rls.sql
-- Allow group creator to SELECT the newly inserted row during INSERT ... RETURNING *

drop policy if exists groups_select on public.groups;

create policy groups_select on public.groups
  for select to authenticated
  using (is_group_member(id) or created_by = auth.uid());
