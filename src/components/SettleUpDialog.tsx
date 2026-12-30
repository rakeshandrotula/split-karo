import { useEffect, useRef, useState } from 'react';
import { Paperclip, X } from 'lucide-react';
import { toast } from 'sonner';
import { centsToInputString, parseMoneyToCents } from '@/lib/money';
import type { GroupMember } from '@/types/db';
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

interface SettleUpDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currency: string;
  members: GroupMember[];
  initialFrom?: string;
  initialTo?: string;
  initialAmountCents?: number;
  onSubmit: (payload: {
    from_user: string;
    to_user: string;
    amount_cents: number;
    settled_on: string;
    proofFile?: File | null;
  }) => Promise<void>;
}

function getMemberName(member: GroupMember) {
  return member.profiles?.display_name?.trim() || member.profiles?.email?.split('@')[0] || 'Member';
}

export function SettleUpDialog({
  open,
  onOpenChange,
  currency,
  members,
  initialFrom,
  initialTo,
  initialAmountCents,
  onSubmit,
}: SettleUpDialogProps) {
  const today = new Date().toISOString().slice(0, 10);

  const [fromUser, setFromUser] = useState(initialFrom ?? members[0]?.user_id ?? '');
  const [toUser, setToUser] = useState(initialTo ?? members[1]?.user_id ?? members[0]?.user_id ?? '');
  const [amountStr, setAmountStr] = useState(
    initialAmountCents ? centsToInputString(initialAmountCents) : '',
  );
  const [settledOn, setSettledOn] = useState(today);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setFromUser(initialFrom ?? members[0]?.user_id ?? '');
    setToUser(initialTo ?? members[1]?.user_id ?? members[0]?.user_id ?? '');
    setAmountStr(initialAmountCents ? centsToInputString(initialAmountCents) : '');
    setSettledOn(today);
    setProofFile(null);
  }, [open, initialFrom, initialTo, initialAmountCents, members, today]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fromUser === toUser) {
      toast.error('Please pick two different members.');
      return;
    }
    const cents = parseMoneyToCents(amountStr);
    if (cents === null || cents <= 0) {
      toast.error('Enter a valid amount greater than 0.');
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit({
        from_user: fromUser,
        to_user: toUser,
        amount_cents: cents,
        settled_on: settledOn,
        proofFile,
      });
      onOpenChange(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md glass-surface">
        <DialogHeader>
          <DialogTitle>Settle up</DialogTitle>
          <DialogDescription>
            Record a payment between two group members to update balances.
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-xl border border-slate-200/80 dark:border-white/20 bg-white/75 dark:bg-slate-800/60 backdrop-blur-md p-3.5 shadow-sm"
        >
          <div className="space-y-2">
            <Label htmlFor="settle-from">Who paid?</Label>
            <select
              id="settle-from"
              className="flex h-10 w-full rounded-lg border border-slate-300/80 dark:border-white/20 bg-white/90 dark:bg-slate-900/70 px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              value={fromUser}
              onChange={(e) => setFromUser(e.target.value)}
            >
              {members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {getMemberName(m)}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="settle-to">Paid to</Label>
            <select
              id="settle-to"
              className="flex h-10 w-full rounded-lg border border-slate-300/80 dark:border-white/20 bg-white/90 dark:bg-slate-900/70 px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              value={toUser}
              onChange={(e) => setToUser(e.target.value)}
            >
              {members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {getMemberName(m)}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="settle-amount">Amount ({currency})</Label>
              <Input
                id="settle-amount"
                type="text"
                inputMode="decimal"
                placeholder="0.00"
                className="tabular-nums font-medium bg-white/90 dark:bg-slate-900/70 border-slate-300/80 dark:border-white/20"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="settle-date">Date</Label>
              <Input
                id="settle-date"
                type="date"
                className="bg-white/90 dark:bg-slate-900/70 border-slate-300/80 dark:border-white/20"
                value={settledOn}
                onChange={(e) => setSettledOn(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="settle-proof">Payment proof (image or PDF, optional)</Label>
            <input
              ref={fileInputRef}
              id="settle-proof"
              type="file"
              accept="image/*,application/pdf"
              className="hidden"
              onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
            />
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
              >
                <Paperclip className="h-3.5 w-3.5" />
                {proofFile ? 'Change file' : 'Attach image or PDF'}
              </Button>
              {proofFile && (
                <div className="flex items-center gap-1.5 min-w-0 rounded-full border bg-muted/60 px-2.5 py-1 text-xs">
                  <span className="truncate max-w-[180px]">{proofFile.name}</span>
                  <button
                    type="button"
                    aria-label="Remove file"
                    onClick={() => {
                      setProofFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Recording...' : 'Record settlement'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
