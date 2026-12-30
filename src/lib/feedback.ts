import type { FeedbackCategory, FeedbackItem, FeedbackVote, FeedbackWithVotes } from '@/types/db';

export const FEEDBACK_CATEGORIES: { value: FeedbackCategory; label: string }[] = [
  { value: 'feature', label: 'Feature Request' },
  { value: 'bug', label: 'Bug Report' },
  { value: 'ui_ux', label: 'UI / UX' },
  { value: 'performance', label: 'Performance' },
  { value: 'other', label: 'Other' },
];

export function getCategoryLabel(category: FeedbackCategory): string {
  return FEEDBACK_CATEGORIES.find((c) => c.value === category)?.label ?? 'Other';
}

/**
 * Aggregates votes onto feedback items and sorts by net score descending
 * (most upvoted at the top, least at the bottom), breaking ties by upvotes
 * descending and then newest first.
 */
export function aggregateFeedback(
  items: FeedbackItem[],
  votes: FeedbackVote[],
  currentUserId: string | null | undefined,
): FeedbackWithVotes[] {
  const counts = new Map<string, { upvotes: number; downvotes: number; userVote: -1 | 0 | 1 }>();

  for (const v of votes) {
    let entry = counts.get(v.feedback_id);
    if (!entry) {
      entry = { upvotes: 0, downvotes: 0, userVote: 0 };
      counts.set(v.feedback_id, entry);
    }
    if (v.vote === 1) {
      entry.upvotes += 1;
    } else if (v.vote === -1) {
      entry.downvotes += 1;
    }
    if (currentUserId && v.user_id === currentUserId) {
      entry.userVote = v.vote;
    }
  }

  const enriched: FeedbackWithVotes[] = items.map((item) => {
    const entry = counts.get(item.id) ?? { upvotes: 0, downvotes: 0, userVote: 0 };
    return {
      ...item,
      upvotes: entry.upvotes,
      downvotes: entry.downvotes,
      score: entry.upvotes - entry.downvotes,
      user_vote: entry.userVote,
    };
  });

  enriched.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.upvotes !== a.upvotes) return b.upvotes - a.upvotes;
    return b.created_at.localeCompare(a.created_at);
  });

  return enriched;
}

/**
 * Returns up to `limit` (default 5) requests under consideration.
 * Prioritizes items explicitly marked `under_consideration`; if fewer than
 * `limit` exist, fills remaining slots with the highest-voted `open` or
 * `planned` items so the section is always informative.
 */
export function getTopUnderConsideration(
  sortedItems: FeedbackWithVotes[],
  limit = 5,
): FeedbackWithVotes[] {
  const underConsideration = sortedItems.filter((item) => item.status === 'under_consideration');
  if (underConsideration.length >= limit) {
    return underConsideration.slice(0, limit);
  }

  const usedIds = new Set(underConsideration.map((i) => i.id));
  const fallback = sortedItems.filter(
    (item) => !usedIds.has(item.id) && (item.status === 'open' || item.status === 'planned'),
  );

  return [...underConsideration, ...fallback].slice(0, limit);
}
