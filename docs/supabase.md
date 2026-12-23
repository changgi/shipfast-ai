# Supabase — database, auth and row-level security

Supabase supplies three things in ShipFast AI: Postgres (with row-level security), Auth
(Google OAuth and email magic links), and the session that `/dashboard`, `/api/chat`,
`/api/keys` and `/api/mcp` require.

> **Status:** the SQL in `supabase/migrations/` is complete and parsed by unit tests
> (`src/lib/server/schema.test.ts`, `src/lib/server/credits-rpc.test.ts`), but no live
> Supabase project has been created from this repository yet. Your project is the first
> real run — work through the checklist below in order.

## 1. Create the project and copy the keys

1. Create a project at [supabase.com](https://supabase.com).
2. Open **Project Settings → API** and copy:
   - **Project URL** → `NEXT_PUBLIC_SUPABASE_URL`
   - **anon public key** → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - **service_role secret key** → `SUPABASE_SERVICE_ROLE_KEY`

```bash
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
SUPABASE_SERVICE_ROLE_KEY=eyJ...
```

The service-role key **bypasses RLS**. It is only used on the server by
`src/lib/server/supabase-admin.ts` (Polar webhook grants, credit ledger writes, chat
persistence) and must never be exposed in a `NEXT_PUBLIC_*` variable or a client
component. When either `NEXT_PUBLIC_SUPABASE_URL` or `SUPABASE_SERVICE_ROLE_KEY` is
missing, server routes answer with a typed `503` instead of crashing.

## 2. Apply the migrations, in order

Each file is meant to be applied once, in this order.

| File | What it creates |
| --- | --- |
| [`0001_init.sql`](../supabase/migrations/0001_init.sql) | 8 tables — `profiles`, `subscriptions`, `credit_ledger`, `chats`, `messages`, `api_keys`, `mcp_servers`, `polar_events` — with RLS and policies, the `on_auth_user_created` trigger, and the ledger `(user_id, ref)` unique index |
| [`0002_credits_rpc.sql`](../supabase/migrations/0002_credits_rpc.sql) | `plan_monthly_credits(text)`, `spend_credits(p_user_id, p_amount, p_reason, p_ref)` and `monthly_reset(p_period)`; execute is revoked from `public`/`anon`/`authenticated` and granted to `service_role` only |
| [`0003_email_welcome.sql`](../supabase/migrations/0003_email_welcome.sql) | `profiles.welcomed_at timestamptz` — the once-per-account marker for the welcome email |

Two ways to run them:

- **SQL editor:** paste and run the contents of `0001`, then `0002`, then `0003`.
- **CLI:** link the project (`supabase link`) and run `supabase db push`.

(`0001_init.sql` creates its tables with `if not exists`, but the `create policy`
statements have no such guard — running the file twice fails on the first policy that
already exists. `0002` and `0003` are safe to re-run.)

The optional `pg_cron` schedule for `monthly_reset` is a comment at the bottom of
`0002_credits_rpc.sql`; see [credits.md](./credits.md#5-monthly_reset) for scheduling.

## 3. Configure Auth

**Authentication → URL Configuration**

| Setting | Local | Production |
| --- | --- | --- |
| Site URL | `http://localhost:3000` | `https://<your-domain>` |
| Redirect URL | `http://localhost:3000/auth/callback` | `https://<your-domain>/auth/callback` |

**Authentication → Providers**

- **Email:** keep **Magic link** enabled (the default). The sign-in form calls
  `supabase.auth.signInWithOtp` with `emailRedirectTo` pointing at `/auth/callback`.
- **Google:** enable it and paste a Google OAuth client id and secret from the Google
  Cloud console. Supabase shows the authorized redirect URI to register there
  (`https://<project-ref>.supabase.co/auth/v1/callback`). The app's own `/auth/callback`
  is the redirect URL you enter in the step above.

## 4. How the auth flow works

1. `/login` renders `src/components/login-form.tsx` — **Continue with Google**
   (`signInWithOAuth({ provider: "google" })`) and a **magic link** email field
   (`signInWithOtp`). Both send the browser back to `/auth/callback?next=<path>`.
2. `src/app/auth/callback/route.ts` exchanges the credential for a cookie session:
   - `?code=...` → `exchangeCodeForSession(code)` (OAuth and PKCE magic links)
   - `?token_hash=...&type=...` → `verifyOtp({ token_hash, type })` (email templates that
     use the token-hash format)
3. On success it redirects to `next` — only when it is a local path (`/…`, not `//…`),
   otherwise `/dashboard`. On failure it redirects to `/login?error=<code>` and the form
   explains it:

   | `error` | Meaning |
   | --- | --- |
   | `supabase_not_configured` | Auth env vars are missing |
   | `exchange_failed` | The OAuth / PKCE code could not be exchanged |
   | `otp_failed` | The magic link is invalid or expired |
   | `missing_code` | The callback arrived without `code` or `token_hash` |
   | `callback_failed` | Unexpected error during the exchange |

4. The first successful sign-in sends the welcome email once (see [email.md](./email.md)):
   `sendWelcomeEmailOnce` checks `profiles.welcomed_at`, sends, and stamps the column.

When a new user is inserted into `auth.users`, the `on_auth_user_created` trigger calls
`public.handle_new_user()`, which inserts the matching row into `public.profiles`
(`id`, `email`, `full_name` from `raw_user_meta_data.full_name` or `.name`).

## 5. Route protection — `src/proxy.ts`

Next.js 16 replaced `middleware.ts` with the **proxy** convention; ShipFast AI uses
`src/proxy.ts` (`export async function proxy`). On every matched request it:

1. Refreshes the Supabase cookie with `@supabase/ssr` (`createServerClient` + `getUser()`).
2. Redirects anonymous page requests to `/login?next=<pathname>`.
3. Answers anonymous `/api/*` requests with `401 { error: { code: "unauthenticated" } }`.

The matcher covers `/dashboard/:path*`, `/api/chat`, `/api/keys` and `/api/mcp`.
When `NEXT_PUBLIC_SUPABASE_URL` or `NEXT_PUBLIC_SUPABASE_ANON_KEY` is unset the proxy is a
pass-through, which is what keeps the `/dashboard` preview working in a fresh clone.

Calls to `POST /api/checkout` and `POST /api/webhook/polar` are intentionally outside the
matcher: checkout works for signed-out buyers too (it only adds `metadata.user_id` when a
session exists) and the webhook authenticates with its own HMAC signature.

## 6. Tables and RLS

Every table has Row Level Security enabled. The rule of thumb: **users can read their own
billing history but never write it**; the service role (webhook, credit ledger, chat
persistence) does the writing.

| Table | Written by | RLS policies |
| --- | --- | --- |
| `profiles` | trigger on sign-up; owner update (`welcomed_at`) | select / insert / update own (`auth.uid() = id`) |
| `subscriptions` | service role only (Polar webhook) | select own |
| `credit_ledger` | service role only (grants from the webhook, debits from `/api/chat`) | select own |
| `chats` | owner (via the service role in `/api/chat` and owner policies) | select / insert / update / delete own |
| `messages` | owner | select / insert / update / delete when the parent chat belongs to `auth.uid()` |
| `api_keys` | owner | select / insert / update / delete own; primary key `(user_id, provider)` |
| `mcp_servers` | owner | select / insert / update / delete own |
| `polar_events` | service role only | RLS enabled, **no policies** — anon/authenticated are denied |

A few design details worth knowing:

- **The balance is never a column.** Balance is always
  `select coalesce(sum(amount), 0) from credit_ledger where user_id = …`. The ledger is
  append-only: positive rows are grants, negative rows are charges.
- **A user cannot mint credits.** `credit_ledger` and `subscriptions` only have a
  `select` policy for the owner, and `spend_credits` / `monthly_reset` revoke execute from
  `public`, `anon` and `authenticated` (granted to `service_role` only).
- **Idempotency is enforced by the database.** `credit_ledger_user_ref_uidx` is a unique
  index on `(user_id, ref) where ref is not null`, so a replayed grant or charge with the
  same `ref` is a no-op. `polar_events.event_id` (the `webhook-id` header) is the primary
  key for the same reason.
- **Plan values are constrained.** `subscriptions.plan` accepts only `early`, `starter`,
  `pro`; `credit_ledger.amount` must be non-zero; `api_keys.provider` and the message
  `role` have check constraints.

## 7. Verify it works

```sql
-- after applying 0001–0003
select table_name from information_schema.tables where table_schema = 'public';
-- → profiles, subscriptions, credit_ledger, chats, messages, api_keys, mcp_servers, polar_events

select proname from pg_proc
 where pronamespace = 'public'::regnamespace
   and proname in ('spend_credits', 'monthly_reset', 'plan_monthly_credits');
```

Then, in the app:

1. Sign in through `/login` → a row appears in `auth.users` and `public.profiles`.
2. Open `/dashboard` signed out in a private window → redirect to `/login?next=%2Fdashboard`.
3. Signed in, the dashboard shows your email and 0 credits.
4. After a signed webhook (see [polar.md](./polar.md)), `credit_ledger` has a positive row
   and `polar_events` has the event id.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| `/login?error=missing_code` | The redirect URL in Supabase Auth does not include `/auth/callback` for your origin |
| Google sign-in returns to the Google error page | The Google OAuth client's authorized redirect URI is not the Supabase callback URL |
| `/dashboard` keeps showing the preview | `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` are missing, or the dev server was not restarted after editing `.env.local` |
| `503 credits_not_configured` from `/api/chat` | `SUPABASE_SERVICE_ROLE_KEY` is missing |
| `spend_credits rpc failed` or a `[credits] … using non-atomic fallback` warning | `0002_credits_rpc.sql` has not been applied — run it |
| `new row violates row-level security policy` in logs | A route used the anon client where the service role is required (ledger writes, webhook grants) |

## See also

- [credits.md](./credits.md) — `spend_credits`, `monthly_reset`, `MONTHLY_CREDIT_CAP`
- [polar.md](./polar.md) — what writes to `subscriptions` and `credit_ledger`
- [byok.md](./byok.md) — the `api_keys` table
- [mcp.md](./mcp.md) — the `mcp_servers` table
- [deploy.md](./deploy.md) — production redirect URLs
