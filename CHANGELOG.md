# Changelog

## 0.3.0 — 2026-12-23 (P3: BYOK API · MCP · atomic credits RPC · Resend · proxy)

### Added
- BYOK key API: `GET /api/keys` (provider, last4, created_at only — never plaintext
  or ciphertext), `POST /api/keys` (zod: provider `openai` | `anthropic`, apiKey →
  AES-256-GCM → upsert = save/rotate), `DELETE /api/keys?provider=`; all require a
  Supabase session and touch only the caller's rows (`src/lib/server/keys.ts`,
  `src/app/api/keys/route.ts`).
- Dashboard BYOK card (`src/components/byok-card.tsx`): save/rotate, masked `last4`,
  delete for OpenAI and Anthropic keys.
- Anthropic BYOK in `/api/chat` via `@ai-sdk/anthropic`; key priority is BYOK OpenAI →
  BYOK Anthropic → platform `OPENAI_API_KEY` (optional `provider` body field tried
  first) — `src/lib/server/chat-provider.ts`.
- MCP bridge (`src/lib/server/mcp.ts`): `GET/POST/DELETE /api/mcp` CRUD (max 5 servers),
  SSRF guard (http(s) only, no credentials, localhost/internal hostnames blocked,
  IPv4/IPv6 private/loopback/link-local/CGNAT ranges blocked, DNS resolution checked,
  redirects refused), MCP SDK Streamable HTTP + SSE client, tools/list → AI SDK tools
  (12 tools, 4 calls/request, `MCP_TIMEOUT_MS` default 3s) attached to `streamText`;
  timeouts/errors let chat continue tool-less. Dashboard MCP card
  (`src/components/mcp-card.tsx`).
- `supabase/migrations/0002_credits_rpc.sql`: `spend_credits(p_user_id, p_amount,
  p_reason, p_ref)` — plpgsql, `security definer`, pinned `search_path`,
  `service_role` only, per-user `pg_advisory_xact_lock`, balance check + insert in one
  transaction, idempotent on `(user_id, ref)`; `plan_monthly_credits` and
  `monthly_reset(p_period)` grant active subscribers their plan allowance on the 1st
  (pg_cron snippet in comments only).
- `spendCredits` in the Supabase credit store now calls the `spend_credits` RPC
  (non-atomic fallback only when the migration is missing).
- `MONTHLY_CREDIT_CAP` env (0/unset = unlimited) caps credits per UTC month; `/api/chat`
  402 responses (`insufficient_credits`, `monthly_cap_reached`) include `balance`,
  `remaining`, `monthlyCap`, `monthlySpent`, `monthlyRemaining`. Dashboard shows the
  monthly cap usage.
- Resend transactional email (`src/lib/server/email.ts`): `sendWelcomeEmailOnce` from
  `/auth/callback` on the first sign-in (stamps `profiles.welcomed_at`, migration
  `0003_email_welcome.sql`) and `sendPurchaseReceipt` after a granted Polar
  `order.paid` webhook; skips silently with an info log when `RESEND_API_KEY` is unset;
  HTML escaping, masked log addresses; `docs/email.md` setup guide.
- Tests: 117 new Vitest tests (181 total) covering keys API, chat key resolution,
  SSRF guard, MCP CRUD/tool conversion/loadMcpTools (mocked, no network), credits RPC
  + monthly cap + SQL parser for 0002/0003, email templates/send/triggers, and the
  proxy.

### Changed
- `src/middleware.ts` → `src/proxy.ts` (Next 16 proxy convention; named `proxy`
  export) — same session refresh + guards, matcher now also covers `/api/keys` and
  `/api/mcp`; the Next 16 deprecation warning is gone.
- New dependencies: `@ai-sdk/anthropic`, `@modelcontextprotocol/sdk`.
- `.env.example`: `MONTHLY_CREDIT_CAP`, `ANTHROPIC_MODEL`, `MCP_TIMEOUT_MS`.
- README module table (Working/Stub), routes, structure, env vars and roadmap updated.

### Still stubbed / next (P4)
- Migrations 0001–0003 not yet applied to a live Supabase project; Polar sandbox webhook
  untested; real MCP server e2e untested (connector paths tested with mocks).
- Vercel deploy + live demo, docs site, Polar products / store listing, promo kit,
  streaming chat history UI.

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
