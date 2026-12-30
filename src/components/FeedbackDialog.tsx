import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquarePlus, Send, Sparkles, Tag, ThumbsDown, ThumbsUp } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import {
  aggregateFeedback,
  FEEDBACK_CATEGORIES,
  getCategoryLabel,
  getTopUnderConsideration,
} from '@/lib/feedback';
import type { FeedbackCategory, FeedbackItem, FeedbackVote } from '@/types/db';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';

export function FeedbackDialog() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<FeedbackCategory>('feature');
  const [customCriteria, setCustomCriteria] = useState('');

  const { data: rawData, isLoading } = useQuery({
    queryKey: ['community-feedback'],
    enabled: open && Boolean(user),
    queryFn: async () => {
      const [itemsRes, votesRes] = await Promise.all([
        supabase.from('feedback').select('*').order('created_at', { ascending: false }),
        supabase.from('feedback_votes').select('*'),
      ]);
      if (itemsRes.error) throw itemsRes.error;
      if (votesRes.error) throw votesRes.error;
      return {
        items: (itemsRes.data ?? []) as FeedbackItem[],
        votes: (votesRes.data ?? []) as FeedbackVote[],
      };
    },
  });

  const sortedFeedback = useMemo(() => {
    if (!rawData) return [];
    return aggregateFeedback(rawData.items, rawData.votes, user?.id);
  }, [rawData, user?.id]);

  const topFive = useMemo(() => getTopUnderConsideration(sortedFeedback, 5), [sortedFeedback]);

  const submitMutation = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error('Please sign in to submit feedback.');
      const trimmed = content.trim();
      if (!trimmed) throw new Error('Please enter your feedback.');

      const { error } = await supabase.from('feedback').insert({
        user_id: user.id,
        content: trimmed,
        category,
        custom_criteria: customCriteria.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setContent('');
      setCustomCriteria('');
      setCategory('feature');
      toast.success('Feedback submitted! Thank you.');
      queryClient.invalidateQueries({ queryKey: ['community-feedback'] });
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Could not submit feedback');
    },
  });

  const voteMutation = useMutation({
    mutationFn: async ({
      feedbackId,
      targetVote,
      currentVote,
    }: {
      feedbackId: string;
      targetVote: -1 | 1;
      currentVote: -1 | 0 | 1;
    }) => {
      if (!user) throw new Error('Please sign in to vote.');

      if (currentVote === targetVote) {
        const { error } = await supabase
          .from('feedback_votes')
          .delete()
          .eq('feedback_id', feedbackId)
          .eq('user_id', user.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('feedback_votes').upsert(
          {
            feedback_id: feedbackId,
            user_id: user.id,
            vote: targetVote,
          },
          { onConflict: 'feedback_id,user_id' },
        );
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['community-feedback'] });
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Could not update vote');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitMutation.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-1.5" aria-label="Feedback">
          <MessageSquarePlus className="h-4 w-4" />
          <span className="hidden sm:inline">Feedback</span>
        </Button>
      </DialogTrigger>

      <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col gap-4 overflow-hidden glass-surface">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MessageSquarePlus className="h-5 w-5 text-primary" />
            Feedback &amp; Feature Requests
          </DialogTitle>
          <DialogDescription>
            Share ideas, report issues, or upvote what you want built next.
          </DialogDescription>
        </DialogHeader>

        {!user ? (
          <div className="rounded-lg border bg-muted/40 p-6 text-center space-y-3">
            <p className="text-sm text-muted-foreground">
              Sign in to submit feedback, see what&apos;s under consideration, and vote on requests.
            </p>
            <Button asChild size="sm" onClick={() => setOpen(false)}>
              <Link to="/login">Sign in</Link>
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-4 overflow-hidden">
            {/* Submit Feedback Form */}
            <form
              onSubmit={handleSubmit}
              className="space-y-3 rounded-xl border border-slate-200/80 dark:border-white/20 bg-white/75 dark:bg-slate-800/60 backdrop-blur-md p-3.5 shadow-sm"
            >
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="What would make split-karo better? Describe a feature, bug, or improvement..."
                rows={2}
                maxLength={2000}
                className="w-full rounded-lg border border-slate-300/80 dark:border-white/20 bg-white/90 dark:bg-slate-900/70 px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring resize-none"
                required
              />

              <div className="flex flex-wrap items-center gap-1.5">
                {FEEDBACK_CATEGORIES.map((cat) => (
                  <button
                    key={cat.value}
                    type="button"
                    onClick={() => setCategory(cat.value)}
                    className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors border ${
                      category === cat.value
                        ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                        : 'bg-white/80 dark:bg-slate-800/70 text-foreground/80 border-slate-300/80 dark:border-white/20 hover:text-foreground hover:bg-white dark:hover:bg-slate-800'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Tag className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    value={customCriteria}
                    onChange={(e) => setCustomCriteria(e.target.value)}
                    placeholder="Optional criteria / area (e.g. Settlements, Mobile)"
                    maxLength={100}
                    className="pl-8 h-8 text-xs bg-white/90 dark:bg-slate-900/70 border-slate-300/80 dark:border-white/20"
                  />
                </div>
                <Button
                  type="submit"
                  size="sm"
                  disabled={submitMutation.isPending || !content.trim()}
                  className="gap-1.5 h-8"
                >
                  <Send className="h-3.5 w-3.5" />
                  {submitMutation.isPending ? 'Sending...' : 'Submit'}
                </Button>
              </div>
            </form>

            {/* Top 5 Under Consideration */}
            {topFive.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                  Top {topFive.length} Under Consideration
                </div>
                <div className="grid gap-1.5">
                  {topFive.map((item, idx) => (
                    <div
                      key={`top-${item.id}`}
                      className="flex items-center justify-between gap-2 rounded-md border bg-amber-500/5 border-amber-500/20 px-2.5 py-1.5 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono font-semibold text-amber-600 dark:text-amber-400 shrink-0">
                          #{idx + 1}
                        </span>
                        <span className="truncate font-medium">{item.content}</span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                          {getCategoryLabel(item.category)}
                        </Badge>
                        <span className="font-mono text-[11px] font-semibold tabular-nums">
                          {item.score > 0 ? `+${item.score}` : item.score}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <Separator />

            {/* All Community Feedback (Scrollable, sorted by net votes) */}
            <div className="space-y-2 flex-1 min-h-0 flex flex-col">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <span>All Community Feedback ({sortedFeedback.length})</span>
                <span className="font-normal normal-case">Sorted by most upvoted</span>
              </div>

              <div className="max-h-[280px] overflow-y-auto pr-1 space-y-2">
                {isLoading ? (
                  <p className="text-xs text-muted-foreground py-4 text-center">
                    Loading feedback...
                  </p>
                ) : sortedFeedback.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-6 text-center">
                    No feedback yet. Be the first to share an idea!
                  </p>
                ) : (
                  sortedFeedback.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-start justify-between gap-3 rounded-xl border border-slate-200/80 dark:border-white/20 bg-white/70 dark:bg-slate-800/55 backdrop-blur-sm p-3 text-sm shadow-sm"
                    >
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <p className="text-sm leading-snug break-words">{item.content}</p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="secondary" className="text-[10px]">
                            {getCategoryLabel(item.category)}
                          </Badge>
                          {item.custom_criteria && (
                            <Badge variant="outline" className="text-[10px]">
                              {item.custom_criteria}
                            </Badge>
                          )}
                          {item.status !== 'open' && (
                            <Badge variant="outline" className="text-[10px] capitalize">
                              {item.status.replace('_', ' ')}
                            </Badge>
                          )}
                          <span className="text-[11px] text-muted-foreground">
                            {new Date(item.created_at).toLocaleDateString()}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          type="button"
                          variant={item.user_vote === 1 ? 'default' : 'outline'}
                          size="sm"
                          className="h-7 px-2 gap-1 text-xs"
                          disabled={voteMutation.isPending}
                          onClick={() =>
                            voteMutation.mutate({
                              feedbackId: item.id,
                              targetVote: 1,
                              currentVote: item.user_vote,
                            })
                          }
                          aria-label="Upvote"
                        >
                          <ThumbsUp className="h-3 w-3" />
                          <span className="tabular-nums">{item.upvotes}</span>
                        </Button>
                        <Button
                          type="button"
                          variant={item.user_vote === -1 ? 'destructive' : 'outline'}
                          size="sm"
                          className="h-7 px-2 gap-1 text-xs"
                          disabled={voteMutation.isPending}
                          onClick={() =>
                            voteMutation.mutate({
                              feedbackId: item.id,
                              targetVote: -1,
                              currentVote: item.user_vote,
                            })
                          }
                          aria-label="Downvote"
                        >
                          <ThumbsDown className="h-3 w-3" />
                          <span className="tabular-nums">{item.downvotes}</span>
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
