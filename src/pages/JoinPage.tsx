import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import type { InvitePreview } from '@/types/db';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

export function JoinPage() {
  const { token } = useParams<{ token: string }>();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [joining, setJoining] = useState(false);

  const previewQuery = useQuery({
    queryKey: ['invite-preview', token],
    enabled: Boolean(token),
    queryFn: async (): Promise<InvitePreview | null> => {
      const { data, error } = await supabase.rpc('get_invite_preview', { p_token: token });
      if (error) throw error;
      const rows = (data ?? []) as InvitePreview[];
      return rows[0] ?? null;
    },
  });

  const handleJoin = async () => {
    if (!token) return;
    if (!user) {
      navigate(`/login?next=${encodeURIComponent(`/join/${token}`)}`);
      return;
    }

    setJoining(true);
    try {
      const { data: groupId, error } = await supabase.rpc('accept_invite', {
        p_token: token,
      });

      if (error) {
        toast.error(error.message || 'Could not join group.');
        return;
      }

      await queryClient.invalidateQueries({ queryKey: ['groups'] });
      toast.success('Joined the group!');
      navigate(`/group/${groupId}`, { replace: true });
    } finally {
      setJoining(false);
    }
  };

  if (previewQuery.isLoading || authLoading) {
    return (
      <div className="mx-auto max-w-md py-12">
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    );
  }

  const preview = previewQuery.data;

  if (!preview || previewQuery.isError) {
    return (
      <div className="mx-auto max-w-md py-12">
        <Card>
          <CardHeader className="text-center">
            <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-destructive/15 text-destructive">
              <AlertCircle className="h-5 w-5" />
            </div>
            <CardTitle>Invite not found</CardTitle>
            <CardDescription>
              This invite link is invalid or no longer available. Ask a group admin for a new link.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex justify-center">
            <Button variant="outline" asChild>
              <Link to="/">Go home</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const unavailableReason =
    preview.status === 'revoked'
      ? 'This invite link has been revoked by a group admin.'
      : preview.status === 'accepted'
        ? 'This single-use invite link has already been used.'
        : preview.is_expired
          ? 'This invite link has expired. Ask a group admin for a fresh one.'
          : null;

  return (
    <div className="mx-auto max-w-md py-12">
      <Card>
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-accent text-accent-foreground">
            {unavailableReason ? (
              <AlertCircle className="h-6 w-6 text-destructive" />
            ) : (
              <Users className="h-6 w-6" />
            )}
          </div>
          <CardTitle>{preview.group_name}</CardTitle>
          <CardDescription>
            {unavailableReason
              ? unavailableReason
              : `You've been invited to join this ${preview.currency} expense group.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!unavailableReason && preview.email_restricted && (
            <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground text-center">
              This invite is locked to a specific email address. Make sure you sign in with that email.
            </p>
          )}

          {unavailableReason ? (
            <Button variant="outline" className="w-full" asChild>
              <Link to="/">Go to your groups</Link>
            </Button>
          ) : user ? (
            <Button className="w-full" onClick={handleJoin} disabled={joining}>
              <CheckCircle2 className="h-4 w-4" />
              {joining ? 'Joining...' : `Join ${preview.group_name}`}
            </Button>
          ) : (
            <Button className="w-full" onClick={handleJoin}>
              Sign in with email OTP to join
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
