import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Check, AlertCircle } from 'lucide-react';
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
import type { Expense, GroupMember } from '@/types/db';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface ExpenseDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currency: string;
  members: GroupMember[];
  currentUserId: string;
  editingExpense?: Expense | null;
  onSubmit: (payload: {
    id?: string;
    description: string;
    amount_cents: number;
    paid_by: string;
    split_type: SplitType;
    expense_date: string;
    notes: string;
    splits: SplitAllocation[];
  }) => Promise<void>;
}

const SPLIT_TYPES: Array<{ value: SplitType; label: string }> = [
  { value: 'equal', label: 'Equal' },
  { value: 'exact', label: 'Exact' },
  { value: 'percent', label: '%' },
  { value: 'shares', label: 'Shares' },
];

function getMemberName(member: GroupMember) {
  return member.profiles?.display_name?.trim() || member.profiles?.email?.split('@')[0] || 'Member';
}

export function ExpenseDialog({
  open,
  onOpenChange,
  currency,
  members,
  currentUserId,
  editingExpense,
  onSubmit,
}: ExpenseDialogProps) {
  const today = new Date().toISOString().slice(0, 10);

  const [description, setDescription] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [paidBy, setPaidBy] = useState(currentUserId);
  const [expenseDate, setExpenseDate] = useState(today);
  const [splitType, setSplitType] = useState<SplitType>('equal');
  const [notes, setNotes] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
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
    } else {
      setDescription('');
      setAmountStr('');
      setPaidBy(currentUserId);
      setExpenseDate(today);
      setSplitType('equal');
      setNotes('');
      setSelectedIds(members.map((m) => m.user_id));

      const defaults: Record<string, string> = {};
      for (const m of members) {
        defaults[m.user_id] = splitType === 'shares' ? '1' : '';
      }
      setCustomValues(defaults);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingExpense, currentUserId, members.length]);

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
      const equalPct = Math.floor((10000 / selectedIds.length)) / 100;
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

    setSubmitting(true);
    try {
      await onSubmit({
        id: editingExpense?.id,
        description: desc,
        amount_cents: amountCents,
        paid_by: paidBy,
        split_type: splitType,
        expense_date: expenseDate,
        notes: notes.trim(),
        splits: preview.splits,
      });
      onOpenChange(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-1.5rem)] max-w-lg glass-surface">
        <DialogHeader>
          <DialogTitle>{editingExpense ? 'Edit expense' : 'Add expense'}</DialogTitle>
          <DialogDescription>
            Splits are stored in exact minor units so they always add up to the total.
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-xl border border-slate-200/80 dark:border-white/20 bg-white/75 dark:bg-slate-800/60 backdrop-blur-md p-3.5 shadow-sm"
        >
          <div className="space-y-2">
            <Label htmlFor="exp-desc">Description</Label>
            <Input
              id="exp-desc"
              placeholder="e.g. Dinner, Cab, Groceries"
              maxLength={140}
              className="bg-white/90 dark:bg-slate-900/70 border-slate-300/80 dark:border-white/20"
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
                className="tabular-nums font-medium bg-white/90 dark:bg-slate-900/70 border-slate-300/80 dark:border-white/20"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
              />
            </div>

            <div className="space-y-2 min-w-0">
              <Label htmlFor="exp-date">Date</Label>
              <Input
                id="exp-date"
                type="date"
                className="bg-white/90 dark:bg-slate-900/70 border-slate-300/80 dark:border-white/20"
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="exp-paid-by">Paid by</Label>
            <select
              id="exp-paid-by"
              className="flex h-10 w-full rounded-lg border border-slate-300/80 dark:border-white/20 bg-white/90 dark:bg-slate-900/70 px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting || !preview.splits}>
              {submitting
                ? 'Saving...'
                : editingExpense
                  ? 'Save changes'
                  : 'Add expense'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
