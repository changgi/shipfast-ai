# Changelog

## 0.6.2 — 2026-12-26 (custom domain: shipfast.archives.ai.kr)

### Domain
- **Cloudflare DNS** (`archives.ai.kr` zone): added `CNAME shipfast → 44a56a17197a259b.vercel-dns-016.com`, proxy **DNS only** (grey cloud). Zone record count 48 → 49.
- **Vercel** project `shipfast-ai` (team `changgi's projects`): added `shipfast.archives.ai.kr`; the domain shows **Valid Configuration**, SSL issued by Let's Encrypt (CN `shipfast.archives.ai.kr`, valid until 2027-03-26). The original `https://shipfast-ai-nine.vercel.app` stays assigned and returns 200.
- **Vercel env**: `NEXT_PUBLIC_APP_URL` changed from `https://shipfast-ai-nine.vercel.app` to `https://shipfast.archives.ai.kr` and production redeployed — `sitemap.xml`, `canonical` and `og:url` now use the new domain.
- **Supabase Auth URL Configuration** (project `oxmahiukcsptjjrufuaz`): Site URL → `https://shipfast.archives.ai.kr`; redirect URLs added `https://shipfast.archives.ai.kr/**` and `https://shipfast.archives.ai.kr/auth/callback` (old `vercel.app` callback and `localhost` kept).
- **Google OAuth client** (GCP `ai100-512712`, client `ShipFast AI`): authorized JavaScript origin added `https://shipfast.archives.ai.kr` (redirect URI stays `https://oxmahiukcsptjjrufuaz.supabase.co/auth/v1/callback`).
- **Polar**: webhook endpoint stays `https://shipfast-ai-nine.vercel.app/api/webhook/polar` (that host still serves the same deployment, no change needed); checkout `success_url` is built from `NEXT_PUBLIC_APP_URL`, so new checkouts return to `https://shipfast.archives.ai.kr/dashboard?checkout=success`.

### Verified live on https://shipfast.archives.ai.kr (2026-12-26 21:10–21:13 KST)
- `/` 200, `/api/health` 200 (`{"status":"ok","service":"shipfast-ai","version":"0.1.0"}`), certificate CN `shipfast.archives.ai.kr`.
- Magic link from `/login` → Supabase verify → `/auth/callback` → `/dashboard` "Welcome back, warpies@gmail.com" (9 credits, live ledger, no preview mode); session survives reload (auth cookie over HTTPS; `Secure` forced in production by `src/proxy.ts` / `src/lib/server/supabase.ts`).
- Google OAuth from `/login` on the new domain → `/dashboard`; `auth.users.last_sign_in_at` = 2026-12-26T12:13:11Z.

### Changed
- `src/lib/site.ts` fallback and docs (`README.md`, `README.ko.md`, `SPEC.md`, `docs/faq.md`, `docs/deploy.md`) now name `https://shipfast.archives.ai.kr`.

## 0.6.1 — 2026-12-24 (security hardening — NextSAST evening scan)

### Changed
- **CI secret scan** — `.github/workflows/ci.yml` checks out the full history and runs `gitleaks/gitleaks-action@v2` on every push and PR (was: no secret-scan step).
- **Sign-in failure log** — `/auth/callback` logs every failed exchange/OTP/callback with reason, client IP and time (never the `code` or `token_hash`) before redirecting to `/login?error=…`.
- **Session cookie hardening** — Supabase auth cookies get `Secure` in production (proxy + server client) plus explicit `SameSite=Lax`, `path=/`; `HttpOnly` stays `false` because the `@supabase/ssr` browser client reads the cookie via `document.cookie`.
- **False positives annotated** — blog prose quoting "TODO: auth" (`src/lib/posts.ts`) and the SSRF blocklist entry `metadata.google.internal` (`src/lib/server/mcp.ts`) carry `nextsast:ignore` notes; the MCP protocol error text no longer contains a literal `http://`.

## 0.6.0 — 2026-12-24 (P6: BYOK, Resend, Google OAuth and OpenAI keys wired and verified live)

### Keys created and wired (values stay in the vault; none in git)
- **`BYOK_ENCRYPTION_KEY`** — generated with `openssl rand -base64 32` straight into the vault and added to Vercel (sensitive, production + preview + development).
- **Resend** — API key `shipfast-ai` (Sending access) on the existing `warpies@gmail.com` account → `RESEND_API_KEY` (sensitive); `EMAIL_FROM=ShipFast AI <onboarding@resend.dev>` (encrypted). No paid Resend plan and no domain verification yet.
- **Google OAuth** — GCP project `ai100-512712` (consent screen already External / in production): new OAuth 2.0 client **ShipFast AI** (Web application, JavaScript origin `https://shipfast-ai-nine.vercel.app`, redirect URI `https://oxmahiukcsptjjrufuaz.supabase.co/auth/v1/callback`). Client secret stored in the vault; Supabase **Authentication → Providers → Google** enabled with the client ID and secret.
- **OpenAI** — API key `shipfast-ai` (no expiry) created in org **changgi** (credit balance US$20 before the test; no purchase and no card change) → `OPENAI_API_KEY` (sensitive). The `Personal` org had US$0.00, so the key lives in `changgi`.
- Production redeployed by push (`ea18b5b`, `c1bd1c3`, both Ready); the temporary Vercel API token used to write the env vars was revoked after use and removed from the vault.

