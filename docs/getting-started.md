# Getting started

Five minutes gets the app running locally with no accounts at all. Wiring the real
services — Supabase, Polar.sh, an LLM key and optionally Resend — is another 20–30
minutes, and you can do it in any order: every module stays switched off cleanly until
its keys exist, and tells you which variable is missing.

## What you need

- **Node 22+** and npm.
- A **Supabase** project for auth and Postgres — see [supabase.md](./supabase.md).
- A **Polar.sh** account for checkout and webhooks — see [polar.md](./polar.md).
- An **OpenAI** key for platform-credit chat, and/or an **Anthropic** key for BYOK —
  see [credits.md](./credits.md) and [byok.md](./byok.md).
- Optional: **Resend** for email ([email.md](./email.md)) and a public **MCP** server
  ([mcp.md](./mcp.md)).
- **Vercel** for deployment ([deploy.md](./deploy.md)).

## 1. Clone and install

```bash
git clone https://github.com/changgi/shipfast-ai.git
cd shipfast-ai
npm install
cp .env.example .env.local
```

`.env.example` lists every variable the app reads. Leave values empty for now — the app
runs with none of them set.

## 2. Run it

```bash
npm run dev
# → http://localhost:3000
```

Open `http://localhost:3000` for the landing page, `/pricing`, `/blog` and `/docs`.
`/api/health` returns:

```json
{ "status": "ok", "service": "shipfast-ai", "version": "0.1.0", "time": "2026-12-23T12:00:00.000Z" }
```

## What works before you add any keys

| Surface | Without keys |
| --- | --- |
| `/`, `/pricing`, `/blog`, `/docs` | Full static pages |
| `GET /api/health` | `200` with the JSON above |
| `/dashboard` | Clearly labelled **preview** built from sample data — the proxy is a pass-through while `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` are unset |
| `/login` | Form renders and tells you Supabase is not connected |
| `POST /api/chat` | `503 ai_not_configured` |
| `POST /api/checkout` | `503 not_configured` naming the missing env var |
| `GET/POST/DELETE /api/keys`, `/api/mcp` | `503 supabase_not_configured` |
| `POST /api/webhook/polar` | `503 webhook_not_configured` |
| Dashboard BYOK / MCP cards | Visible, with a preview-mode notice instead of working controls |

## 3. Connect the services

### Supabase — auth, database, dashboard

1. Create a project at [supabase.com](https://supabase.com) and open **Project Settings → API**.
2. Put `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and
   `SUPABASE_SERVICE_ROLE_KEY` into `.env.local`.
3. Run the three migrations in order:
   [`0001_init.sql`](../supabase/migrations/0001_init.sql),
   [`0002_credits_rpc.sql`](../supabase/migrations/0002_credits_rpc.sql),
   [`0003_email_welcome.sql`](../supabase/migrations/0003_email_welcome.sql) — paste them
   into the SQL editor or use `supabase db push`.
4. In **Authentication → URL Configuration** set the Site URL to `http://localhost:3000`
   and add the redirect URL `http://localhost:3000/auth/callback`.
5. In **Authentication → Providers** enable Google (paste your Google OAuth client
   id/secret) and keep **Email → Magic link** on.

Restart `npm run dev`. `/login` now signs in with Google or a magic link and `/dashboard`
redirects anonymous visitors to `/login`. Full detail: [supabase.md](./supabase.md).

### Polar.sh — checkout and credits

1. Create three one-time products in Polar: `EARLY $49`, `STARTER $99`, `PRO $199`.
2. Copy their product ids into `POLAR_PRODUCT_ID_EARLY`, `POLAR_PRODUCT_ID_STARTER` and
   `POLAR_PRODUCT_ID_PRO`; create an organization access token for `POLAR_ACCESS_TOKEN`.
3. Add a webhook pointing at `https://<your-domain>/api/webhook/polar`, put its signing
   secret in `POLAR_WEBHOOK_SECRET`, and subscribe to `order.paid` and the
   `subscription.*` events.

Full detail, including sandbox testing: [polar.md](./polar.md).

### AI keys — platform credits or bring your own

- **Platform mode:** set `OPENAI_API_KEY` (optionally `OPENAI_MODEL`, default
  `gpt-4o-mini`). `/api/chat` then streams on platform credits.
- **BYOK mode:** set `BYOK_ENCRYPTION_KEY` (`openssl rand -base64 32`) and save an OpenAI
  or Anthropic key from the dashboard. `/api/chat` resolves keys in this order: **BYOK
  OpenAI → BYOK Anthropic → platform `OPENAI_API_KEY`** (an optional `provider` field in
  the request body is tried first).

The two pages that explain the plumbing: [credits.md](./credits.md) and
[byok.md](./byok.md).

### Optional — MCP servers and email

- **MCP:** register a public Streamable HTTP or SSE server in the dashboard's MCP card
  (or `POST /api/mcp`). See [mcp.md](./mcp.md).
- **Email:** set `RESEND_API_KEY` and `EMAIL_FROM` for the welcome and receipt emails.
  Without the key, sends are skipped with an info log. See [email.md](./email.md).

## 4. Check the wiring

```bash
curl -s http://localhost:3000/api/health        # → {"status":"ok",...}
```

Then, in the browser:

1. Signed out, open `/dashboard` → you are redirected to `/login?next=%2Fdashboard`.
2. Sign in with Google or a magic link → `/auth/callback` sets the session cookie and lands
   on `/dashboard`.
3. The dashboard shows your email, the credit balance (0 at first), the monthly cap usage
   and the ledger (empty at first).
4. Save a BYOK key in the BYOK card → it appears as `••••last4`.
5. With `OPENAI_API_KEY` set, send a chat message → the response streams in and a negative
   ledger row appears when the stream ends.
6. Send a signed test webhook (see [polar.md](./polar.md#5-sandbox-testing)) → the plan
   credits appear in the ledger and the receipt email is attempted.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | `next dev` with Turbopack |
| `npm run build` | production build |
| `npm run start` | serve the production build |
| `npm run lint` | `eslint .` (flat config, `eslint-config-next` 16) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | `vitest run` — unit tests, no network |
| `npm run check:links` | verifies relative links in `README.md`, `README.ko.md` and `docs/` |

GitHub Actions runs `npm ci && npm run lint && npm run typecheck && npm test && npm run build`
on every push to `main` and every pull request.

## Where to go next

- [supabase.md](./supabase.md) — database, RLS, auth flow, proxy
- [polar.md](./polar.md) — products, webhook events, sandbox
- [credits.md](./credits.md) — how usage becomes credits
- [byok.md](./byok.md) — the key vault
- [mcp.md](./mcp.md) — tool servers and the SSRF guard
- [deploy.md](./deploy.md) — Vercel and environment variables
- [faq.md](./faq.md) — licence, refunds, updates
- [README](../README.md) — full module status table (Working / Stub)
