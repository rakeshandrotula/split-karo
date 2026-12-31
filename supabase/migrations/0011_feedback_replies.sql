-- 0011_feedback_replies.sql
-- Allow admin (rakesh.androtula@gmail.com) to reply to feedback/feature requests.

alter table public.feedback
  add column if not exists reply_content text check (
    reply_content is null or (char_length(trim(reply_content)) > 0 and char_length(reply_content) <= 2000)
  ),
  add column if not exists replied_at timestamptz,
  add column if not exists replied_by uuid references auth.users(id) on delete set null;

create policy "Admin can update feedback replies"
  on public.feedback
  for update
  to authenticated
  using (lower(coalesce(auth.jwt() ->> 'email', '')) = 'rakesh.androtula@gmail.com')
  with check (lower(coalesce(auth.jwt() ->> 'email', '')) = 'rakesh.androtula@gmail.com');

grant update on public.feedback to authenticated;
