import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft, KeyRound, Mail, ShieldCheck, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

const RESEND_COOLDOWN_SECONDS = 30;
const MAX_VERIFY_ATTEMPTS = 5;

const emailSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
});

const otpSchema = z.object({
  token: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit code from your email.'),
});

const nameSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, 'Please tell us what to call you.')
    .max(50, 'Display name must be 50 characters or fewer.'),
});

type Step = 'email' | 'otp' | 'name';

export function LoginPage() {
  const { user, profile, refreshProfile, devQuickSignIn } = useAuth();
  const hasDevSession =
    import.meta.env.DEV && Boolean(window.localStorage.getItem('split-karo-dev-session'));
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const rawNext = searchParams.get('next');
  const nextPath = rawNext && rawNext.startsWith('/') ? rawNext : '/';

  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [verifyAttempts, setVerifyAttempts] = useState(0);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [savingName, setSavingName] = useState(false);

  const emailForm = useForm<z.infer<typeof emailSchema>>({
    resolver: zodResolver(emailSchema),
    defaultValues: { email: '' },
  });

  const otpForm = useForm<z.infer<typeof otpSchema>>({
    resolver: zodResolver(otpSchema),
    defaultValues: { token: '' },
  });

  const nameForm = useForm<z.infer<typeof nameSchema>>({
    resolver: zodResolver(nameSchema),
    defaultValues: { displayName: '' },
  });

  useEffect(() => {
    if (user && profile) {
      if (profile.display_name.trim().length > 0) {
        navigate(nextPath, { replace: true });
      } else {
        setStep('name');
      }
    }
  }, [user, profile, navigate, nextPath]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const sendOtpCode = async (targetEmail: string) => {
    setSending(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: targetEmail,
        options: { shouldCreateUser: true },
      });
      if (error) {
        console.error('OTP send error:', error);
        toast.error('Could not send the sign-in code. Please wait a moment and try again.');
        return false;
      }
      setEmail(targetEmail);
      setVerifyAttempts(0);
      setCooldown(RESEND_COOLDOWN_SECONDS);
      otpForm.reset({ token: '' });
      toast.success('If this email can receive messages, a 6-digit code has been sent.');
      return true;
    } finally {
      setSending(false);
    }
  };

  const onSubmitEmail = async (values: z.infer<typeof emailSchema>) => {
    const ok = await sendOtpCode(values.email.toLowerCase());
    if (ok) setStep('otp');
  };

  const onResend = async () => {
    if (cooldown > 0 || !email) return;
    await sendOtpCode(email);
  };

  const onSubmitOtp = async (values: z.infer<typeof otpSchema>) => {
    if (verifyAttempts >= MAX_VERIFY_ATTEMPTS) {
      toast.error('Too many attempts for this code. Please request a new code.');
      return;
    }

    setVerifying(true);
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email,
        token: values.token,
        type: 'email',
      });

      if (error || !data.user) {
        const nextAttempts = verifyAttempts + 1;
        setVerifyAttempts(nextAttempts);
        if (nextAttempts >= MAX_VERIFY_ATTEMPTS) {
          toast.error('Too many failed attempts. Please request a new 6-digit code.');
        } else {
          toast.error(
            `Invalid or expired code. ${MAX_VERIFY_ATTEMPTS - nextAttempts} attempt(s) left.`,
          );
        }
        return;
      }

      const { data: prof } = await supabase
        .from('profiles')
        .select('display_name')
        .eq('id', data.user.id)
        .maybeSingle();

      await refreshProfile();

      if (!prof || !prof.display_name?.trim()) {
        setStep('name');
      } else {
        toast.success('Signed in!');
        navigate(nextPath, { replace: true });
      }
    } finally {
      setVerifying(false);
    }
  };

  const onSubmitName = async (values: z.infer<typeof nameSchema>) => {
    if (!user) return;
    setSavingName(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ display_name: values.displayName })
        .eq('id', user.id);

      if (error) {
        toast.error('Could not save your name. Please try again.');
        return;
      }

      await refreshProfile();
      toast.success(`Welcome, ${values.displayName}!`);
      navigate(nextPath, { replace: true });
    } finally {
      setSavingName(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-md flex-col justify-center py-8 sm:py-14">
      <div className="mb-6 text-center space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">Split expenses, no passwords</h1>
        <p className="text-sm text-muted-foreground">
          Private invite-only groups with simple 6-digit email sign-in.
        </p>
      </div>

      <Card>
        {step === 'email' && (
          <>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Mail className="h-5 w-5 text-primary" />
                Sign in with email
              </CardTitle>
              <CardDescription>
                We&apos;ll send you a 6-digit one-time code. No account password needed.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={emailForm.handleSubmit(onSubmitEmail)} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="login-email">Email address</Label>
                  <Input
                    id="login-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    {...emailForm.register('email')}
                  />
                  {emailForm.formState.errors.email && (
                    <p className="text-xs text-destructive">
                      {emailForm.formState.errors.email.message}
                    </p>
                  )}
                </div>
                <Button type="submit" className="w-full" disabled={sending}>
                  {sending ? 'Sending code...' : 'Send 6-digit code'}
                </Button>
                {hasDevSession && (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    onClick={async () => {
                      const ok = await devQuickSignIn();
                      if (ok) {
                        toast.success('Signed in with saved local dev session (no OTP sent).');
                        navigate(nextPath, { replace: true });
                      } else {
                        toast.error('Saved dev session expired. Sign in once with OTP.');
                      }
                    }}
                  >
                    Dev: Quick Sign-In (Skip OTP)
                  </Button>
                )}
              </form>
            </CardContent>
          </>
        )}

        {step === 'otp' && (
          <>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <KeyRound className="h-5 w-5 text-primary" />
                Enter your code
              </CardTitle>
              <CardDescription>
                We sent a 6-digit code to <span className="font-medium text-foreground">{email}</span>.
                It expires in 10 minutes.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={otpForm.handleSubmit(onSubmitOtp)} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="login-otp">6-digit code</Label>
                  <Input
                    id="login-otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    placeholder="123456"
                    className="text-center text-xl tracking-[0.4em] font-mono tabular-nums"
                    disabled={verifyAttempts >= MAX_VERIFY_ATTEMPTS}
                    {...otpForm.register('token')}
                  />
                  {otpForm.formState.errors.token && (
                    <p className="text-xs text-destructive">
                      {otpForm.formState.errors.token.message}
                    </p>
                  )}
                </div>

                <Button
                  type="submit"
                  className="w-full"
                  disabled={verifying || verifyAttempts >= MAX_VERIFY_ATTEMPTS}
                >
                  {verifying ? 'Verifying...' : 'Verify & continue'}
                </Button>
              </form>

              <div className="flex items-center justify-between text-xs pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setStep('email');
                    setVerifyAttempts(0);
                  }}
                  className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Change email
                </button>

                <button
                  type="button"
                  onClick={onResend}
                  disabled={cooldown > 0 || sending}
                  className="font-medium text-primary hover:underline disabled:text-muted-foreground disabled:no-underline"
                >
                  {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
                </button>
              </div>
            </CardContent>
          </>
        )}

        {step === 'name' && (
          <>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <UserRound className="h-5 w-5 text-primary" />
                What should we call you?
              </CardTitle>
              <CardDescription>
                This name is shown to other members in groups you join.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={nameForm.handleSubmit(onSubmitName)} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="display-name">Display name</Label>
                  <Input
                    id="display-name"
                    type="text"
                    autoComplete="name"
                    placeholder="e.g. Aarav"
                    {...nameForm.register('displayName')}
                  />
                  {nameForm.formState.errors.displayName && (
                    <p className="text-xs text-destructive">
                      {nameForm.formState.errors.displayName.message}
                    </p>
                  )}
                </div>
                <Button type="submit" className="w-full" disabled={savingName}>
                  {savingName ? 'Saving...' : 'Continue to split-karo'}
                </Button>
              </form>
            </CardContent>
          </>
        )}
      </Card>

      <div className="mt-5 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
        <ShieldCheck className="h-3.5 w-3.5 text-primary" />
        <span>Only your email and display name are stored.</span>
      </div>
    </div>
  );
}
