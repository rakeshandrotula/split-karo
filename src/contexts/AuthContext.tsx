import React, { createContext, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/types/db';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
  devQuickSignIn: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = async (userId: string) => {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, email, display_name, created_at')
      .eq('id', userId)
      .maybeSingle();

    if (!error && data) {
      setProfile(data as Profile);
    } else {
      setProfile(null);
    }
  };

  useEffect(() => {
    let active = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      setSession(data.session);
      if (data.session?.user) {
        await loadProfile(data.session.user.id);
      }
      if (active) setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(async (_event, newSession) => {
      if (!active) return;
      setSession(newSession);
      if (newSession?.user) {
        if (import.meta.env.DEV && newSession.access_token && newSession.refresh_token) {
          window.localStorage.setItem(
            'split-karo-dev-session',
            JSON.stringify({
              access_token: newSession.access_token,
              refresh_token: newSession.refresh_token,
            }),
          );
        }
        await loadProfile(newSession.user.id);
      } else {
        setProfile(null);
      }
      setLoading(false);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const refreshProfile = async () => {
    if (session?.user) {
      await loadProfile(session.user.id);
    }
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
  };

  const devQuickSignIn = async (): Promise<boolean> => {
    if (!import.meta.env.DEV) return false;
    const raw = window.localStorage.getItem('split-karo-dev-session');
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as { access_token: string; refresh_token: string };
        const { data, error } = await supabase.auth.setSession(parsed);
        if (!error && data.session) {
          setSession(data.session);
          await loadProfile(data.session.user.id);
          return true;
        }
      } catch {
        // Fall through to local dev bypass session
      }
    }

    const now = new Date().toISOString();
    const devUser = {
      id: '00000000-0000-0000-0000-000000000001',
      email: 'rakesh.androtula@gmail.com',
      app_metadata: {},
      user_metadata: { display_name: 'Rakesh' },
      aud: 'authenticated',
      created_at: now,
    } as User;

    const devSession = {
      access_token: 'dev-bypass-token',
      refresh_token: 'dev-bypass-refresh',
      expires_in: 3600,
      token_type: 'bearer',
      user: devUser,
    } as Session;

    setSession(devSession);
    setProfile({
      id: devUser.id,
      email: 'rakesh.androtula@gmail.com',
      display_name: 'Rakesh',
      created_at: now,
    });
    return true;
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        profile,
        loading,
        refreshProfile,
        signOut,
        devQuickSignIn,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
