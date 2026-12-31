import React from 'react';
import { Link } from 'react-router-dom';
import { MessageSquarePlus, Moon, Sun, Wallet } from 'lucide-react';
import { getInitials } from '@/lib/pastel';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { Button } from '@/components/ui/button';
import { isSupabaseConfigured } from '@/lib/supabase';

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, profile } = useAuth();
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      {!isSupabaseConfigured && (
        <div className="bg-amber-500/15 border-b border-amber-500/30 text-amber-900 dark:text-amber-200 px-4 py-2 text-center text-xs">
          Supabase environment variables are not configured. Set{' '}
          <code className="font-mono font-semibold">VITE_SUPABASE_URL</code> and{' '}
          <code className="font-mono font-semibold">VITE_SUPABASE_ANON_KEY</code> in{' '}
          <code className="font-mono font-semibold">.env.local</code>.
        </div>
      )}

      <header className="sticky top-0 z-30 border-b glass-surface rounded-none">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4">
          <Link
            to="/"
            className="flex items-center gap-2 font-semibold tracking-tight text-foreground hover:opacity-85 transition-opacity"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
              <Wallet className="h-4 w-4" />
            </span>
            <span>split-karo</span>
          </Link>

          <div className="flex items-center gap-1.5">
            <Button variant="outline" size="sm" asChild className="gap-1.5" aria-label="Feedback">
              <Link to="/feedback">
                <MessageSquarePlus className="h-4 w-4" />
                <span className="hidden sm:inline">Feedback</span>
              </Link>
            </Button>

            <Button
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>

            {user && (
              <Button variant="ghost" size="sm" asChild className="gap-1.5" aria-label="Profile">
                <Link to="/profile">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/15 text-primary text-[11px] font-semibold">
                    {getInitials(profile?.display_name, user.email)}
                  </span>
                  <span className="hidden sm:inline max-w-[140px] truncate">
                    {profile?.display_name || user.email?.split('@')[0] || 'Profile'}
                  </span>
                </Link>
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-3xl px-4 py-6">{children}</main>

      <footer className="border-t py-4 text-center text-xs text-muted-foreground">
        <div className="mx-auto max-w-3xl px-4 flex items-center justify-center gap-4">
          <span>Passwordless &amp; private</span>
          <span>·</span>
          <Link to="/privacy" className="hover:text-foreground underline-offset-4 hover:underline">
            Privacy
          </Link>
        </div>
      </footer>
    </div>
  );
}
