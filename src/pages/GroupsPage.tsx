import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowRight, Plus, Users } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { formatMoney, SUPPORTED_CURRENCIES } from '@/lib/money';
import type { Group } from '@/types/db';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';

const createGroupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Group name is required.')
    .max(80, 'Group name must be 80 characters or fewer.'),
  currency: z.string().length(3),
});

interface GroupSummary extends Group {
  myNetCents: number;
}

export function GroupsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);

  const form = useForm<z.infer<typeof createGroupSchema>>({
    resolver: zodResolver(createGroupSchema),
    defaultValues: { name: '', currency: 'INR' },
  });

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

  const createGroupMutation = useMutation({
    mutationFn: async (values: z.infer<typeof createGroupSchema>) => {
      if (!user) throw new Error('Not signed in');
      const { data, error } = await supabase
        .from('groups')
        .insert({
          name: values.name,
          currency: values.currency,
          created_by: user.id,
        })
        .select()
        .single();

      if (error) throw error;
      return data as Group;
    },
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['groups'] });
      setDialogOpen(false);
      form.reset({ name: '', currency: 'INR' });
      toast.success(`Created "${created.name}"`);
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Could not create group.');
    },
  });

  const groups = groupsQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Your groups</h1>
          <p className="text-sm text-muted-foreground">
            Private, invite-only spaces to track shared expenses.
          </p>
        </div>

        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button className="shrink-0">
              <Plus className="h-4 w-4" />
              New group
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create a group</DialogTitle>
              <DialogDescription>
                Start a new expense group. You&apos;ll be the admin and can invite others by link.
              </DialogDescription>
            </DialogHeader>
            <form
              onSubmit={form.handleSubmit((vals) => createGroupMutation.mutate(vals))}
              className="space-y-4"
            >
              <div className="space-y-2">
                <Label htmlFor="group-name">Group name</Label>
                <Input
                  id="group-name"
                  placeholder="e.g. Goa Trip, Flatmates"
                  {...form.register('name')}
                />
                {form.formState.errors.name && (
                  <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="group-currency">Currency</Label>
                <select
                  id="group-currency"
                  className="flex h-10 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  {...form.register('currency')}
                >
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDialogOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={createGroupMutation.isPending}>
                  {createGroupMutation.isPending ? 'Creating...' : 'Create group'}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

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
            <Button onClick={() => setDialogOpen(true)}>
              <Plus className="h-4 w-4" />
              Create your first group
            </Button>
          </CardContent>
        </Card>
      )}

      {!groupsQuery.isLoading && groups.length > 0 && (
        <div className="space-y-3">
          {groups.map((group) => {
            const net = group.myNetCents;
            return (
              <Link key={group.id} to={`/group/${group.id}`} className="block group">
                <Card className="transition-colors hover:border-primary/40 hover:bg-muted/30">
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
