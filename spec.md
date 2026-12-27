# split-karo — Product & Technical Spec

> A Splitwise-style expense sharing web app. Passwordless (email OTP) login, private invite-only groups, free-tier hosting.

## 0. Instructions for the coding agent (Antigravity)

- Build in the phases listed in section 13. Finish and verify one phase before starting the next.
- Use exactly the stack in section 2. Do not substitute libraries without asking.
- Never store passwords, never add password fields or "forgot password" flows.
- All money is stored as **integers in minor units** (paise for INR). Never use floats for money.
- Security is enforced in the database with Row Level Security (RLS), not only in the UI. Every table must have RLS enabled.
- Put all secrets in environment variables. Only the Supabase URL and anon key may be exposed to the browser.
- Write migrations as numbered SQL files in `supabase/migrations/`.
- Add unit tests for the split and balance logic (section 8) before building the UI around it.

## 1. Goals and non-goals

**Goals (MVP)**
1. Sign in with a 6-digit email OTP. No passwords.
2. Create groups; invite people by link or email; only members can see a group.
3. Add, edit, delete expenses with equal / exact / percentage / shares splits.
4. See who owes whom, with simplified debts, and record settlements.
5. Mobile-first responsive UI, deployable on free tiers.

**Non-goals (v1)**: bank/UPI payment integration, receipt OCR, multi-currency conversion, recurring expenses, native apps, SMS OTP.

## 2. Tech stack

| Layer | Choice |
|---|---|
| Frontend | React 18 + TypeScript + Vite |
| UI | Tailwind CSS + shadcn/ui, lucide-react icons |
| Routing | React Router with `HashRouter` (GitHub Pages friendly) |
| Data fetching | TanStack Query + `@supabase/supabase-js` |
| Forms / validation | react-hook-form + Zod |
| Backend / DB / Auth | Supabase (Postgres, Auth with email OTP, RLS, RPC functions, optional Edge Functions) |
| Email delivery | Custom SMTP on a free tier (Brevo or Resend) configured in Supabase Auth |
| Hosting (frontend) | GitHub Pages, deployed by GitHub Actions |
| Tests | Vitest (logic), Playwright (optional e2e) |

There is no custom server in the MVP. Business logic that must be atomic or trusted lives in Postgres functions (RPC). If a custom backend is needed later, add a FastAPI service and keep Postgres as the source of truth.

## 3. Architecture

```
Browser (React SPA on GitHub Pages)
   │  supabase-js (anon key, user JWT)
   ▼
Supabase
 ├─ Auth: email OTP → JWT
 ├─ Postgres: tables + RLS + RPC functions
 └─ (optional) Edge Function: send invite emails
```

## 4. Authentication (OTP only)

- Flow: user enters email → `supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } })` → user enters 6-digit code → `supabase.auth.verifyOtp({ email, token, type: 'email' })`.
- Supabase Auth config: email provider on, **passwords disabled for the UI**, OTP length 6, OTP expiry 10 minutes, email template must show `{{ .Token }}` (the code), not only a magic link.
- Configure custom SMTP, because the default Supabase mailer has very low send limits.
- UI: resend button with 30s cooldown, clear error messages, max 5 verify attempts per code before asking for a new one (rely on Supabase rate limits plus a client-side lock).
- First login: after verify, if `profiles.display_name` is empty, show a one-screen "What should we call you?" step.
- Session: handled by supabase-js; add a sign-out button.
- A trigger creates a `profiles` row on `auth.users` insert.

## 5. Data model (PostgreSQL)

Create as migration `0001_init.sql`.

