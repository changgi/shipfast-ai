# AGENTS.md — easy-fast house rules

This file is read by AI coding agents (OpenAI Codex, Claude Code, Cursor, …) working in this repo.
Copy these rules into your own project — it is part of what you buy.

## Stack

- Next.js 16 (App Router) · React 19 · TypeScript (strict) · Tailwind CSS
- Supabase (Auth + Postgres + RLS) · Polar.sh (checkout + webhooks) · Resend (email)
- Vercel AI SDK (streaming chat) · MCP (tool servers)
- Deploy target: Vercel. Package manager: npm.

## House rules

- Money is always formatted with thousands separators, in the currency of the plan.
- Answer the user in the language they wrote in.
- Run `npm run lint && npm run typecheck && npm test` before you commit.
- Never commit `.env*` files or secrets. Add what you need to `.env.example` instead.
- Never print or log API keys, tokens, or user PII. BYOK keys are encrypted at rest (AES-256-GCM) and only decrypted server-side per request.
- Keep server code in `src/lib/server/*`; never import it from a client component.
- Every new API route validates its input with zod and returns typed JSON errors.
- Update `SPEC.md` / `CHANGELOG.md` when behaviour or pricing changes.
- Ask before large refactors or dependency swaps; small, focused commits.
