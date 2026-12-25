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

<!-- agentic-repo-standard:start -->
## 원칙 문서와 verify (먼저 읽을 것)

판단이 갈리면 아래 문서가 기준이다. 새 기능 · 버그 수정 전에 읽는다.

- `docs/PRODUCT.md` — 무엇을 왜 만드는가, 하지 않는 것, 성공 지표
- `DESIGN.md` — 색 · 글꼴 · 간격 · 컴포넌트 · 접근성 규칙 (`design-md` 스킬)
- `docs/SECURITY.md` — 자산 · 행위자 · 신뢰 경계 · 위협(STRIDE) · 비밀 관리
- `.claude/skills/verify/SKILL.md` — 끝내기 전에 `verify.recipe.json` 대로 **실제로 실행**해 확인한다. 건너뜀은 통과가 아니다.
<!-- agentic-repo-standard:end -->
