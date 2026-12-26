# 쉽패스트 (ShipFast AI) — 제품 스펙 v0.1

> 2026-12-23 · 창기님 지시 「우리도 쉽패스트 만들어보자」 → 방향 **AI SaaS판** 확정
> 벤치마크: Marc Lou의 **ShipFast** (Next.js SaaS 보일러플레이트, $199~$299 일회 결제, 누적 8천+ 고객).

## 1. 한 줄 정의

**ShipFast의 뼈대(로그인·결제·DB·메일·SEO·블로그·랜딩) 위에 AI SaaS 기능을 이미 붙여 둔 스타터 키트.**
바이브 코더·1인 개발자가 「빈 화면에서 시작하지 않고」 AI 제품을 며칠 안에 내놓게 한다.

## 2. 왜 지금, 우리가

- ShipFast(2026년 리뷰 기준)는 **AI 기능·테스트·RBAC·멀티테넌시가 없다** — 사용자가 직접 붙여야 한다.
- 우리는 이미 Vercel·Supabase·Polar.sh(Zero-Leak Pro Live)·Chrome 확장·MCP 서버·AI 하네스를 직접 운영해 본 스택을 갖고 있다.
- 포지션: 「AI SaaS를 위한 ShipFast」 — LLM 스트리밍 채팅, BYOK 키 금고, 크레딧 과금, MCP 도구 연결까지 기본 포함.

## 3. 대상 고객

- 1인 인디해커, 바이브 코더, 사이드 프로젝트 개발자 (글로벌, 영어권 우선)
- "ChatGPT/Claude로 앱은 만들겠는데 로그인·결제·AI 과금에서 막힌다"는 사람
- 한국어 사용자용 문서는 별도 제공(README.ko.md·docs/ko).

## 4. 포함 모듈 (v1 범위)

