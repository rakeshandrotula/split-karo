# split-karo

A Splitwise-style expense sharing web & mobile app with **passwordless 6-digit email OTP** sign-in, private invite-only groups, exact integer minor-unit math (paise/cents), and PostgreSQL Row Level Security.

## Features
- **Passwordless authentication**: 6-digit email OTP (no passwords anywhere) with resend cooldown and attempt limit.
- **Private invite-only groups**: Single-use, expiring invite links (optional email lock, WhatsApp share, admin revoke), **quick-add past groupmates** from other groups, and **clone group** to start a new trip/cycle with the same members.
- **Flexible splits**: Equal, Exact, Percentage (up to 2 decimals), and Shares — all using deterministic integer / largest-remainder math so splits always sum to the exact total.
- **Balances & settle up**: Per-member net balances, greedy simplified debts, and settlement recording.
- **Glossy Material UI**: Material 3-inspired theme with iOS-style frosted glass surfaces, smooth animations, dark mode, and an installable PWA manifest.
- **Mobile companion (`mobile/`)**: React Native (Expo) setup reusing the core TypeScript split/balance engine and `expo-contacts` for phone address-book email lookup.

## Local development (Web)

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
2. Run the SQL migrations in `supabase/migrations/` in order (`0001_init.sql` through `0007_clone_group.sql`) in the **SQL Editor**.
3. Configure **Authentication → Sign In / Providers → Email**:
   - Enable the Email provider.
   - Set **Email OTP Length** to `6` and **Email OTP Expiration** to `600` (10 minutes).
4. Configure **Authentication → Emails**:
   - Update the **Magic Link** template to display `{{ .Token }}`.
   - Configure custom SMTP (e.g. Brevo or Resend free tier).
5. In **Authentication → URL Configuration**, add your GitHub Pages URL and `http://localhost:5173/split-karo/` as redirect URLs.
6. *(Optional)* Run [supabase/tests/rls_test.sql](supabase/tests/rls_test.sql) in the SQL Editor to verify cross-user RLS isolation.

## Deploying to GitHub Pages
1. In GitHub: **Settings → Pages → Source: GitHub Actions**.
2. In GitHub: **Settings → Secrets and variables → Actions → Variables**, add **Repository variables**:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. Push to `main`. The workflow at `.github/workflows/deploy.yml` runs tests, builds `dist/`, and deploys.
