import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { SUPPORTED_CURRENCIES } from '@/lib/money';
import type { Group } from '@/types/db';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const createGroupSchema = z.object({
  name: z.string().trim().min(1, 'Group name is required').max(80),
  currency: z.string().length(3).default('INR'),
});

export function NewGroupPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const form = useForm<z.infer<typeof createGroupSchema>>({
    resolver: zodResolver(createGroupSchema),
    defaultValues: { name: '', currency: 'INR' },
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
      toast.success(`Created "${created.name}"`);
      navigate(`/group/${created.id}`, { replace: true });
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Could not create group.');
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" asChild aria-label="Back to groups">
          <Link to="/">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div>
          <h1 className="text-xl font-bold tracking-tight">Create a group</h1>
          <p className="text-xs text-muted-foreground">
            Start a new expense group and invite others by link.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Group details</CardTitle>
          <CardDescription>
            You&apos;ll be the admin and can add members or share an invite link.
          </CardDescription>
        </CardHeader>
        <CardContent>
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

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button type="button" variant="outline" asChild>
                <Link to="/">Cancel</Link>
              </Button>
              <Button type="submit" disabled={createGroupMutation.isPending}>
                {createGroupMutation.isPending ? 'Creating...' : 'Create group'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
