-- 0005_fix_pgcrypto_search_path.sql
-- On Supabase, pgcrypto functions (gen_random_bytes, digest) live in the `extensions` schema.
-- Include `extensions` in search_path for invite functions.

alter function public.hash_invite_token(text) set search_path = public, extensions;
alter function public.create_invite(uuid, text) set search_path = public, extensions;
alter function public.accept_invite(text) set search_path = public, extensions;