```sql
create extension if not exists pgcrypto;

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text not null default '',
  created_at timestamptz not null default now()
);

create table groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  currency char(3) not null default 'INR',
  created_by uuid not null references profiles(id),
  created_at timestamptz not null default now()
);

create table group_members (
  group_id uuid not null references groups(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('admin','member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create table group_invites (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  email text,                                  -- optional: restrict invite to this email
  token_hash text not null unique,             -- sha256 of the raw token; raw token is never stored
  invited_by uuid not null references profiles(id),
  status text not null default 'pending' check (status in ('pending','accepted','revoked')),
  expires_at timestamptz not null default now() + interval '7 days',
  created_at timestamptz not null default now()
);

create table expenses (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  description text not null check (char_length(description) between 1 and 140),
  amount_cents bigint not null check (amount_cents > 0),
  paid_by uuid not null references profiles(id),
  split_type text not null check (split_type in ('equal','exact','percent','shares')),
  expense_date date not null default current_date,
  notes text,
  created_by uuid not null references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table expense_splits (
  expense_id uuid not null references expenses(id) on delete cascade,
  user_id uuid not null references profiles(id),
  owed_cents bigint not null check (owed_cents >= 0),
  primary key (expense_id, user_id)
);

create table settlements (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  from_user uuid not null references profiles(id),
  to_user uuid not null references profiles(id),
  amount_cents bigint not null check (amount_cents > 0),
  settled_on date not null default current_date,
  created_by uuid not null references profiles(id),
  created_at timestamptz not null default now(),
  check (from_user <> to_user)
);

create table activity_log (
  id bigint generated always as identity primary key,
  group_id uuid not null references groups(id) on delete cascade,
  actor uuid not null references profiles(id),
  action text not null,        -- 'expense_added','expense_edited','expense_deleted','member_joined','settled', ...
  payload jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create index on group_members (user_id);
create index on expenses (group_id, expense_date desc) where deleted_at is null;
create index on settlements (group_id);
```

### Triggers
- `on auth.users insert` → insert into `profiles` (id, email).
- `on groups insert` → insert creator into `group_members` as `admin` (security definer).
- `on expenses update` → set `updated_at`.

## 6. Row Level Security (privacy requirement)

Core rule: **a user can only see or change data for groups they are a member of.**

```sql
create or replace function is_group_member(gid uuid)
returns boolean language sql security definer stable
set search_path = public as $$
  select exists (select 1 from group_members where group_id = gid and user_id = auth.uid());
$$;

create or replace function is_group_admin(gid uuid)
returns boolean language sql security definer stable
set search_path = public as $$
  select exists (select 1 from group_members where group_id = gid and user_id = auth.uid() and role = 'admin');
$$;
```

Enable RLS on every table and add policies:

| Table | select | insert | update | delete |
|---|---|---|---|---|
| profiles | self, or shares a group with the user | via trigger only | self only | none |
| groups | `is_group_member(id)` | `created_by = auth.uid()` | admin | admin |
| group_members | `is_group_member(group_id)` | none (via RPC `accept_invite` / trigger) | admin (role change) | self (leave) or admin |
| group_invites | admin | none (via RPC `create_invite`) | none (via RPC) | none |
| expenses | member | member, and `created_by = auth.uid()`, and `paid_by` is a member | member | member (soft delete via `deleted_at`) |
| expense_splits | member of the expense's group | via RPC only | via RPC only | via RPC only |
| settlements | member | member, both users members | none | creator or admin |
| activity_log | member | via RPC/trigger | none | none |

Acceptance test: a second test user who is not in group G must get **zero rows** and **permission errors** for every table when querying G's data. Write this as an automated SQL or Playwright test.

## 7. RPC functions (Postgres, `security definer` where noted)

- `create_invite(p_group_id uuid, p_email text default null) returns text` — admin only. Generates a random token (32 bytes, base64url), stores `sha256(token)` as `token_hash`, returns the **raw token once**. The client builds the link `https://<user>.github.io/split-karo/#/join/<token>`.
- `accept_invite(p_token text) returns uuid` — must be called by a signed-in user. Hashes the token, checks status = pending and not expired; if `email` is set, it must equal the caller's email. Inserts into `group_members`, marks invite accepted (single-use), writes activity. Returns `group_id`.
- `revoke_invite(p_invite_id uuid)` — admin only.
- `add_expense(p_group_id, p_description, p_amount_cents, p_paid_by, p_split_type, p_date, p_notes, p_splits jsonb)` — validates all split users are members, computes/validates splits (section 8), inserts expense and splits atomically. Rejects if split total ≠ amount.
- `update_expense(...)` — same validation, replaces splits atomically.
- `delete_expense(p_expense_id)` — soft delete.
- `record_settlement(p_group_id, p_from, p_to, p_amount_cents, p_date)`.
- `group_balances(gid uuid)` — returns `(user_id, net_cents)`:

```sql
-- net = paid - owed + settlements_sent - settlements_received
-- positive net = group owes this user; negative = this user owes the group
```

## 8. Split and balance logic

Implement as pure TypeScript functions in `src/lib/splits.ts` with unit tests, and mirror the same rules in `add_expense`.

