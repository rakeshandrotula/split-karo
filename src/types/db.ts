import type { SplitType } from '@/lib/splits';

export interface Profile {
  id: string;
  email: string;
  display_name: string;
  created_at: string;
}

export interface Group {
  id: string;
  name: string;
  currency: string;
  created_by: string;
  created_at: string;
}

export interface GroupMember {
  group_id: string;
  user_id: string;
  role: 'admin' | 'member';
  joined_at: string;
  profiles?: Profile;
}

export interface GroupInvite {
  id: string;
  group_id: string;
  email: string | null;
  invited_by: string;
  status: 'pending' | 'accepted' | 'revoked';
  expires_at: string;
  created_at: string;
}

export interface ExpenseSplitRow {
  expense_id: string;
  user_id: string;
  owed_cents: number;
}

export interface Expense {
  id: string;
  group_id: string;
  description: string;
  amount_cents: number;
  paid_by: string;
  split_type: SplitType;
  expense_date: string;
  notes: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  expense_splits?: ExpenseSplitRow[];
}

export interface Settlement {
  id: string;
  group_id: string;
  from_user: string;
  to_user: string;
  amount_cents: number;
  settled_on: string;
  created_by: string;
  created_at: string;
  proof_path?: string | null;
}

export interface ActivityEntry {
  id: number;
  group_id: string;
  actor: string;
  action: string;
  payload: Record<string, unknown>;
  created_at: string;
}

export interface InvitePreview {
  group_name: string;
  currency: string;
  status: 'pending' | 'accepted' | 'revoked';
  expires_at: string;
  email_restricted: boolean;
  is_expired: boolean;
}

export type FeedbackCategory = 'feature' | 'bug' | 'ui_ux' | 'performance' | 'other';

export type FeedbackStatus = 'open' | 'under_consideration' | 'planned' | 'completed';

export interface FeedbackItem {
  id: string;
  user_id: string;
  content: string;
  category: FeedbackCategory;
  custom_criteria: string | null;
  status: FeedbackStatus;
  created_at: string;
  reply_content?: string | null;
  replied_at?: string | null;
  replied_by?: string | null;
}

export interface FeedbackVote {
  feedback_id: string;
  user_id: string;
  vote: -1 | 1;
  created_at: string;
}

export interface FeedbackWithVotes extends FeedbackItem {
  upvotes: number;
  downvotes: number;
  score: number;
  user_vote: -1 | 0 | 1;
}
