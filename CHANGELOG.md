# Changelog

## 0.2.0 — 2026-12-23 (P2: Supabase schema · RLS · credits · BYOK)

### Added
- `supabase/migrations/0001_init.sql` — profiles, subscriptions, credit_ledger, chats,
  messages, api_keys, mcp_servers, polar_events; RLS on every table with `auth.uid()`
  owner policies; `on_auth_user_created` trigger; ledger `(user_id, ref)` unique index.
- Polar webhook event handling (`src/lib/server/polar-grants.ts` + `polar-store.ts`):
  `order.paid`, `subscription.created`, `subscription.active` grant EARLY 500 /
  STARTER 1,000 / PRO 2,500 credits by `POLAR_PRODUCT_ID_*`; idempotent on
  `polar_events.event_id`; unknown products ignored; subscription state upserted.
- Credit ledger (`src/lib/server/credits.ts`): 1,000 tokens = 1 credit (minimum 1),
  `getBalance` / `addCredits` / `spendCredits`, Supabase and in-memory stores.
- BYOK AES-256-GCM (`src/lib/server/byok.ts`): `encryptApiKey`, `decryptApiKey`,
  last4 masking, 32-byte key validation, tamper detection.
- `/api/chat`: session check (401), credit gate (402), BYOK-first key resolution,
  `onEnd` credit charge + chat/message persistence.
- `src/middleware.ts`: Supabase cookie refresh and protection for `/dashboard/*` and
  `/api/chat`, pass-through when Supabase env is unset.
- `/auth/callback` error handling and `/login?next=` return path.
- Dashboard reads the real session email, credit balance, ledger and BYOK status.
- 52 new Vitest tests (64 total).

### Changed
- `/api/checkout` adds `metadata.user_id` for signed-in buyers so webhook grants can
  resolve the account.
- `@supabase/supabase-js` is now a direct dependency.

### Still stubbed / next (P3–P4)
- Migration not yet applied to a live Supabase project; webhook untested against Polar sandbox.
- `spendCredits` read-then-insert (needs Postgres RPC for concurrency); no monthly reset.
- BYOK save/rotate/delete route + dashboard form; MCP bridge; Resend email.
