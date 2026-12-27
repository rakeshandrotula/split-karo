-- 0008_settlement_proofs.sql
-- Store optional payment proof (image or PDF) in private Supabase Storage bucket `settlement-proofs`.

alter table public.settlements
  add column if not exists proof_path text;

create or replace function record_settlement(
  p_group_id uuid,
  p_from uuid,
  p_to uuid,
  p_amount_cents bigint,
  p_date date default current_date,
  p_proof_path text default null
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

  insert into public.settlements (group_id, from_user, to_user, amount_cents, settled_on, created_by, proof_path)
  values (p_group_id, p_from, p_to, p_amount_cents, coalesce(p_date, current_date), auth.uid(), p_proof_path)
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
      'amount_cents', p_amount_cents,
      'has_proof', (p_proof_path is not null)
    )
  );

  return v_settlement_id;
end;
$$;

-- Create private storage bucket for settlement proofs (5 MB max, images & PDFs)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'settlement-proofs',
  'settlement-proofs',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf']
)
on conflict (id) do nothing;

-- Storage RLS: only members of the group folder (<group_id>/<filename>) can upload or view
drop policy if exists settlement_proofs_select on storage.objects;
create policy settlement_proofs_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'settlement-proofs'
    and is_group_member((storage.foldername(name))[1]::uuid)
  );

drop policy if exists settlement_proofs_insert on storage.objects;
create policy settlement_proofs_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'settlement-proofs'
    and is_group_member((storage.foldername(name))[1]::uuid)
  );
