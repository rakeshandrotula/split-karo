import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, ArrowLeft, Check } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import {
  centsToInputString,
  formatMoneyExact,
  parseMoneyToCents,
} from '@/lib/money';
import {
  splitEqual,
  splitExact,
  splitPercent,
  splitShares,
  type SplitAllocation,
  type SplitType,
} from '@/lib/splits';
import type { Expense, Group, GroupMember } from '@/types/db';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';

const SPLIT_TYPES: Array<{ value: SplitType; label: string }> = [
  { value: 'equal', label: 'Equal' },
  { value: 'exact', label: 'Exact' },
  { value: 'percent', label: '%' },
  { value: 'shares', label: 'Shares' },
];

function getMemberName(member: GroupMember) {
  return member.profiles?.display_name?.trim() || member.profiles?.email?.split('@')[0] || 'Member';
}

export function ExpensePage() {
  const { id: groupId, expenseId } = useParams<{ id: string; expenseId?: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const currentUserId = user?.id ?? '';

  const today = new Date().toISOString().slice(0, 10);

  const groupQuery = useQuery({
    queryKey: ['group', groupId],
    enabled: Boolean(groupId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('groups')
        .select('*')
        .eq('id', groupId!)
        .single();
      if (error) throw error;
      return data as Group;
    },
  });

  const membersQuery = useQuery({
    queryKey: ['group-members', groupId],
    enabled: Boolean(groupId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('group_members')
        .select('group_id, user_id, role, joined_at, profiles(id, email, display_name, avatar_url)')
        .eq('group_id', groupId!)
        .order('joined_at', { ascending: true });
      if (error) throw error;
      return (data ?? []) as unknown as GroupMember[];
    },
  });

  const expenseQuery = useQuery({
    queryKey: ['expense', expenseId],
    enabled: Boolean(expenseId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('expenses')
        .select('*, expense_splits(expense_id, user_id, owed_cents)')
        .eq('id', expenseId!)
        .single();
      if (error) throw error;
      return data as unknown as Expense;
    },
  });

  const members = membersQuery.data ?? [];
  const currency = groupQuery.data?.currency ?? 'INR';
  const editingExpense = expenseId ? expenseQuery.data : undefined;

  const [description, setDescription] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [paidBy, setPaidBy] = useState(currentUserId);
  const [expenseDate, setExpenseDate] = useState(today);
  const [splitType, setSplitType] = useState<SplitType>('equal');
  const [notes, setNotes] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    if (initialized || members.length === 0) return;
    if (expenseId && !editingExpense) return;

    if (editingExpense) {
      setDescription(editingExpense.description);
      setAmountStr(centsToInputString(editingExpense.amount_cents));
      setPaidBy(editingExpense.paid_by);
      setExpenseDate(editingExpense.expense_date);
      setSplitType(editingExpense.split_type);
      setNotes(editingExpense.notes ?? '');

      const existingSplits = editingExpense.expense_splits ?? [];
      const ids =
        existingSplits.length > 0
          ? existingSplits.map((s) => s.user_id)
          : members.map((m) => m.user_id);
      setSelectedIds(ids);

      const vals: Record<string, string> = {};
      if (editingExpense.split_type === 'exact') {
        for (const s of existingSplits) {
          vals[s.user_id] = centsToInputString(s.owed_cents);
        }
      } else if (editingExpense.split_type === 'percent' && editingExpense.amount_cents > 0) {
        for (const s of existingSplits) {
          vals[s.user_id] = ((s.owed_cents / editingExpense.amount_cents) * 100).toFixed(2);
        }
      } else {
        for (const m of members) {
          vals[m.user_id] = '1';
        }
      }
      setCustomValues(vals);
      setInitialized(true);
    } else {
      setPaidBy(currentUserId || members[0]?.user_id || '');
      setSelectedIds(members.map((m) => m.user_id));
      const defaults: Record<string, string> = {};
      for (const m of members) {
        defaults[m.user_id] = '';
      }
      setCustomValues(defaults);
      setInitialized(true);
    }
  }, [initialized, members, expenseId, editingExpense, currentUserId]);

  const amountCents = useMemo(() => parseMoneyToCents(amountStr), [amountStr]);

  const toggleParticipant = (userId: string) => {
    setSelectedIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId],
    );
  };

  const preview = useMemo((): { splits: SplitAllocation[] | null; error: string | null } => {
    if (amountCents === null || amountCents <= 0) {
      return { splits: null, error: 'Enter a valid amount greater than 0.' };
    }
    if (selectedIds.length === 0) {
      return { splits: null, error: 'Select at least one participant.' };
    }

    try {
      if (splitType === 'equal') {
        return { splits: splitEqual(amountCents, selectedIds), error: null };
      }

      if (splitType === 'exact') {
        const items = selectedIds.map((uid) => {
          const parsed = parseMoneyToCents(customValues[uid] ?? '');
          if (parsed === null) throw new Error('Enter valid amounts for each participant.');
          return { user_id: uid, owed_cents: parsed };
        });
        return { splits: splitExact(amountCents, items), error: null };
      }

      if (splitType === 'percent') {
        const items = selectedIds.map((uid) => {
          const val = Number((customValues[uid] ?? '').trim());
          if (!Number.isFinite(val) || val < 0) {
            throw new Error('Enter valid percentages for each participant.');
          }
          return { user_id: uid, percent: val };
        });
        return { splits: splitPercent(amountCents, items), error: null };
      }

      const items = selectedIds.map((uid) => {
        const raw = (customValues[uid] ?? '1').trim();
        const val = Number(raw);
        if (!Number.isInteger(val) || val <= 0) {
          throw new Error('Shares must be positive whole numbers.');
        }
        return { user_id: uid, shares: val };
      });
      return { splits: splitShares(amountCents, items), error: null };
    } catch (e) {
      return { splits: null, error: e instanceof Error ? e.message : 'Invalid split values.' };
    }
  }, [amountCents, selectedIds, splitType, customValues]);

  const splitMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of preview.splits ?? []) {
      map.set(s.user_id, s.owed_cents);
    }
    return map;
  }, [preview.splits]);

  const handleSplitTypeChange = (next: SplitType) => {
    setSplitType(next);
    if (next === 'shares') {
      setCustomValues((prev) => {
        const updated = { ...prev };
        for (const id of selectedIds) {
          if (!updated[id] || Number(updated[id]) <= 0 || !Number.isInteger(Number(updated[id]))) {
            updated[id] = '1';
          }
        }
        return updated;
      });
    } else if (next === 'percent' && selectedIds.length > 0) {
      const equalPct = Math.floor(10000 / selectedIds.length) / 100;
      const updated: Record<string, string> = {};
      selectedIds.forEach((id, idx) => {
        if (idx === selectedIds.length - 1) {
          const rest = Math.round((100 - equalPct * (selectedIds.length - 1)) * 100) / 100;
          updated[id] = rest.toFixed(2);
        } else {
          updated[id] = equalPct.toFixed(2);
        }
      });
      setCustomValues(updated);
    }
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
      queryClient.invalidateQueries({ queryKey: ['group-expenses', groupId] });
      queryClient.invalidateQueries({ queryKey: ['group-balances', groupId] });
      queryClient.invalidateQueries({ queryKey: ['group-activity', groupId] });
      queryClient.invalidateQueries({ queryKey: ['groups'] });
      if (expenseId) {
        queryClient.invalidateQueries({ queryKey: ['expense', expenseId] });
      }
      toast.success(vars.id ? 'Expense updated.' : 'Expense added.');
      navigate(`/group/${groupId}`, { replace: true });
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Could not save expense.');
    },
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const desc = description.trim();
    if (!desc) {
      toast.error('Please enter a description.');
      return;
    }
    if (amountCents === null || amountCents <= 0) {
      toast.error('Please enter a valid amount.');
      return;
    }
    if (!preview.splits) {
      toast.error(preview.error || 'Please fix the split values.');
      return;
    }

    await saveExpenseMutation.mutateAsync({
      id: editingExpense?.id,
      description: desc,
      amount_cents: amountCents,
      paid_by: paidBy,
      split_type: splitType,
      expense_date: expenseDate,
      notes: notes.trim(),
      splits: preview.splits,
    });
  };

  if (groupQuery.isLoading || membersQuery.isLoading || (expenseId && expenseQuery.isLoading)) {
    return (
      <div className="space-y-4 py-4">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" asChild aria-label="Back to group">
          <Link to={`/group/${groupId}`}>
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div>
          <h1 className="text-xl font-bold tracking-tight">
            {editingExpense ? 'Edit expense' : 'Add expense'}
          </h1>
          <p className="text-xs text-muted-foreground">
            Splits are stored in exact minor units so they always add up to the total.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{groupQuery.data?.name}</CardTitle>
          <CardDescription>
            {editingExpense ? 'Update expense details and splits.' : 'Record a new shared expense.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="exp-desc">Description</Label>
              <Input
                id="exp-desc"
                placeholder="e.g. Dinner, Cab, Groceries"
                maxLength={140}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2 min-w-0">
                <Label htmlFor="exp-amount">Amount ({currency})</Label>
                <Input
                  id="exp-amount"
                  type="text"
                  inputMode="decimal"
                  placeholder="0.00"
                  className="tabular-nums font-medium"
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value)}
                />
              </div>

              <div className="space-y-2 min-w-0">
                <Label htmlFor="exp-date">Date</Label>
                <Input
                  id="exp-date"
                  type="date"
                  value={expenseDate}
                  onChange={(e) => setExpenseDate(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="exp-paid-by">Paid by</Label>
              <select
                id="exp-paid-by"
                className="flex h-10 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                value={paidBy}
                onChange={(e) => setPaidBy(e.target.value)}
              >
                {members.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {getMemberName(m)}
                    {m.user_id === currentUserId ? ' (you)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <Label>Split method</Label>
              <div className="grid grid-cols-4 gap-1 rounded-lg bg-muted p-1">
                {SPLIT_TYPES.map((st) => (
                  <button
                    key={st.value}
                    type="button"
                    onClick={() => handleSplitTypeChange(st.value)}
                    className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                      splitType === st.value
                        ? 'bg-card text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Participants &amp; preview</Label>
              <div className="divide-y rounded-lg border bg-card">
                {members.map((m) => {
                  const checked = selectedIds.includes(m.user_id);
                  const share = splitMap.get(m.user_id);
                  return (
                    <div
                      key={m.user_id}
                      className="flex items-center justify-between gap-3 px-3 py-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => toggleParticipant(m.user_id)}
                        className="flex items-center gap-2.5 min-w-0 text-left"
                      >
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                            checked
                              ? 'bg-primary border-primary text-primary-foreground'
                              : 'border-input bg-card'
                          }`}
                        >
                          {checked && <Check className="h-3.5 w-3.5" />}
                        </span>
                        <span className="text-sm font-medium truncate">
                          {getMemberName(m)}
                          {m.user_id === currentUserId ? ' (you)' : ''}
                        </span>
                      </button>

                      <div className="flex items-center gap-2 shrink-0">
                        {checked && splitType !== 'equal' && (
                          <Input
                            type="text"
                            inputMode="decimal"
                            className="h-8 w-20 text-right text-xs tabular-nums"
                            placeholder={
                              splitType === 'exact' ? '0.00' : splitType === 'percent' ? '%' : '1'
                            }
                            value={customValues[m.user_id] ?? ''}
                            onChange={(e) =>
                              setCustomValues((prev) => ({
                                ...prev,
                                [m.user_id]: e.target.value,
                              }))
                            }
                          />
                        )}

                        <span className="w-20 text-right text-xs tabular-nums text-muted-foreground">
                          {checked && share !== undefined
                            ? formatMoneyExact(share, currency)
                            : '—'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {preview.error && (
                <p className="flex items-center gap-1.5 text-xs text-destructive">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  {preview.error}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="exp-notes">Notes (optional)</Label>
              <Input
                id="exp-notes"
                placeholder="Add a short note..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button type="button" variant="outline" asChild>
                <Link to={`/group/${groupId}`}>Cancel</Link>
              </Button>
              <Button type="submit" disabled={saveExpenseMutation.isPending || !preview.splits}>
                {saveExpenseMutation.isPending
                  ? 'Saving...'
                  : editingExpense
                    ? 'Save changes'
                    : 'Add expense'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