| 모듈 | 내용 | 상태(12-24 P6 기준) |
| --- | --- | --- |
| 랜딩 | Hero(3D 스크롤 제품 쇼케이스 — Nike 3D 릴스 참고), Features, Pricing, FAQ, Footer. 다크 테마 | 동작(P1) |
| SEO·블로그 | metadata, sitemap, robots, MDX 블로그 1편 | 동작(P1) · MDX 파이프라인 예정 |
| 인증 | Supabase Auth — Google OAuth + Magic Link, `@supabase/ssr` 쿠키 세션, `src/proxy.ts`(Next 16 proxy)로 `/dashboard`·`/api/chat`·`/api/keys`·`/api/mcp` 보호, `/auth/callback` 첫 로그인 환영 메일 | **라이브(P6)** — `oxmahiukcsptjjrufuaz`(서울), 매직 링크·Google OAuth 로그인 확인, 첫 로그인 환영 메일 실제 수신(Resend) |
| 결제 | Polar.sh Checkout + Webhook(구독·일회 결제), Supabase에 구독 상태 저장 | **라이브(P5)** — 체크아웃 URL 확인(실결제 없음), 웹훅 엔드포인트 등록(7이벤트), 첫 유료 주문 대기 |
| 크레딧 | 토큰 사용량 → 크레딧 차감(1,000토큰=1크레딧·최소 1), `credit_ledger` 잔액=sum, `spend_credits` 원자적 RPC(advisory lock·service_role 전용), `monthly_reset` 월간 지급(1일, pg_cron 주석 안내), `MONTHLY_CREDIT_CAP` 월 한도, 402 응답에 남은 크레딧 포함 | **라이브(P5·P6)** — 실DB 적용, 채팅 1회로 `−1` 차감 확인 |
| AI 채팅 | Vercel AI SDK 스트리밍 `/api/chat`, 대화 저장, 세션·크레딧·월 한도 게이트(401/402), BYOK OpenAI → Anthropic → 플랫폼 키 우선순위(`@ai-sdk/anthropic`), MCP 도구 연결(실패 시 도구 없이 계속) | **라이브(P6)** — `OPENAI_API_KEY` 연결, 스트리밍 1회·크레딧 차감 확인 |
| BYOK | OpenAI·Anthropic 키를 AES-256-GCM 암호화 저장, `GET/POST/DELETE /api/keys`(목록은 provider·last4·created_at만), 대시보드 BYOK 카드(저장·회전·마스킹·삭제) | **라이브(P6)** — `BYOK_ENCRYPTION_KEY` 연결, 저장·마스킹·삭제·복호 확인 |
| DB·RLS | `0001_init.sql`(테이블·RLS·trigger) + `0002_credits_rpc.sql`(`spend_credits`·`monthly_reset`) + `0003_email_welcome.sql`(`profiles.welcomed_at`) | **실DB 적용(P5)** — 8테이블 RLS·정책 21·트리거·서비스롤 전용 RPC 확인 |
| MCP | `src/lib/server/mcp.ts` — `GET/POST/DELETE /api/mcp`, SSRF 가드(공용 http(s)만·사설 IP/localhost/DNS 차단·리다이렉트 거부), `@modelcontextprotocol/sdk` Streamable HTTP/SSE 클라이언트, tools/list → AI SDK 도구(12도구·4호출 상한·`MCP_TIMEOUT_MS`), 대시보드 MCP 카드 | **동작(P3)** — 실제 MCP 서버로 e2e 확인 남음 |
| 메일 | `src/lib/server/email.ts` — Resend REST로 환영 메일(`/auth/callback` 첫 로그인 1회, `profiles.welcomed_at`)·구매 영수증(`order.paid` 지급 후), 키 없으면 조용히 skip, `docs/email.md` | **라이브(P6)** — 환영 메일 실제 발송·수신 확인(`onboarding@resend.dev`), 발신 도메인은 미인증 |
| 품질 | Vitest 203 테스트(15파일), GitHub Actions CI(lint·typecheck·test·build), `AGENTS.md` 규칙 파일, `npm run check:links`(README·docs 링크 검사) | 동작(P4) |
| 문서 | `docs/` 9편(Getting started·Supabase·Polar·Credits·BYOK·MCP·Email·Deploy·FAQ) + `docs/ko/` 한국어 요약 6편 + `README.ko.md` + `/docs`·`/docs/ko` 정적 라우트(무의존성 마크다운 렌더러 `src/lib/markdown.ts`), 판매·홍보 초안 5종(`../marketing/`, 게시 전) | **동작(P4)** |

## 5. 가격 초안 (일회 결제, Polar.sh)

| 플랜 | 가격 | 대상 |
| --- | --- | --- |
| EARLY | $49 (선착순 100) | 얼리버드 |
| STARTER | $99 | 개인 무제한 프로젝트, 평생 업데이트 |
| PRO | $199 | 팀 라이선스 + 상업 고객용 문서·MCP 모듈 |

- 판매 채널: Polar.sh (Merchant of Record, 글로벌 세금 처리) — Zero-Leak Pro와 같은 계정.
- 환불·라이선스 문구는 ShipFast 관례(구매 후 저장소 접근 → 환불 불가)를 참고하되 소비자보호에 맞게 명시.

## 6. 데모·문서

- 데모: `https://shipfast.archives.ai.kr` (Vercel + Cloudflare CNAME, 2026-12-26 커스텀 도메인 연결; `https://shipfast-ai-nine.vercel.app`도 같은 배포를 계속 서빙) — 2026-12-24 라이브(P5). 로그인: Supabase Auth 매직 링크·Google OAuth 동작
- 판매 페이지: 데모 랜딩과 동일
- 문서: README(5분 셋업) + `docs/` 9편(Getting started, Supabase, Polar, Credits, BYOK, MCP, Email, Deploy, FAQ) + `docs/ko/` 한국어 요약 6편 + `README.ko.md` + 웹 `/docs`·`/docs/ko` 정적 라우트 (P4 완료)
- 캡처·매뉴얼·책: 창기님 관례대로 과정 캡처 → 매뉴얼 → 『쉽패스트』 책으로 남긴다.

