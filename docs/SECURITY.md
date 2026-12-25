# ShipFast AI — Threat Model (SECURITY.md)

> Read the trust boundaries before adding a route, a tool or a secret.
> Last updated: 2026-12-25

## Assets (자산)

- User accounts and Supabase Auth sessions (cookies).
- BYOK provider API keys (OpenAI, Anthropic) — encrypted at rest, never shown again.
- Credit ledger (`credit_ledger`), balances, `subscriptions` and purchase records.
- Chat conversations and messages (`chats`, `messages`).
- MCP server registrations (URLs and any credentials).
- Platform secrets: `SUPABASE_SERVICE_ROLE_KEY`, `POLAR_ACCESS_TOKEN`, `POLAR_WEBHOOK_SECRET`,
  `BYOK_ENCRYPTION_KEY`, `RESEND_API_KEY`, `OPENAI_API_KEY`.
- Webhook events (`polar_events`) and purchase receipt emails.

## Actors (행위자)

- Anonymous visitor — landing, pricing, docs, blog.
- Signed-in user — dashboard, `/api/chat`, `/api/keys`, `/api/mcp`.
- Polar.sh — sends `order.paid` and `subscription.*` webhooks.
- Remote MCP servers registered by users — untrusted third parties.
- Internet attacker — forged webhooks, SSRF probing, credential stuffing.
- Misbehaving AI agent or malformed input — oversized bodies, unknown plans, poisoned tool output.
- Operator — deploys on Vercel and holds the platform secrets.

## Trust boundaries (신뢰 경계)

- **Browser → Next.js route handlers** (`src/app/api/*`): all input is untrusted. Bodies are
  parsed with zod and errors are typed JSON (`apiError`). Auth is enforced twice: `src/proxy.ts`
  guards `/dashboard` and the signed-in APIs, and `requireSupabaseUser` runs inside each handler.
- **Internet → `POST /api/webhook/polar`**: Standard-Webhooks HMAC-SHA256 over
  `id.timestamp.body` with a timing-safe compare and a 300 s replay window; idempotent on
  `webhook-id`. Missing `POLAR_WEBHOOK_SECRET` returns 503; a bad signature returns 401.
- **Server → Postgres**: RLS on all 8 tables (21 policies). Credit mutations happen only
  through the service-role RPC `spend_credits` (advisory lock; EXECUTE revoked from
  `anon` and `authenticated`).
- **Server → MCP servers**: the SSRF guard accepts public `http(s)` URLs only — localhost,
  private, link-local, CGNAT, multicast and metadata hostnames are rejected, the resolved
  DNS address is checked, credentials in the URL are refused and redirects fail closed.
  Tool calls are capped (12 tools, 4 calls, `MCP_TIMEOUT_MS`).
- **Server → AI providers**: BYOK keys are decrypted per request on the server only; the list
  API returns provider, last4 and created_at — never the key.
- **Auth callback**: `next` must start with `/` and not `//` (open-redirect guard); failure logs
  carry the reason, error code and client IP — never the `code` or `token_hash`.

## Threats (위협 · STRIDE)

| STRIDE | Threat | Control |
| --- | --- | --- |
| Spoofing | Forged Polar webhook | HMAC-SHA256 signature, timestamp tolerance, 401 `invalid_signature` |
| Spoofing | Stolen session cookie | Supabase session; `Secure` in production, `SameSite=Lax` |
| Tampering | Editing own credit balance | `credit_ledger` is append-only, client writes blocked by RLS, RPC is service-role only |
| Tampering | Altering stored BYOK ciphertext | AES-256-GCM auth tag fails decryption |
| Repudiation | Disputed payment or credit grant | `polar_events` keyed by `webhook-id`; ledger `ref` per grant |
| Information disclosure | API key leak | AES-256-GCM at rest (12-byte IV, 16-byte tag), last4-only list, no keys or PII in logs, gitleaks in CI |
| Denial of service | Runaway token spend | 1,000 tokens = 1 credit (minimum 1), `MONTHLY_CREDIT_CAP`, 402 carries remaining credits, MCP call and timeout caps |
| Elevation of privilege | Server module imported into a client component | server code stays in `src/lib/server/*`, the service-role client is server-only, the SSRF guard blocks metadata addresses such as `169.254.169.254` |

## Secrets (비밀 관리)

- Platform secrets live in Vercel environment variables; local development uses `.env.local`
  (git-ignored). `.env.example` lists names with empty values only.
- Never commit `.env*` and never print or log keys, tokens or PII (AGENTS.md house rule).
- `BYOK_ENCRYPTION_KEY` is 32 random bytes, base64 (`openssl rand -base64 32`). Changing it
  makes previously stored ciphertext undecryptable, so rotate by re-saving each key.
- CI runs gitleaks (`gitleaks/gitleaks-action`) on every push and pull request.
- The repo standard gate RS-10 (`repo_standard.py lint`) scans PRODUCT, DESIGN, SECURITY,
  verify and AGENTS for keys and personal data.

## Reporting (취약점 신고)

- Report privately through GitHub Security Advisories:
  https://github.com/changgi/shipfast-ai/security/advisories/new — please do not open a public issue.
- Acknowledgement within 72 hours; critical issues (key leak, auth bypass, webhook forgery)
  are fixed or mitigated within 7 days. Include reproduction steps, the affected route and the commit.
