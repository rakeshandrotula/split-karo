import { describe, expect, it } from 'vitest';
import { aggregateFeedback, getTopUnderConsideration } from '@/lib/feedback';
import type { FeedbackItem, FeedbackVote } from '@/types/db';

const makeItem = (overrides: Partial<FeedbackItem> & { id: string }): FeedbackItem => ({
  user_id: 'u1',
  content: 'Sample feedback',
  category: 'feature',
  custom_criteria: null,
  status: 'open',
  created_at: '2026-12-30T10:00:00Z',
  ...overrides,
});

const makeVote = (feedback_id: string, user_id: string, vote: -1 | 1): FeedbackVote => ({
  feedback_id,
  user_id,
  vote,
  created_at: '2026-12-30T10:05:00Z',
});

describe('aggregateFeedback', () => {
  it('computes upvotes, downvotes, net score, and current user vote, sorted highest score first', () => {
    const items = [
      makeItem({ id: 'a', content: 'Low', created_at: '2026-12-30T10:00:00Z' }),
      makeItem({ id: 'b', content: 'High', created_at: '2026-12-30T09:00:00Z' }),
      makeItem({ id: 'c', content: 'Negative', created_at: '2026-12-30T11:00:00Z' }),
    ];
    const votes = [
      makeVote('b', 'u1', 1),
      makeVote('b', 'u2', 1),
      makeVote('a', 'u1', 1),
      makeVote('a', 'u2', -1),
      makeVote('c', 'u1', -1),
    ];

    const result = aggregateFeedback(items, votes, 'u1');
    expect(result.map((r) => r.id)).toEqual(['b', 'a', 'c']);
    expect(result[0]).toMatchObject({ upvotes: 2, downvotes: 0, score: 2, user_vote: 1 });
    expect(result[1]).toMatchObject({ upvotes: 1, downvotes: 1, score: 0, user_vote: 1 });
    expect(result[2]).toMatchObject({ upvotes: 0, downvotes: 1, score: -1, user_vote: -1 });
  });
});

describe('getTopUnderConsideration', () => {
  it('prioritizes under_consideration items and fills up to 5 with top open items', () => {
    const items = [
      makeItem({ id: '1', status: 'open' }),
      makeItem({ id: '2', status: 'under_consideration' }),
      makeItem({ id: '3', status: 'open' }),
      makeItem({ id: '4', status: 'completed' }),
      makeItem({ id: '5', status: 'open' }),
      makeItem({ id: '6', status: 'open' }),
      makeItem({ id: '7', status: 'open' }),
    ];
    const votes = [makeVote('1', 'u1', 1), makeVote('1', 'u2', 1)];
    const sorted = aggregateFeedback(items, votes, 'u1');
    const top5 = getTopUnderConsideration(sorted, 5);

    expect(top5).toHaveLength(5);
    expect(top5[0].id).toBe('2');
    expect(top5.some((i) => i.id === '4')).toBe(false);
  });
});
