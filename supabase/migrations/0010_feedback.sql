-- 0010_feedback.sql
-- Global community feedback & voting visible to all authenticated users.

create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  content text not null check (char_length(trim(content)) > 0 and char_length(content) <= 2000),
  category text not null default 'feature' check (category in ('feature', 'bug', 'ui_ux', 'performance', 'other')),
  custom_criteria text check (custom_criteria is null or char_length(custom_criteria) <= 100),
  status text not null default 'open' check (status in ('open', 'under_consideration', 'planned', 'completed')),
  created_at timestamptz not null default now()
);

create index if not exists idx_feedback_created_at on public.feedback (created_at desc);
create index if not exists idx_feedback_status on public.feedback (status);

create table if not exists public.feedback_votes (
  feedback_id uuid not null references public.feedback(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  vote smallint not null check (vote in (-1, 1)),
  created_at timestamptz not null default now(),
  primary key (feedback_id, user_id)
);

create index if not exists idx_feedback_votes_feedback_id on public.feedback_votes (feedback_id);

alter table public.feedback enable row level security;
alter table public.feedback_votes enable row level security;

-- Any logged-in user can view all feedback
create policy "Authenticated users can view all feedback"
  on public.feedback
  for select
  to authenticated
  using (auth.uid() is not null);

-- Any logged-in user can submit feedback as themselves
create policy "Authenticated users can insert own feedback"
  on public.feedback
  for insert
  to authenticated
  with check (auth.uid() = user_id);

-- Users can delete their own feedback
create policy "Users can delete own feedback"
  on public.feedback
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- Any logged-in user can view all votes
create policy "Authenticated users can view all feedback votes"
  on public.feedback_votes
  for select
  to authenticated
  using (auth.uid() is not null);

-- Any logged-in user can insert their own vote
create policy "Authenticated users can insert own vote"
  on public.feedback_votes
  for insert
  to authenticated
  with check (auth.uid() = user_id);

-- Any logged-in user can update their own vote
create policy "Authenticated users can update own vote"
  on public.feedback_votes
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Any logged-in user can delete their own vote
create policy "Authenticated users can delete own vote"
  on public.feedback_votes
  for delete
  to authenticated
  using (auth.uid() = user_id);

grant select, insert, delete on public.feedback to authenticated;
grant select, insert, update, delete on public.feedback_votes to authenticated;