### Verified live (https://shipfast-ai-nine.vercel.app)
- **Google sign-in:** `/login` → Continue with Google → Google consent → `/auth/callback` → `/dashboard` "Welcome back, warpies@gmail.com"; `auth.identities` shows `email,google` — the Google identity linked to the existing magic-link user.
- **Welcome email (Resend):** delivered to `warpies@gmail.com` from `ShipFast AI <onboarding@resend.dev>` (subject "Welcome to ShipFast AI"); `profiles.welcomed_at` stamped `2026-12-23 22:38:59Z`.
- **BYOK vault:** saved a test key in the dashboard → `••••••••abcd`; the `api_keys` row held ciphertext/iv/tag + `last4` only; AES-256-GCM decrypt with `BYOK_ENCRYPTION_KEY` reproduced the key; delete removed the row (previously 503 `byok_not_configured`).
- **Streaming chat + credits:** one message ("Say hello in one short sentence.") → streamed `gpt-4o-mini` reply; assistant message 148 tokens / 1 credit; ledger `−1` through `spend_credits`. A 10-credit smoke-test grant (`p6-smoke-20261224`, not a purchase) funded the test — the demo account keeps 9 credits and that one test chat.

### Changed
- `README.md`, `README.ko.md`, `SPEC.md`, `CHANGELOG.md`: module table and roadmap moved to v0.6 (P6); "needs keys" labels replaced with the live status.

### Still open
- First real paid order (Polar webhook grant + purchase receipt email await it); `monthly_reset()` pg_cron schedule.
- Resend sending domain not verified — `onboarding@resend.dev` only delivers to the account owner; other recipients need a verified domain.
- Anthropic BYOK, a real MCP server end-to-end, promo publishing and the streaming chat history UI are still pending.

## 0.5.0 — 2026-12-24 (P5: Supabase Auth·DB and Polar checkout live on Vercel)

### Live infrastructure
- **Supabase project `oxmahiukcsptjjrufuaz`** (`shipfast-ai`, org `changgigo` Free,
  Northeast Asia (Seoul) `ap-northeast-2`). Migrations `0001_init.sql` →
  `0002_credits_rpc.sql` → `0003_email_welcome.sql` applied in order through the
  Management API. Verified: 8 tables in `public` all with RLS, 21 policies,
  `on_auth_user_created` trigger on `auth.users`, `spend_credits` / `monthly_reset`
  executable by `service_role` only, `profiles.welcomed_at` present.
- **Supabase Auth URL configuration:** Site URL `https://shipfast-ai-nine.vercel.app`,
  redirect URLs `https://shipfast-ai-nine.vercel.app/auth/callback` and
  `http://localhost:3000/auth/callback`.
- **Vercel (team `changgis-projects-22902153`, project `shipfast-ai`)** environment variables:
  `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (publishable key, All Environments),
  and Production secrets `SUPABASE_SERVICE_ROLE_KEY` (secret key), `POLAR_ACCESS_TOKEN`
  (Polar org token scoped to `checkouts:write`, 30-day expiry), `POLAR_WEBHOOK_SECRET`.
  Production deployment `shipfast-ly2moih99-changgis-projects-22902153.vercel.app`
  (commit `c9a862b`, 2026-12-24 06:46 KST, Ready) carries these variables.
- **Polar (org `Korea Archive 43`):** webhook endpoint
  `https://shipfast-ai-nine.vercel.app/api/webhook/polar` (id `a5fd08da-3af8-4169-b9bc-da4fe3d036ff`,
  Raw format, API version 2026-10) subscribed to `order.paid`, `subscription.created`,
  `subscription.active`, `subscription.updated`, `subscription.canceled`,
  `subscription.revoked`, `subscription.past_due`.

### Verified on the live site (https://shipfast-ai-nine.vercel.app)
- `/login` no longer shows the "Auth stub" notice; the login form talks to Supabase Auth.
- Magic link to `warpies@gmail.com` → `/auth/callback` → `/dashboard` shows
  "Welcome back, warpies@gmail.com" with live 0-credit balance; session survives reload.
  `auth.users` (1, confirmed) and the trigger-created `profiles` row were checked in the DB.
- Anonymous `/dashboard` → 307 to `/login?next=%2Fdashboard`; anonymous `/api/keys` and
  `/api/chat` → 401 `unauthenticated` (proxy is live).
