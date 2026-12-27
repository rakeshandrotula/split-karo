# split-karo

A Splitwise-style expense sharing web app with passwordless 6-digit email OTP sign-in, private invite-only groups, exact integer minor-unit math (paise/cents), and PostgreSQL Row Level Security.

## Features
- **Passwordless login**: 6-digit email OTP (no passwords anywhere) with resend cooldown and attempt limit.
- **Private groups**: Invite-only via single-use, expiring links (optional email lock, WhatsApp share button, admin revoke).
- **Flexible splits**: Equal, Exact, Percentage (up to 2 decimals), and Shares — all using deterministic integer / largest-remainder math so totals match to the paisa.
- **Balances & settle up**: Per-member net balances, greedy simplified debts, and settlement recording.
- **Activity log**, **dark mode**, and **installable PWA** manifest.

## Local development

```bash
npm install
cp .env.example .env.local
# Fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.local
npm run dev
```

### Tests & build

```bash
npm test          # Vitest unit tests for split/balance/money logic
npm run build     # Type-check with tsc and build with Vite
```

## Supabase setup
1. Create a Supabase project.
2. Run the SQL migrations in order:
   - [supabase/migrations/0001_init.sql](supabase/migrations/0001_init.sql)
   - [supabase/migrations/0002_rls_and_rpc.sql](supabase/migrations/0002_rls_and_rpc.sql)
3. Configure **Authentication → Providers → Email**:
   - Enable email OTP.
   - Set OTP length to **6** and expiry to **10 minutes** (600s).
   - Update the email template so it displays `{{ .Token }}`.
   - Configure custom SMTP (e.g. Brevo or Resend free tier).
4. In **Authentication → URL Configuration**, add your GitHub Pages URL as the Site URL and redirect URL.
5. (Optional) Verify RLS isolation by running [supabase/tests/rls_test.sql](supabase/tests/rls_test.sql) in the SQL Editor.

## Deploying to GitHub Pages
1. Enable GitHub Pages with source set to **GitHub Actions**.
2. Add repository variables:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. Push to `main`. The workflow at `.github/workflows/deploy.yml` runs tests, builds `dist/`, and deploys.
