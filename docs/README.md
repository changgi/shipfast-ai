# ShipFast AI — documentation

Every guide below describes what is actually in this repository at v0.3 (P3) plus the P4 documentation pass (2026-12-23).
Where something is a stub or has not been exercised against a live service yet, the page
says so in plain words.

## Guides

| Guide | What it covers |
| --- | --- |
| [Getting started](./getting-started.md) | Run the app in five minutes, what works without keys, connect the services in order |
| [Supabase](./supabase.md) | Create the project, apply migrations `0001`–`0003`, Auth (Google + magic link), RLS and the route proxy |
| [Polar.sh](./polar.md) | Three one-time products, env vars, webhook registration, plan → credit mapping, sandbox testing |
| [Credits](./credits.md) | Token → credit conversion, the ledger, `spend_credits` RPC, monthly cap and `monthly_reset` |
| [BYOK](./byok.md) | The AES-256-GCM vault, the `/api/keys` API, key rotation, and what is never stored or logged |
| [MCP](./mcp.md) | Registering MCP servers, the SSRF guard, tool and call limits, what happens when a server fails |
| [Email](./email.md) | Resend setup for the welcome and purchase-receipt emails |
| [Deploy](./deploy.md) | Vercel project, the full environment-variable table, domain and redirect URLs |
| [FAQ](./faq.md) | Licence scope, refunds, updates, and the questions buyers ask before paying |

## 한국어 문서

한국어 요약 문서는 [`ko/README.md`](./ko/README.md) 에서 시작합니다
(시작 · Supabase · Polar · 크레딧 · BYOK · MCP 6편). 저장소 루트의
[`README.ko.md`](../README.ko.md) 는 한국어 독자를 위한 안내서입니다.

## Standard docs (governance — not served at /docs)

These follow the `agentic-repo-standard` and are read by contributors and agents, not by
buyers, so they are not part of the `/docs` routes:

| Doc | What it covers |
| --- | --- |
| [PRODUCT.md](./PRODUCT.md) | Problem, users, non-goals and success metrics |
| [SECURITY.md](./SECURITY.md) | Assets, actors, trust boundaries, STRIDE threats, secrets and reporting |
| [WEEKLY_MAINTENANCE.md](./WEEKLY_MAINTENANCE.md) | Weekly maintenance checklist an agent can run |
| [DESIGN.md](../DESIGN.md) | Colour, type, spacing, components and accessibility rules |
| [verify skill](../.claude/skills/verify/SKILL.md) | How to actually run the verify recipe before calling a change done |
| [verify.recipe.json](../.claude/skills/verify/verify.recipe.json) | Build → launch → checks → budgets recipe |

## How these docs relate to the code

- Environment variable names match [`.env.example`](../.env.example).
- The module table with **Working** / **Stub** status is in the [README](../README.md#module-status-v06-p6--2026-12-24).
- Pricing and plan features are defined in [`src/lib/plans.ts`](../src/lib/plans.ts);
  credit grants in [`src/lib/server/polar-grants.ts`](../src/lib/server/polar-grants.ts).
- Database behaviour is in [`supabase/migrations/`](../supabase/migrations).
- The same Markdown files are served at `/docs` on the web app
  (English: `/docs/<slug>`, Korean: `/docs/ko/<slug>`).