## 7. 로드맵

1. **P1 뼈대** (12-23~24): 저장소 `changgi/shipfast-ai` 생성, Next.js 16 + TS + Tailwind 스캐폴드, CI, AGENTS.md, 랜딩 초안 푸시.
2. **P2 인증·DB·크레딧·BYOK** (12-23 **완료**): `0001_init.sql` 스키마(profiles, subscriptions, credit_ledger, chats, messages, api_keys, mcp_servers, polar_events) + RLS + 가입 trigger, Polar 웹훅 크레딧 지급(EARLY 500·STARTER 1,000·PRO 2,500, event_id 멱등), BYOK AES-256-GCM, `/api/chat` 크레딧 차감·대화 저장, middleware 보호, 대시보드 실데이터.
3. **P3 BYOK·MCP·크레딧 RPC·메일·proxy** (12-23 **완료**): BYOK API(`/api/keys`)·대시보드 카드, Anthropic BYOK 채팅 지원, MCP CRUD·SSRF 가드·도구 연결(`/api/mcp`), `0002_credits_rpc.sql`(`spend_credits` 원자화·`monthly_reset`), `MONTHLY_CREDIT_CAP`, Resend 환영·영수증 메일(`0003_email_welcome.sql`, `docs/email.md`), `src/middleware.ts` → `src/proxy.ts`(Next 16).
4. **P4 문서·문안** (12-23 **완료**): `docs/` 9편 + 한국어 요약 6편(`docs/ko/`) + `README.ko.md`, `/docs`·`/docs/ko` 정적 라우트(무의존성 마크다운 렌더러), 링크 검사(`npm run check:links`·테스트), 모바일 390px 3D 히어로 검증(Playwright), 판매·홍보 초안 5종(`../marketing/` — LAUNCH_COPY·linkedin_en·x_thread·cardnews·product_hunt, 게시 금지).
5. **P5 라이브 연결** (12-24 **완료**): Supabase 프로젝트 `oxmahiukcsptjjrufuaz`(org `changgigo`, 서울 `ap-northeast-2`) 생성·`power_mylingo` Pause로 무료 슬롯 확보, migration 0001~0003 적용, Vercel env(`NEXT_PUBLIC_SUPABASE_*`, `SUPABASE_SERVICE_ROLE_KEY`, `POLAR_ACCESS_TOKEN`, `POLAR_WEBHOOK_SECRET`), Auth URL(사이트·콜백 2개), 매직 링크 로그인 라이브 검증, Polar 웹훅 등록·`/api/checkout` 실제 체크아웃 URL 확인(결제 없음). 남은 것: 첫 유료 주문 실측, 홍보 게시, 스트리밍 대화 기록 UI.
6. **P6 키 연결** (12-24 **완료**): `BYOK_ENCRYPTION_KEY`(openssl → vault), Resend 키 `shipfast-ai`(Sending access), GCP `ai100-512712` OAuth 클라이언트 `ShipFast AI` → Supabase Google provider, OpenAI 키(org `changgi`) → Vercel env(`BYOK_ENCRYPTION_KEY`·`RESEND_API_KEY`·`EMAIL_FROM`·`OPENAI_API_KEY`)·재배포. 라이브 검증: Google 로그인, 환영 메일 수신, BYOK 저장·마스킹·삭제·복호, `gpt-4o-mini` 스트리밍 1회·크레딧 `−1` 차감.

## 8. 제약·원칙

- 추가 결제 없음(무료 티어만), 시크릿은 커밋 금지(`.env.example`만).
- 실제 동작과 스텁을 정직하게 구분해 표기한다.
- 기존 `archive-tools` 등 동결 저장소는 건드리지 않는다.
