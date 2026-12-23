-- 0003_email_welcome.sql — one-time welcome email marker (P3)
--
-- /auth/callback sends the Resend welcome email on the first successful
-- sign-in and stamps profiles.welcomed_at so later logins skip it.
-- Profiles already have an owner-scoped UPDATE policy (auth.uid() = id), so
-- the cookie-backed server client can set this column for the signed-in user.

alter table public.profiles
  add column if not exists welcomed_at timestamptz;