- `/pricing` → **Get EARLY — $49** → Polar checkout page `ShipFast AI — EARLY` $49 (live mode,
  email prefilled from the session); `POST /api/checkout {"plan":"early"}` → 200 `{ url }`.
  **No payment was made.**
- `POST /api/webhook/polar` without a signature → 401 `invalid_signature` (secret is wired).

### Changed
- `README.md`, `README.ko.md`, `SPEC.md`, `docs/deploy.md`: demo URL corrected to
  `https://shipfast-ai-nine.vercel.app`, module table moved to v0.5 (P5) with live status,
  roadmap P5 marked done; `src/lib/site.ts` fallback URL updated.

### Not configured yet
- Google OAuth provider in Supabase (no Google Cloud OAuth client).
- `RESEND_API_KEY`, `BYOK_ENCRYPTION_KEY`, `OPENAI_API_KEY` — welcome/receipt email, BYOK vault
  and platform chat stay inactive until set.
- No paid order has reached the webhook yet; pg_cron schedule for `monthly_reset()` not created.
- Promo copy not published; streaming chat history UI still pending.

## 0.4.0 — 2026-12-23 (P4: docs site, Korean README, launch copy)

### Added
- `docs/`: 9 English guides — `getting-started`, `supabase`, `polar`, `credits`, `byok`,
  `mcp`, `email` (expanded), `deploy`, `faq` — plus a `docs/README.md` index. Every route,
  env name, limit and SQL function matches the code; stubs and unverified items are
  labelled as such.
- `docs/ko/`: Korean summaries of the six core guides (`getting-started`, `supabase`,
  `polar`, `credits`, `byok`, `mcp`) and an index; `README.ko.md` at the repo root is a
  Korean-first guide written for Korean readers, not a translation of the README.
- Static docs routes: `src/app/docs/page.tsx` (index), `src/app/docs/ko/page.tsx` (Korean
  index) and `src/app/docs/[...slug]/page.tsx` (15 static doc pages) rendered from
  `docs/**/*.md` by a dependency-free Markdown renderer (`src/lib/markdown.ts`) and a doc
  registry (`src/lib/docs.ts`). Headings get GitHub-style ids, relative links resolve to
  the matching `/docs` route or to GitHub blob/tree URLs, and tables, code fences, lists
  and blockquotes render in `.doc-prose` (styles in `globals.css`).
- `scripts/check-doc-links.mjs` + `npm run check:links`: checks every relative link and
  heading anchor in `README.md`, `README.ko.md` and `docs/**/*.md` (19 files, 213 links,
  8 anchors).
- Header nav now includes **Docs**; the footer Docs column links `/docs`, `/docs/ko`,
  `README.ko.md`, `AGENTS.md`, `SPEC.md`, Polar docs; `/docs`, `/docs/ko` and every doc
  page are in `sitemap.ts`.
- Tests: `src/lib/markdown.test.ts` (12) and `src/lib/docs.test.ts` (10) — renderer
  blocks/inline/links, registry coverage of every docs file, link rewriting, and a
  full relative-link + anchor check of README/docs. **203 tests in 15 files** (was 181).
- Launch copy drafts (outside the app repo, in `deliverables/shipfast-ai/marketing/`):
  `LAUNCH_COPY.md` (3 headlines, one paragraph, 8 features, pricing table, FAQ),
  `linkedin_en.md` (804 chars), `x_thread.md` (10 posts, each ≤ 280 chars), `cardnews.md`
  (8-slide outline), `product_hunt.md` (tagline + first comment) and a `README.md` with
  the source of every number. **Drafts only — nothing was posted.**

### Changed
- `README.md`: documentation section, `/docs` row in the module table (heading is now
  `Module status (v0.4, P4 — 2026-12-23)`), routes, scripts, project structure and
  roadmap (P4 done, P5 launch next); removed a duplicated `SUPABASE_SERVICE_ROLE_KEY` row.
- Landing FAQ (`src/lib/faq.ts`), two feature descriptions (`src/components/feature-grid.tsx`)
  and one blog sentence (`src/lib/posts.ts`) corrected to match the P3 code — no more
  "auth/payments/credits/chat are stubs" claim, no sample MCP server, no React email
  templates.
- `SPEC.md`: module table (203 tests, docs row) and roadmap (P4 done, P5 next).
- 3D hero verified on a 390×844 mobile viewport with Playwright (all three stage copies
  visible, no horizontal overflow, touch swipes snap 120px back / 300px forward, step
  buttons jump): no code change was needed.

### Still stubbed / next (P5)
- Migrations 0001–0003 not yet applied to a live Supabase project; Polar sandbox webhook
  untested; real MCP server e2e untested; real email delivery untested.
- Vercel deploy + live demo, Polar products / store listing, publishing the promo copy,
  streaming chat history UI.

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
