import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowRight, Plus, Users } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { formatMoney } from '@/lib/money';
import { getPastelItemClass, OWED_CARD_CLASS, OWE_CARD_CLASS } from '@/lib/pastel';
import type { Group } from '@/types/db';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

interface GroupSummary extends Group {
  myNetCents: number;
}

const THREE_MONTHS_MS = 90 * 24 * 60 * 60 * 1000;

export function GroupsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [cleanupNotice, setCleanupNotice] = useState<string[] | null>(null);
  const cleanupStartedRef = useRef(false);

  const groupsQuery = useQuery({
    queryKey: ['groups', user?.id],
    enabled: Boolean(user),
    queryFn: async (): Promise<GroupSummary[]> => {
      const { data: groups, error } = await supabase
        .from('groups')
        .select('id, name, currency, created_by, created_at')
        .order('created_at', { ascending: false });

      if (error) throw error;
      if (!groups || groups.length === 0) return [];

      const summaries = await Promise.all(
        (groups as Group[]).map(async (g) => {
          const { data: balData } = await supabase.rpc('group_balances', { gid: g.id });
          const rows = (balData ?? []) as Array<{ user_id: string; net_cents: number }>;
          const mine = rows.find((r) => r.user_id === user!.id);
          return { ...g, myNetCents: Number(mine?.net_cents ?? 0) };
        }),
      );

      return summaries;
    },
  });

  const groups = groupsQuery.data ?? [];

  useEffect(() => {
    if (!user || groupsQuery.isLoading || groupsQuery.isError || cleanupStartedRef.current) return;

    const cutoff = Date.now() - THREE_MONTHS_MS;
    const oldGroups = groups.filter(
      (g) => g.created_by === user.id && new Date(g.created_at).getTime() < cutoff,
    );

    if (oldGroups.length === 0) return;

    cleanupStartedRef.current = true;
    setCleanupNotice(oldGroups.map((g) => g.name));

    void supabase.rpc('cleanup_old_groups').then(({ error }) => {
      if (!error) {
        void queryClient.invalidateQueries({ queryKey: ['groups', user.id] });
      }
    });
  }, [user, groups, groupsQuery.isLoading, groupsQuery.isError, queryClient]);

  return (
    <div className="space-y-6">
      {cleanupNotice && cleanupNotice.length > 0 && (
        <Card className="bg-amber-50/90 border-amber-200/80 dark:bg-amber-900/35 dark:border-amber-700/50">
          <CardContent className="flex items-start gap-3 p-4 text-sm text-amber-900 dark:text-amber-100">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
            <div>
              <p className="font-medium">
                Cleaning up {cleanupNotice.length} group{cleanupNotice.length > 1 ? 's' : ''} older than 3 months
              </p>
              <p className="text-xs text-amber-800/80 dark:text-amber-200/80 mt-0.5">
                {cleanupNotice.join(', ')} and their related data are being automatically deleted.
              </p>
            </div>
          </CardContent>
        </Card>
      )}
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Your groups</h1>
          <p className="text-sm text-muted-foreground">
            Private, invite-only spaces to track shared expenses.
          </p>
        </div>

        <Button className="shrink-0" asChild>
          <Link to="/groups/new">
            <Plus className="h-4 w-4" />
            New group
          </Link>
        </Button>
      </div>

      {!groupsQuery.isLoading && !groupsQuery.isError && groups.length > 0 && (() => {
        const byCurrency = new Map<string, { owedToYou: number; youOwe: number }>();
        for (const g of groups) {
          const entry = byCurrency.get(g.currency) ?? { owedToYou: 0, youOwe: 0 };
          if (g.myNetCents > 0) entry.owedToYou += g.myNetCents;
          else if (g.myNetCents < 0) entry.youOwe += Math.abs(g.myNetCents);
          byCurrency.set(g.currency, entry);
        }
        const entries = Array.from(byCurrency.entries());
        return (
          <div className="grid grid-cols-2 gap-3">
            <Card className={OWED_CARD_CLASS}>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">You are owed</p>
                <div className="mt-1 space-y-0.5">
                  {entries.map(([curr, totals]) => (
                    <p key={`owed-${curr}`} className="text-lg font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatMoney(totals.owedToYou, curr)}
                    </p>
                  ))}
                </div>
              </CardContent>
            </Card>
            <Card className={OWE_CARD_CLASS}>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">You owe</p>
                <div className="mt-1 space-y-0.5">
                  {entries.map(([curr, totals]) => (
                    <p key={`owe-${curr}`} className="text-lg font-bold tabular-nums text-rose-600 dark:text-rose-400">
                      {formatMoney(totals.youOwe, curr)}
                    </p>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        );
      })()}

      {groupsQuery.isLoading && (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 w-full rounded-xl" />
          ))}
        </div>
      )}

      {groupsQuery.isError && (
        <Card className="border-destructive/40">
          <CardContent className="p-6 text-center text-sm text-destructive">
            Could not load your groups. Check your Supabase connection and migrations.
          </CardContent>
        </Card>
      )}

      {!groupsQuery.isLoading && !groupsQuery.isError && groups.length === 0 && (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-12 text-center space-y-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-accent text-accent-foreground">
              <Users className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <h2 className="font-semibold">No groups yet</h2>
              <p className="text-sm text-muted-foreground max-w-xs">
                Create a group for a trip, flatmates, or dinner and invite friends with a private link.
              </p>
            </div>
            <Button asChild>
              <Link to="/groups/new">
                <Plus className="h-4 w-4" />
                Create your first group
              </Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {!groupsQuery.isLoading && groups.length > 0 && (
        <div className="space-y-3">
          {groups.map((group, idx) => {
            const net = group.myNetCents;
            return (
              <Link key={group.id} to={`/group/${group.id}`} className="block group">
                <Card className={`transition-colors hover:border-primary/40 hover:brightness-[0.98] dark:hover:brightness-110 ${getPastelItemClass(idx)}`}>
                  <CardContent className="flex items-center justify-between gap-4 p-4 sm:p-5">
                    <div className="min-w-0">
                      <h2 className="font-semibold truncate group-hover:text-primary transition-colors">
                        {group.name}
                      </h2>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {group.currency}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        {net === 0 ? (
                          <p className="text-sm font-medium text-muted-foreground">Settled up</p>
                        ) : net > 0 ? (
                          <>
                            <p className="text-[11px] text-emerald-600 dark:text-emerald-400">
                              you are owed
                            </p>
                            <p className="text-sm font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                              {formatMoney(net, group.currency)}
                            </p>
                          </>
                        ) : (
                          <>
                            <p className="text-[11px] text-rose-600 dark:text-rose-400">you owe</p>
                            <p className="text-sm font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                              {formatMoney(-net, group.currency)}
                            </p>
                          </>
                        )}
                      </div>
                      <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:translate-x-0.5 transition-transform" />
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
