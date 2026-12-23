# Deploy — Vercel, environment variables, domain

ShipFast AI is a standard Next.js 16 App Router project and deploys to [Vercel](https://vercel.com)
with no extra build settings. The repository is already on GitHub
(`changgi/shipfast-ai`) and GitHub Actions runs lint, typecheck, tests and a production
build on every push.

> **Status:** the Vercel project for this repository has **not been created from this
> pass yet** — deployment and the live demo are the next step (P5). The steps below are
> what that step does.

## 1. Import the project

1. Vercel → **Add New Project → Import Git Repository** → `changgi/shipfast-ai`.
2. Framework preset: **Next.js** (detected automatically). Build command `npm run build`,
   install `npm ci` — leave the defaults.
3. Node.js version: **22.x** (the CI workflow uses Node 22).
4. Add the environment variables from section 2 **before** the first build, then deploy.

No `vercel.json`, custom build command or output directory is needed. `next.config.ts`
only sets the Turbopack root.

## 2. Environment variables

Everything the app reads is in [`.env.example`](../.env.example). Set them in **Vercel →
Project → Settings → Environment Variables** (Production, and Preview if you use it).

| Variable | Required for | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_APP_URL` | SEO canonical URLs, checkout `success_url`, redirects | `https://<your-domain>` in production |
| `NEXT_PUBLIC_SUPABASE_URL` | Auth, dashboard | Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Auth, dashboard | public anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Webhook grants, credits, chat persistence | **secret**, server only — bypasses RLS |
| `POLAR_ACCESS_TOKEN` | Checkout | Polar organization access token |
| `POLAR_WEBHOOK_SECRET` | Webhook signature check | `polar_whs_…` from the webhook endpoint |
| `POLAR_PRODUCT_ID_EARLY` / `_STARTER` / `_PRO` | Checkout | one product id per plan |
| `POLAR_API_BASE` | Optional | defaults to `https://api.polar.sh` |
| `RESEND_API_KEY` | Email | unset → sends are skipped with an info log |
| `EMAIL_FROM` | Email | address on a domain verified in Resend; falls back to `ShipFast AI <onboarding@resend.dev>` |
| `BYOK_ENCRYPTION_KEY` | BYOK save + decrypt | base64 32 bytes — `openssl rand -base64 32` |
| `OPENAI_API_KEY` | `/api/chat` on platform credits | |
| `OPENAI_MODEL` | Optional | default `gpt-4o-mini` |
| `ANTHROPIC_MODEL` | Optional | default `claude-haiku-4-5` (BYOK Anthropic) |
| `MONTHLY_CREDIT_CAP` | Optional | max credits per user per UTC month; `0`/unset = unlimited |
| `MCP_TIMEOUT_MS` | Optional | MCP connect / `tools/list` timeout; default `3000` |

Rules of thumb:

- **`NEXT_PUBLIC_*` values are inlined into the browser bundle at build time.** Set them
  before the first deploy; after changing one, trigger a redeploy.
- Never prefix a secret with `NEXT_PUBLIC_`. Never commit `.env*` — only `.env.example`
  is tracked.
- Leave optional features unset rather than guessing: each route answers with a typed
  `503` naming the missing variable instead of failing opaquely.

You can add variables in one go with the Vercel CLI:

```bash
# from the repo root, after `vercel link`
while IFS='=' read -r key value; do
  [ -z "$key" ] && continue
  case "$key" in \#*) continue ;; esac
  [ -n "$value" ] && printf '%s' "$value" | vercel env add "$key" production
done < .env.local
```

(Or paste them into the dashboard — either way, do not paste real values into a terminal
you are recording.)

## 3. Point the services at the production URL

After the first deploy you get a URL such as `https://shipfast-ai.vercel.app` (the
`NEXT_PUBLIC_APP_URL` planned for this project is `https://shipfast-ai.changgi.vercel.app`).

1. **Vercel:** set `NEXT_PUBLIC_APP_URL` to the final URL and redeploy.
2. **Supabase → Authentication → URL Configuration:**
   - Site URL: `https://<your-domain>`
   - Redirect URLs: add `https://<your-domain>/auth/callback`
   - Preview deployments get their own origins; add each preview URL (or a matching
     wildcard pattern) or sign-in from previews will land on `/login?error=missing_code`.
3. **Polar → Webhook:** endpoint `https://<your-domain>/api/webhook/polar`, secret →
   `POLAR_WEBHOOK_SECRET`, events `order.paid` and `subscription.*`.
4. **Resend:** verify the sending domain and set `EMAIL_FROM` (see [email.md](./email.md)).

## 4. Custom domain

1. Vercel → Project → **Settings → Domains → Add** — enter the domain and add the DNS
   records Vercel shows (an `A` record for an apex domain, a `CNAME` for `www`/subdomains,
   or the Vercel nameservers).
2. Wait for the certificate to be issued (usually a minute).
3. Update `NEXT_PUBLIC_APP_URL`, the Supabase Site/redirect URLs and the Polar webhook URL
   to the new domain, and redeploy.

Canonical URLs for metadata, `sitemap.xml` and `robots.txt` are built from
`NEXT_PUBLIC_APP_URL` (`src/lib/site.ts` falls back to
`https://shipfast-ai.changgi.vercel.app`).

## 5. After deploy — a quick smoke test

| Check | Expected |
| --- | --- |
| `GET https://<domain>/api/health` | `200 {"status":"ok","service":"shipfast-ai",...}` |
| `/`, `/pricing`, `/blog`, `/docs` | Render; `/docs` lists every guide and its Korean version |
| `/sitemap.xml`, `/robots.txt` | Present, URLs use the production origin |
| `/dashboard` signed out | Redirects to `/login?next=%2Fdashboard` |
| Sign in (Google / magic link) | Lands on `/dashboard`, email shown, balance 0 |
| **Buy / checkout** | Redirects to Polar checkout, returns to `/dashboard?checkout=success` |
| **Webhook** | Polar delivery answers `200`; credits appear in the ledger; receipt email sent |
| **Chat** | Streams; a `chat` / `chat:byok` debit appears after the stream |
| **BYOK** | Save key → shows `••••last4`; chat uses it |
| **MCP** | Add a public server → listed; chat can call its tools |

## 6. Scheduling `monthly_reset`

Nothing in Vercel calls `monthly_reset()` by default and there is no cron route in the
repo. Options:

- **pg_cron in Supabase (recommended):** the snippet is in the comments of
  [`0002_credits_rpc.sql`](../supabase/migrations/0002_credits_rpc.sql) — see
  [credits.md](./credits.md#scheduling).
- **External cron:** a Vercel Cron Job with a route you add, or a GitHub Actions schedule
  that calls the `monthly_reset` RPC with the service-role key.

## 7. CI on GitHub Actions

[`.github/workflows/ci.yml`](../.github/workflows/ci.yml) runs on every push to `main`
and every pull request:

```bash
npm ci
npm run lint
npm run typecheck --if-present
npm test --if-present
npm run build      # NEXT_TELEMETRY_DISABLED=1
```

No secrets are needed for CI: the build runs with the environment unset (preview mode).
Add `npm run check:links` to a local pre-commit habit, or to CI from the GitHub UI if you
own the workflow file — this repository's task rules keep workflow files untouched.

## 8. Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| `503 not_configured` from checkout | `POLAR_ACCESS_TOKEN` or the plan's `POLAR_PRODUCT_ID_*` is missing in the Vercel env |
| `503 webhook_not_configured` / `credits_not_configured` | `POLAR_WEBHOOK_SECRET`, `NEXT_PUBLIC_SUPABASE_URL` or `SUPABASE_SERVICE_ROLE_KEY` missing |
| Sign-in from a preview URL ends at `missing_code` | That preview origin is not in Supabase's redirect URLs |
| Browser bundle still has the old URL | `NEXT_PUBLIC_APP_URL` changed but no redeploy happened |
| `redirect_uri_mismatch` from Google | The Google OAuth client's authorized redirect URI is not the Supabase callback URL |

## See also

- [getting-started.md](./getting-started.md) — local setup first
- [supabase.md](./supabase.md) — redirect URLs, migrations
- [polar.md](./polar.md) — webhook endpoint and sandbox
- [email.md](./email.md) — Resend domain verification
