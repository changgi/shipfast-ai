# ShipFast AI — Product Principles (PRODUCT.md)

> The one page every human and AI contributor reads before changing the product.
> Source of truth for scope and numbers; code wins when they disagree, then fix this file.
> Last updated: 2026-12-25

## Problem (문제)

Builders can get an AI app running with a coding agent, but the unglamorous half —
auth, payments, credit metering, encrypted BYOK key storage, MCP tool wiring,
transactional email, docs and CI — stalls them for days. Generic SaaS boilerplates
(ShipFast and similar) skip that half: they ship a skeleton with no AI plumbing.

## Users (사용자)

1. **Solo indie hacker / vibe coder** — has an idea and an AI coding agent and wants a
   paid AI product live this week; buys EARLY ($49) or STARTER ($99).
2. **Small team or agency** — reskins the kit for client work; buys PRO ($199, 5 seats).
3. **Korean-speaking builder** — follows `README.ko.md` and the 6 summaries in `docs/ko/`.

## Non-goals (범위 밖 · 하지 않는 것)

- Not a hosted multi-tenant platform: buyers run their own Vercel + Supabase + Polar.
- No recurring-billing engine of its own: Polar.sh is the Merchant of Record and licences
  are one-time purchases.
- No prompt library or model hosting: the kit ships the plumbing, the buyer brings a
  provider key (BYOK) or a platform key.
- No team RBAC or enterprise SSO in v1.

## Success metrics (성공 지표)

| Metric | Target | How it is measured |
| --- | --- | --- |
| Zero-key boot | `npm ci && npm run build && npm run start` answers `/api/health` 200 with `"status":"ok"` and `/` 200 within the `ready_ms` budget (5,000 ms; measured 981 ms in `run` and 1,866 ms on a cold manual start, 2026-12-25) | `repo_standard.py run` with `verify.recipe.json` |
| Test suite | ≥ 203 Vitest tests, 0 failures, suite under 5 s (measured 1.68 s) | `npm test` |
| CI on `main` | lint · typecheck · test · build · gitleaks all green, p90 under 5 min (observed 42–60 s) | GitHub Actions |
| Repo standard | `repo_standard.py lint` 100/100 and `run` PASS with `skip_policy=fail` | agentic-repo-standard gates RS-1…RS-10 |
| First paid order | `order.paid` grants the plan's credits once (idempotent on `webhook-id`) | Polar webhook + `credit_ledger` |

- Numbers change only with evidence: update this table and `verify.recipe.json` together,
  and write the reason in the same commit.
