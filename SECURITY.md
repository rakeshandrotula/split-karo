# Security Policy

## Reporting a vulnerability
If you discover a security or privacy issue in `split-karo`, please open a private security advisory on GitHub rather than posting details publicly.

## Security architecture
- **Passwordless auth**: Email 6-digit OTP via Supabase Auth. No passwords are collected or stored.
- **Database enforcement**: Every table in Postgres has Row Level Security (RLS) enabled. Access is revoked from the `anon` role; only the public-safe `get_invite_preview` RPC is callable anonymously and returns only non-sensitive metadata (group name, currency, status, expiry).
- **Minimal browser secrets**: Only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are exposed to the frontend build. Never place a `service_role` key in the repo or client bundle.
- **Invite tokens**: Generated as 32 random bytes (base64url), single-use, expire after 7 days, and stored only as SHA-256 hashes.
- **Data minimization**: Only your email address and display name are stored in `profiles`.
- **Money safety**: All monetary values are stored as integer minor units (`bigint` paise/cents), never floating-point numbers.
