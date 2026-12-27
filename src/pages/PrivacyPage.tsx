import { Link } from 'react-router-dom';
import { ArrowLeft, Shield } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export function PrivacyPage() {
  return (
    <div className="mx-auto max-w-xl space-y-6">
      <Button variant="ghost" size="sm" asChild className="-ml-2">
        <Link to="/">
          <ArrowLeft className="h-4 w-4" />
          Back
        </Link>
      </Button>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-primary" />
            Privacy &amp; Data
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-muted-foreground leading-relaxed">
          <p>
            <strong className="text-foreground">Minimal data collection:</strong> split-karo only
            stores your <strong className="text-foreground">email address</strong> and{' '}
            <strong className="text-foreground">display name</strong> for your profile, along with
            the groups, expenses, and settlements you create or participate in.
          </p>
          <p>
            <strong className="text-foreground">No passwords:</strong> Authentication uses a
            6-digit one-time passcode sent to your email. We never ask for or store passwords.
          </p>
          <p>
            <strong className="text-foreground">Private by default:</strong> Every database table is
            protected by PostgreSQL Row Level Security (RLS). Only members of a group can view or
            modify its expenses, balances, settlements, or activity log.
          </p>
          <p>
            <strong className="text-foreground">Invite tokens:</strong> Invite links are random,
            single-use, expire after 7 days, and are stored only as SHA-256 hashes in the database.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