- **equal**: `base = floor(amount / n)`, `remainder = amount - base*n`; give 1 extra paisa to the first `remainder` participants in a deterministic order (sorted by user id).
- **exact**: provided amounts must sum to the total.
- **percent**: percentages sum to 100 (allow up to 2 decimals); convert using largest-remainder method so the sum equals the total exactly.
- **shares**: weights (positive integers); allocate proportionally with largest-remainder.
- **Simplify debts**: take non-zero nets, split into creditors and debtors, repeatedly match the largest debtor with the largest creditor (greedy). Output a list of `(from, to, amount)` payments.
- Test cases must include: ₹100 split 3 ways (34/33/33), ₹0.01 edge cases, one participant, payer not in the split, and a settlement fully clearing a balance.

## 9. Features and screens

1. **Login** (`/login`): email input → OTP input → optional name step.
2. **Groups list** (`/`): groups the user belongs to, with the user's net balance per group; "New group" button; empty state.
3. **Create group**: name, currency (default INR).
4. **Group page** (`/group/:id`): tabs — Expenses, Balances, Members, Activity.
   - Expenses: list grouped by date, search, "Add expense" button.
   - Add/Edit expense: description, amount, paid by, date, split type, participant picker, live preview of each person's share, notes.
   - Balances: per-member net, "Simplified payments" list, "Settle up" button that pre-fills a settlement.
   - Members: member list with roles; admin can generate an invite link, copy/share it (also a WhatsApp share button via `https://wa.me/?text=`), optionally lock it to an email, see pending invites and revoke them; members can leave the group.
   - Activity: reverse-chronological log.
5. **Join page** (`/join/:token`): if signed out, ask to log in with OTP then return to this page; if signed in, show group name and a "Join group" button that calls `accept_invite`. Show friendly errors for expired, used, or revoked invites.
6. **Profile**: change display name, sign out.
7. UX details: loading skeletons, toasts, optimistic updates for expenses, dark mode, installable PWA (manifest + icons; offline support optional).

## 10. Invite email (optional, after MVP)

Supabase Edge Function `send-invite` called after `create_invite` when an email is provided, sending the join link via the same SMTP provider. The link-sharing flow must work without it.

## 11. Security and privacy checklist

- RLS enabled on all tables; no table readable by `anon`.
- The service-role key is never in the frontend, repo, or GitHub Pages build.
- Invite tokens: random, single-use, expiring, stored only as hashes.
- Invite lookup/accept does not reveal group data to non-members before acceptance, other than the group name on the join screen (served by an RPC that takes the token).
- OTP rate limiting relies on Supabase Auth limits; show generic messages that don't reveal whether an email exists.
- Validate all inputs with Zod on the client and with check constraints/RPC validation in the database.
- Add a `SECURITY.md` note and a privacy page stating that only email and display name are stored.

## 12. Deployment

**Supabase**
1. Create a project; run migrations from `supabase/migrations/`.
2. Auth → enable email OTP; set the email template to include `{{ .Token }}`; set OTP length 6 and expiry; configure custom SMTP.
3. Auth → URL configuration: add the GitHub Pages URL as Site URL and redirect URL.

**GitHub Pages**
- `vite.config.ts`: `base: '/split-karo/'`.
- Use `HashRouter` so deep links (like invite links) work without server rewrites.
- `.github/workflows/deploy.yml`: on push to `main` → `npm ci` → `npm run build` → deploy `dist/` with `actions/deploy-pages`.
- Repository secrets/variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (these are public by design; RLS is the protection).

**Environment files**: `.env.example` with the two `VITE_` variables; `.env.local` is git-ignored.

## 13. Build phases and acceptance criteria

1. **Scaffold**: Vite + React + TS + Tailwind + shadcn/ui, routing, Supabase client, CI deploy to GitHub Pages. *Done when the empty app loads at the Pages URL.*
2. **Auth**: OTP login, profile creation, sign-out. *Done when a new email can sign in end to end and no password field exists anywhere.*
3. **Groups and privacy**: schema, RLS, create/list groups, RLS tests with two users. *Done when user B cannot see user A's group by any query.*
4. **Invites**: create/accept/revoke, join page, expiry and single-use. *Done when a second user joins via link and an expired or reused link fails cleanly.*
5. **Expenses and splits**: add/edit/delete with all four split types, unit tests for rounding. *Done when splits always sum exactly to the amount.*
6. **Balances and settle up**: `group_balances`, simplified debts, settlements. *Done when balances return to zero after settling all simplified payments.*
7. **Polish**: activity log, empty/error states, dark mode, PWA, accessibility pass, README with setup steps.

## 14. Future ideas

Recurring expenses, expense categories and charts, comments on expenses, CSV export, UPI deep links for settling, multi-currency, push notifications, receipt photo upload (Supabase Storage).
