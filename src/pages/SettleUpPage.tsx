import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Camera, Paperclip, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { centsToInputString, parseMoneyToCents } from '@/lib/money';
import type { Group, GroupMember } from '@/types/db';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';

function getMemberName(member: GroupMember) {
  return member.profiles?.display_name?.trim() || member.profiles?.email?.split('@')[0] || 'Member';
}

export function SettleUpPage() {
  const { id: groupId } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const initialFrom = searchParams.get('from') ?? undefined;
  const initialTo = searchParams.get('to') ?? undefined;
  const amountParam = searchParams.get('amount');
  const initialAmountCents = amountParam ? Number(amountParam) : undefined;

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

  const members = membersQuery.data ?? [];
  const currency = groupQuery.data?.currency ?? 'INR';

  const [fromUser, setFromUser] = useState(initialFrom ?? '');
  const [toUser, setToUser] = useState(initialTo ?? '');
  const [amountStr, setAmountStr] = useState(
    initialAmountCents ? centsToInputString(initialAmountCents) : '',
  );
  const [settledOn, setSettledOn] = useState(today);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (members.length === 0) return;
    setFromUser((prev) => prev || initialFrom || members[0]?.user_id || '');
    setToUser((prev) => prev || initialTo || members[1]?.user_id || members[0]?.user_id || '');
  }, [members, initialFrom, initialTo]);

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
      queryClient.invalidateQueries({ queryKey: ['group-settlements', groupId] });
      queryClient.invalidateQueries({ queryKey: ['group-balances', groupId] });
      queryClient.invalidateQueries({ queryKey: ['group-activity', groupId] });
      queryClient.invalidateQueries({ queryKey: ['groups'] });
      toast.success('Settlement recorded!');
      navigate(`/group/${groupId}`, { replace: true });
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Could not record settlement.');
    },
  });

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
    await settleMutation.mutateAsync({
      from_user: fromUser,
      to_user: toUser,
      amount_cents: cents,
      settled_on: settledOn,
      proofFile,
    });
  };

  if (groupQuery.isLoading || membersQuery.isLoading) {
    return (
      <div className="space-y-4 py-4">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-64 w-full" />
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
          <h1 className="text-xl font-bold tracking-tight">Settle up</h1>
          <p className="text-xs text-muted-foreground">
            Record a payment between two group members to update balances.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Payment details</CardTitle>
          <CardDescription>{groupQuery.data?.name}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="settle-from">Who paid?</Label>
              <select
                id="settle-from"
                className="flex h-10 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                className="flex h-10 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                  inputMode="decimal"
                  placeholder="0.00"
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="settle-date">Date</Label>
                <Input
                  id="settle-date"
                  type="date"
                  value={settledOn}
                  onChange={(e) => setSettledOn(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Payment proof (optional)</Label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,application/pdf"
                className="hidden"
                onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
              />
              {proofFile ? (
                <div className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs">
                  <span className="truncate">{proofFile.name}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6"
                    onClick={() => {
                      setProofFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                      if (cameraInputRef.current) cameraInputRef.current.value = '';
                    }}
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Paperclip className="h-3.5 w-3.5" />
                    Attach screenshot / image
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    onClick={() => cameraInputRef.current?.click()}
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Take photo
                  </Button>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button type="button" variant="outline" asChild>
                <Link to={`/group/${groupId}`}>Cancel</Link>
              </Button>
              <Button type="submit" disabled={settleMutation.isPending}>
                {settleMutation.isPending ? 'Recording...' : 'Record settlement'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
