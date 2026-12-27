import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  HandCoins,
  Link2,
  LogOut,
  Pencil,
  Plus,
  Receipt,
  Search,
  Share2,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { formatMoney } from '@/lib/money';
import { simplifyDebts, type NetBalance, type SplitAllocation, type SplitType } from '@/lib/splits';
import type { ActivityEntry, Expense, Group, GroupInvite, GroupMember, Settlement } from '@/types/db';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Skeleton } from '@/components/ui/skeleton';
import { ExpenseDialog } from '@/components/ExpenseDialog';
import { SettleUpDialog } from '@/components/SettleUpDialog';

function buildJoinLink(rawToken: string): string {
  const base = `${window.location.origin}${window.location.pathname}`.replace(/\/?$/, '/');
  return `${base}#/join/${rawToken}`;
}

export function GroupPage() {
  const { id: groupId } = useParams<{ id: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [expenseDialogOpen, setExpenseDialogOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [settleOpen, setSettleOpen] = useState(false);
  const [settlePrefill, setSettlePrefill] = useState<{
    from_user?: string;
    to_user?: string;
    amount_cents?: number;
  }>({});
  const [inviteEmail, setInviteEmail] = useState('');
  const [lastInviteLink, setLastInviteLink] = useState<string | null>(() => {
    if (typeof window === 'undefined' || !groupId) return null;
    return window.localStorage.getItem(`split-karo-invite-${groupId}`);
  });

  const groupQuery = useQuery({
    queryKey: ['group', groupId],
    enabled: Boolean(groupId),
    queryFn: async (): Promise<Group> => {
      const { data, error } = await supabase
        .from('groups')
        .select('id, name, currency, created_by, created_at')
        .eq('id', groupId!)
        .single();
      if (error) throw error;
      return data as Group;
    },
  });

  const membersQuery = useQuery({
    queryKey: ['group-members', groupId],
    enabled: Boolean(groupId),
    queryFn: async (): Promise<GroupMember[]> => {
      const { data, error } = await supabase
        .from('group_members')
        .select('group_id, user_id, role, joined_at, profiles(id, email, display_name, created_at)')
        .eq('group_id', groupId!)
        .order('joined_at', { ascending: true });
      if (error) throw error;
      return (data ?? []) as unknown as GroupMember[];
    },
  });

  const expensesQuery = useQuery({
    queryKey: ['group-expenses', groupId],
    enabled: Boolean(groupId),
    queryFn: async (): Promise<Expense[]> => {
      const { data, error } = await supabase
        .from('expenses')
        .select(
          'id, group_id, description, amount_cents, paid_by, split_type, expense_date, notes, created_by, created_at, updated_at, deleted_at, expense_splits(expense_id, user_id, owed_cents)',
        )
        .eq('group_id', groupId!)
        .is('deleted_at', null)
        .order('expense_date', { ascending: false })
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as Expense[];
    },
  });

  const balancesQuery = useQuery({
    queryKey: ['group-balances', groupId],
    enabled: Boolean(groupId),
    queryFn: async (): Promise<NetBalance[]> => {
      const { data, error } = await supabase.rpc('group_balances', { gid: groupId! });
      if (error) throw error;
      return ((data ?? []) as Array<{ user_id: string; net_cents: number }>).map((b) => ({
        user_id: b.user_id,
        net_cents: Number(b.net_cents),
      }));
    },
  });

  const settlementsQuery = useQuery({
    queryKey: ['group-settlements', groupId],
    enabled: Boolean(groupId),
    queryFn: async (): Promise<Settlement[]> => {
      const { data, error } = await supabase
        .from('settlements')
        .select('id, group_id, from_user, to_user, amount_cents, settled_on, created_by, created_at, proof_path')
        .eq('group_id', groupId!)
        .order('settled_on', { ascending: false })
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as Settlement[];
    },
  });

  const activityQuery = useQuery({
    queryKey: ['group-activity', groupId],
    enabled: Boolean(groupId),
    queryFn: async (): Promise<ActivityEntry[]> => {
      const { data, error } = await supabase
        .from('activity_log')
        .select('id, group_id, actor, action, payload, created_at')
        .eq('group_id', groupId!)
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data ?? []) as ActivityEntry[];
    },
  });

  const members = membersQuery.data ?? [];
  const isAdmin = members.some((m) => m.user_id === user?.id && m.role === 'admin');

  const invitesQuery = useQuery({
    queryKey: ['group-invites', groupId],
    enabled: Boolean(groupId && isAdmin),
    queryFn: async (): Promise<GroupInvite[]> => {
      const { data, error } = await supabase
        .from('group_invites')
        .select('id, group_id, email, invited_by, status, expires_at, created_at')
        .eq('group_id', groupId!)
        .eq('status', 'pending')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as GroupInvite[];
    },
  });

  const knownContactsQuery = useQuery({
    queryKey: ['known-contacts', groupId],
    enabled: Boolean(groupId && isAdmin),
    queryFn: async (): Promise<Array<{ id: string; email: string; display_name: string }>> => {
      const { data, error } = await supabase.rpc('get_known_contacts', {
        p_group_id: groupId!,
      });
      if (error) return [];
      return (data ?? []) as Array<{ id: string; email: string; display_name: string }>;
    },
  });

  const addKnownMemberMutation = useMutation({
    mutationFn: async (userId: string) => {
      const { error } = await supabase.rpc('add_known_member', {
        p_group_id: groupId!,
        p_user_id: userId,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['group-members', groupId] });
      queryClient.invalidateQueries({ queryKey: ['known-contacts', groupId] });
      queryClient.invalidateQueries({ queryKey: ['group-activity', groupId] });
      toast.success('Member added to group!');
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Could not add member.');
    },
  });

  const invalidateGroupData = () => {
    queryClient.invalidateQueries({ queryKey: ['group-expenses', groupId] });
    queryClient.invalidateQueries({ queryKey: ['group-balances', groupId] });
    queryClient.invalidateQueries({ queryKey: ['group-settlements', groupId] });
    queryClient.invalidateQueries({ queryKey: ['group-activity', groupId] });
    queryClient.invalidateQueries({ queryKey: ['groups'] });
  };

  const nameOf = (userId: string) => {
    if (userId === user?.id) return 'You';
    const found = members.find((m) => m.user_id === userId);
    return found?.profiles?.display_name?.trim() || found?.profiles?.email?.split('@')[0] || 'Member';
  };

  const saveExpenseMutation = useMutation({
    mutationFn: async (payload: {
      id?: string;
      description: string;
      amount_cents: number;
      paid_by: string;
      split_type: SplitType;
      expense_date: string;
      notes: string;
      splits: SplitAllocation[];
    }) => {
      if (payload.id) {
        const { error } = await supabase.rpc('update_expense', {
          p_expense_id: payload.id,
          p_description: payload.description,
          p_amount_cents: payload.amount_cents,
          p_paid_by: payload.paid_by,
          p_split_type: payload.split_type,
          p_date: payload.expense_date,
          p_notes: payload.notes || null,
          p_splits: payload.splits,
        });
        if (error) throw error;
      } else {
        const { error } = await supabase.rpc('add_expense', {
          p_group_id: groupId!,
          p_description: payload.description,
          p_amount_cents: payload.amount_cents,
          p_paid_by: payload.paid_by,
          p_split_type: payload.split_type,
          p_date: payload.expense_date,
          p_notes: payload.notes || null,
          p_splits: payload.splits,
        });
        if (error) throw error;
      }
    },
    onSuccess: (_data, vars) => {
      invalidateGroupData();
      toast.success(vars.id ? 'Expense updated.' : 'Expense added.');
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Could not save expense.');
    },
  });

  const deleteExpenseMutation = useMutation({
    mutationFn: async (expenseId: string) => {
      const { error } = await supabase.rpc('delete_expense', { p_expense_id: expenseId });
      if (error) throw error;
    },
    onMutate: async (expenseId) => {
      await queryClient.cancelQueries({ queryKey: ['group-expenses', groupId] });
      const prev = queryClient.getQueryData<Expense[]>(['group-expenses', groupId]);
      queryClient.setQueryData<Expense[]>(
        ['group-expenses', groupId],
        (old) => old?.filter((e) => e.id !== expenseId) ?? [],
      );
      return { prev };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.prev) {
        queryClient.setQueryData(['group-expenses', groupId], ctx.prev);
      }
      toast.error('Could not delete expense.');
    },
    onSuccess: () => {
      invalidateGroupData();
      toast.success('Expense deleted.');
    },
  });

  const settleMutation = useMutation({
    mutationFn: async (payload: {
      from_user: string;
      to_user: string;
      amount_cents: number;
      settled_on: string;
      proofFile?: File | null;
    }) => {
      let proofPath: string | null = null;
      if (payload.proofFile) {
        const ext = payload.proofFile.name.split('.').pop() || 'bin';
        const path = `${groupId!}/${crypto.randomUUID()}.${ext}`;
        const { error: uploadError } = await supabase.storage
          .from('settlement-proofs')
          .upload(path, payload.proofFile);
        if (uploadError) throw uploadError;
        proofPath = path;
      }

      const { error } = await supabase.rpc('record_settlement', {
        p_group_id: groupId!,
        p_from: payload.from_user,
        p_to: payload.to_user,
        p_amount_cents: payload.amount_cents,
        p_date: payload.settled_on,
        p_proof_path: proofPath,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      invalidateGroupData();
      toast.success('Settlement recorded!');
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Could not record settlement.');
    },
  });

  const createInviteMutation = useMutation({
    mutationFn: async (email: string) => {
      const { data, error } = await supabase.rpc('create_invite', {
        p_group_id: groupId!,
        p_email: email.trim() || null,
      });
      if (error) throw error;
      return data as string;
    },
    onSuccess: (rawToken) => {
      const link = buildJoinLink(rawToken);
      setLastInviteLink(link);
      if (groupId) {
        window.localStorage.setItem(`split-karo-invite-${groupId}`, link);
      }
      setInviteEmail('');
      queryClient.invalidateQueries({ queryKey: ['group-invites', groupId] });
      queryClient.invalidateQueries({ queryKey: ['group-activity', groupId] });
      toast.success('Invite link created! Copy or share it below.');
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Could not create invite link.');
    },
  });

  const autoCreatedRef = useRef(false);
  useEffect(() => {
    if (isAdmin && !lastInviteLink && !autoCreatedRef.current && !createInviteMutation.isPending) {
      autoCreatedRef.current = true;
      createInviteMutation.mutate('');
    }
  }, [isAdmin, lastInviteLink, createInviteMutation]);

  const revokeInviteMutation = useMutation({
    mutationFn: async (inviteId: string) => {
      const { error } = await supabase.rpc('revoke_invite', { p_invite_id: inviteId });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['group-invites', groupId] });
      toast.success('Invite revoked.');
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Could not revoke invite.');
    },
  });

  const leaveGroupMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from('group_members')
        .delete()
        .eq('group_id', groupId!)
        .eq('user_id', user!.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['groups'] });
      toast.success('You left the group.');
      navigate('/', { replace: true });
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Could not leave group.');
    },
  });

  const cloneGroupMutation = useMutation({
    mutationFn: async (newName: string) => {
      const { data, error } = await supabase.rpc('clone_group', {
        p_source_group_id: groupId!,
        p_new_name: newName,
      });
      if (error) throw error;
      return data as string;
    },
    onSuccess: (newId) => {
      queryClient.invalidateQueries({ queryKey: ['groups'] });
      toast.success('Group cloned with all members!');
      navigate(`/group/${newId}`);
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Could not clone group.');
    },
  });

  const filteredExpenses = useMemo(() => {
    const list = expensesQuery.data ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (e) =>
        e.description.toLowerCase().includes(q) ||
        (e.notes ?? '').toLowerCase().includes(q),
    );
  }, [expensesQuery.data, search]);

  const groupedExpenses = useMemo(() => {
    const map = new Map<string, Expense[]>();
    for (const exp of filteredExpenses) {
      const arr = map.get(exp.expense_date) ?? [];
      arr.push(exp);
      map.set(exp.expense_date, arr);
    }
    return Array.from(map.entries());
  }, [filteredExpenses]);

  const simplifiedPayments = useMemo(
    () => simplifyDebts(balancesQuery.data ?? []),
    [balancesQuery.data],
  );

  if (groupQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (groupQuery.isError || !groupQuery.data) {
    return (
      <Card>
        <CardContent className="p-8 text-center space-y-3">
          <p className="font-semibold">Group not found</p>
          <p className="text-sm text-muted-foreground">
            You may not have access to this group.
          </p>
          <Button variant="outline" asChild>
            <Link to="/">Back to groups</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const group = groupQuery.data;
  const currency = group.currency;

  const formatActivityText = (entry: ActivityEntry): string => {
    const actor = nameOf(entry.actor);
    const p = entry.payload ?? {};
    switch (entry.action) {
      case 'group_created':
        return `${actor} created "${String(p.name ?? group.name)}"`;
      case 'expense_added':
        return `${actor} added "${String(p.description ?? 'expense')}" (${formatMoney(Number(p.amount_cents ?? 0), currency)})`;
      case 'expense_edited':
        return `${actor} edited "${String(p.description ?? 'expense')}" (${formatMoney(Number(p.amount_cents ?? 0), currency)})`;
      case 'expense_deleted':
        return `${actor} deleted "${String(p.description ?? 'expense')}"`;
      case 'settled':
        return `${actor} recorded a settlement of ${formatMoney(Number(p.amount_cents ?? 0), currency)}`;
      case 'member_joined':
        return `${actor} joined the group`;
      case 'invite_created':
        return `${actor} created an invite link`;
      case 'invite_revoked':
        return `${actor} revoked an invite link`;
      default:
        return `${actor} performed ${entry.action}`;
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Button variant="ghost" size="icon" asChild aria-label="Back to groups">
            <Link to="/">
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight truncate">{group.name}</h1>
            <p className="text-xs text-muted-foreground">
              {members.length} member{members.length === 1 ? '' : 's'} · {currency}
            </p>
          </div>
        </div>

        <Button
          onClick={() => {
            setEditingExpense(null);
            setExpenseDialogOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          Add expense
        </Button>
      </div>

      <Tabs defaultValue="expenses">
        <TabsList>
          <TabsTrigger value="expenses">Expenses</TabsTrigger>
          <TabsTrigger value="balances">Balances</TabsTrigger>
          <TabsTrigger value="members">Members</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
        </TabsList>

        {/* EXPENSES TAB */}
        <TabsContent value="expenses" className="space-y-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search expenses..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>

          {expensesQuery.isLoading && (
            <div className="space-y-2">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          )}

          {!expensesQuery.isLoading && groupedExpenses.length === 0 && (
            <Card className="border-dashed">
              <CardContent className="flex flex-col items-center py-10 text-center space-y-2">
                <Receipt className="h-8 w-8 text-muted-foreground" />
                <p className="font-medium text-sm">
                  {search ? 'No matching expenses' : 'No expenses yet'}
                </p>
                <p className="text-xs text-muted-foreground">
                  {search
                    ? 'Try a different search term.'
                    : 'Tap "Add expense" to log your first shared bill.'}
                </p>
              </CardContent>
            </Card>
          )}

          {groupedExpenses.map(([date, list]) => (
            <div key={date} className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground px-1">{date}</p>
              <div className="space-y-2">
                {list.map((exp) => {
                  const mySplit = exp.expense_splits?.find((s) => s.user_id === user?.id);
                  return (
                    <Card key={exp.id}>
                      <CardContent className="flex items-center justify-between gap-3 p-4">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p className="font-medium truncate">{exp.description}</p>
                            <Badge variant="secondary" className="text-[10px] capitalize">
                              {exp.split_type}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {nameOf(exp.paid_by)} paid{' '}
                            <span className="font-medium text-foreground tabular-nums">
                              {formatMoney(exp.amount_cents, currency)}
                            </span>
                            {mySplit && (
                              <>
                                {' '}
                                · your share{' '}
                                <span className="tabular-nums">
                                  {formatMoney(mySplit.owed_cents, currency)}
                                </span>
                              </>
                            )}
                          </p>
                          {exp.notes && (
                            <p className="text-xs text-muted-foreground italic mt-1 truncate">
                              {exp.notes}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Edit expense"
                            onClick={() => {
                              setEditingExpense(exp);
                              setExpenseDialogOpen(true);
                            }}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Delete expense"
                            onClick={() => deleteExpenseMutation.mutate(exp.id)}
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </div>
          ))}
        </TabsContent>

        {/* BALANCES TAB */}
        <TabsContent value="balances" className="space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Simplified payments (minimum transactions)</h2>
            <Button
              size="sm"
              variant="outline"
              disabled={members.length < 2}
              onClick={() => {
                setSettlePrefill({});
                setSettleOpen(true);
              }}
            >
              <HandCoins className="h-4 w-4" />
              Settle up
            </Button>
          </div>

          {simplifiedPayments.length === 0 ? (
            <Card>
              <CardContent className="p-6 text-center text-sm text-muted-foreground">
                Everyone is settled up!
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-2">
              {simplifiedPayments.map((p) => (
                <Card key={`${p.from_user}-${p.to_user}`}>
                  <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div className="flex items-center gap-2 text-sm">
                      <span className="font-medium">{nameOf(p.from_user)}</span>
                      <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                      <span className="font-medium">{nameOf(p.to_user)}</span>
                      <span className="font-semibold tabular-nums text-primary">
                        {formatMoney(p.amount_cents, currency)}
                      </span>
                    </div>
                    <Button
                      size="sm"
                      onClick={() => {
                        setSettlePrefill({
                          from_user: p.from_user,
                          to_user: p.to_user,
                          amount_cents: p.amount_cents,
                        });
                        setSettleOpen(true);
                      }}
                    >
                      Settle
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          <div className="space-y-2">
            <h2 className="text-sm font-semibold">Member net balances</h2>
            <Card>
              <CardContent className="divide-y p-0">
                {(balancesQuery.data ?? []).map((b) => (
                  <div key={b.user_id} className="flex items-center justify-between px-4 py-3 text-sm">
                    <span className="font-medium">{nameOf(b.user_id)}</span>
                    <span
                      className={`font-semibold tabular-nums ${
                        b.net_cents > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : b.net_cents < 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-muted-foreground'
                      }`}
                    >
                      {b.net_cents === 0
                        ? 'Settled'
                        : b.net_cents > 0
                          ? `+${formatMoney(b.net_cents, currency)}`
                          : `-${formatMoney(-b.net_cents, currency)}`}
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          {(settlementsQuery.data ?? []).length > 0 && (
            <div className="space-y-2">
              <h2 className="text-sm font-semibold">Settlement history</h2>
              <Card>
                <CardContent className="divide-y p-0">
                  {(settlementsQuery.data ?? []).map((st) => (
                    <div key={st.id} className="flex items-center justify-between gap-2 px-4 py-3 text-xs">
                      <span>
                        <strong className="text-foreground">{nameOf(st.from_user)}</strong> paid{' '}
                        <strong className="text-foreground">{nameOf(st.to_user)}</strong> on{' '}
                        {st.settled_on}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        {st.proof_path && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-xs"
                            onClick={async () => {
                              const { data, error } = await supabase.storage
                                .from('settlement-proofs')
                                .createSignedUrl(st.proof_path!, 60);
                              if (error || !data?.signedUrl) {
                                toast.error('Could not open proof.');
                                return;
                              }
                              window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
                            }}
                          >
                            View proof
                          </Button>
                        )}
                        <span className="font-semibold tabular-nums text-foreground">
                          {formatMoney(st.amount_cents, currency)}
                        </span>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
          )}
        </TabsContent>

        {/* MEMBERS TAB */}
        <TabsContent value="members" className="space-y-5">
          <Card>
            <CardContent className="divide-y p-0">
              {members.map((m) => (
                <div key={m.user_id} className="flex items-center justify-between px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">
                      {nameOf(m.user_id)}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">
                      {m.profiles?.email}
                    </p>
                  </div>
                  <Badge variant={m.role === 'admin' ? 'default' : 'secondary'} className="capitalize">
                    {m.role}
                  </Badge>
                </div>
              ))}
            </CardContent>
          </Card>

          {isAdmin && (knownContactsQuery.data ?? []).length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Add from your other groups</CardTitle>
                <CardDescription>
                  People you already share another group with can be added directly.
                </CardDescription>
              </CardHeader>
              <CardContent className="divide-y p-0">
                {(knownContactsQuery.data ?? []).map((contact) => (
                  <div
                    key={contact.id}
                    className="flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">
                        {contact.display_name || contact.email.split('@')[0]}
                      </p>
                      <p className="text-xs text-muted-foreground truncate">{contact.email}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={addKnownMemberMutation.isPending}
                      onClick={() => addKnownMemberMutation.mutate(contact.id)}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {isAdmin && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Link2 className="h-4 w-4 text-primary" />
                  Invite people
                </CardTitle>
                <CardDescription>
                  Generate a single-use invite link (valid for 7 days). Optionally lock it to one email address.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    createInviteMutation.mutate(inviteEmail);
                  }}
                  className="flex flex-col sm:flex-row gap-2"
                >
                  <div className="flex-1">
                    <Label htmlFor="invite-email" className="sr-only">
                      Restrict to email (optional)
                    </Label>
                    <Input
                      id="invite-email"
                      type="email"
                      placeholder="Optional: restrict to email"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                    />
                  </div>
                  <Button type="submit" disabled={createInviteMutation.isPending}>
                    {createInviteMutation.isPending ? 'Creating...' : 'Create link'}
                  </Button>
                </form>

                {lastInviteLink && (
                  <div className="rounded-lg border bg-muted/40 p-3 space-y-2.5">
                    <p className="text-xs font-medium">Share this link (shown once):</p>
                    <code className="block break-all rounded bg-card border px-2.5 py-1.5 text-xs">
                      {lastInviteLink}
                    </code>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          await navigator.clipboard.writeText(lastInviteLink);
                          toast.success('Copied invite link!');
                        }}
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Copy link
                      </Button>
                      <Button size="sm" variant="outline" asChild>
                        <a
                          href={`https://wa.me/?text=${encodeURIComponent(
                            `Join my expense group "${group.name}" on split-karo: ${lastInviteLink}`,
                          )}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                          WhatsApp
                        </a>
                      </Button>
                    </div>
                  </div>
                )}

                {(invitesQuery.data ?? []).length > 0 && (
                  <div className="space-y-2 pt-2">
                    <p className="text-xs font-medium text-muted-foreground">Pending invites</p>
                    <div className="divide-y rounded-lg border">
                      {(invitesQuery.data ?? []).map((inv) => (
                        <div
                          key={inv.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-medium truncate">
                              {inv.email ?? 'Open link (single-use)'}
                            </p>
                            <p className="text-muted-foreground">
                              Expires {new Date(inv.expires_at).toLocaleDateString()}
                            </p>
                          </div>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-destructive hover:text-destructive"
                            onClick={() => revokeInviteMutation.mutate(inv.id)}
                          >
                            Revoke
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              variant="outline"
              disabled={cloneGroupMutation.isPending}
              onClick={() => {
                const suggested = `${group.name} (Copy)`;
                const name = window.prompt('Name for the cloned group:', suggested);
                if (name !== null && name.trim()) {
                  cloneGroupMutation.mutate(name.trim());
                }
              }}
            >
              <Copy className="h-4 w-4" />
              {cloneGroupMutation.isPending ? 'Cloning...' : 'Clone group'}
            </Button>
            <Button
              variant="outline"
              className="text-destructive border-destructive/30 hover:bg-destructive/10"
              onClick={() => {
                if (window.confirm(`Leave "${group.name}"?`)) {
                  leaveGroupMutation.mutate();
                }
              }}
            >
              <LogOut className="h-4 w-4" />
              Leave group
            </Button>
          </div>
        </TabsContent>

        {/* ACTIVITY TAB */}
        <TabsContent value="activity">
          {(activityQuery.data ?? []).length === 0 ? (
            <Card>
              <CardContent className="p-6 text-center text-sm text-muted-foreground">
                No activity recorded yet.
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="divide-y p-0">
                {(activityQuery.data ?? []).map((entry) => (
                  <div key={entry.id} className="px-4 py-3 flex items-start justify-between gap-3">
                    <p className="text-sm">{formatActivityText(entry)}</p>
                    <span className="text-[11px] text-muted-foreground shrink-0">
                      {new Date(entry.created_at).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      <ExpenseDialog
        open={expenseDialogOpen}
        onOpenChange={(open) => {
          setExpenseDialogOpen(open);
          if (!open) setEditingExpense(null);
        }}
        currency={currency}
        members={members}
        currentUserId={user?.id ?? ''}
        editingExpense={editingExpense}
        onSubmit={async (payload) => {
          await saveExpenseMutation.mutateAsync(payload);
        }}
      />

      <SettleUpDialog
        open={settleOpen}
        onOpenChange={setSettleOpen}
        currency={currency}
        members={members}
        initialFrom={settlePrefill.from_user}
        initialTo={settlePrefill.to_user}
        initialAmountCents={settlePrefill.amount_cents}
        onSubmit={async (payload) => {
          await settleMutation.mutateAsync(payload);
        }}
      />
    </div>
  );
}
