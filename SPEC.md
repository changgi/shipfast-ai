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

| 모듈 | 내용 | 상태(12-23 P2 기준) |
| --- | --- | --- |
| 랜딩 | Hero(3D 스크롤 제품 쇼케이스 — Nike 3D 릴스 참고), Features, Pricing, FAQ, Footer. 다크 테마 | 동작(P1) |
| SEO·블로그 | metadata, sitemap, robots, MDX 블로그 1편 | 동작(P1) · MDX 파이프라인 예정 |
| 인증 | Supabase Auth — Google OAuth + Magic Link, `@supabase/ssr` 쿠키 세션, `src/middleware.ts`로 `/dashboard`·`/api/chat` 보호 | **동작(P2)** — Supabase 키 필요 |
| 결제 | Polar.sh Checkout + Webhook(구독·일회 결제), Supabase에 구독 상태 저장 | **웹훅 동작(P2)** · 체크아웃은 키 대기 |
| 크레딧 | 토큰 사용량 → 크레딧 차감(1,000토큰=1크레딧·최소 1), `credit_ledger` 잔액=sum, 상단 크레딧 표시 | **동작(P2)** · 월 한도·원자적 RPC는 P3 |
| AI 채팅 | Vercel AI SDK 스트리밍 `/api/chat`, 대화 저장, 세션·크레딧 게이트(401/402) | **동작(P2)** — 키 필요 |
| BYOK | 사용자 OpenAI 키를 서버에서 AES-256-GCM 암호화 저장·요청 시 복호화(평문 노출 금지) | **암호화 라이브러리·테이블·채팅 연동 동작(P2)** · 저장/회전 UI는 P4 |
| DB·RLS | `supabase/migrations/0001_init.sql` — profiles, subscriptions, credit_ledger, chats, messages, api_keys, mcp_servers, polar_events + RLS + 신규가입 trigger | **SQL 완비(P2)** · 실제 프로젝트 적용은 P3 |
| MCP | MCP 서버(HTTP/SSE) 설정 → 채팅 도구로 연결하는 샘플 1종 | 예정(P4) |
| 메일 | Resend 트랜잭션 메일(환영·영수증) 스텁 | 예정(P4/P5) |
| 품질 | Vitest 64 테스트, GitHub Actions CI(lint·typecheck·test·build), `AGENTS.md` 규칙 파일 | 동작(P2) |

## 5. 가격 초안 (일회 결제, Polar.sh)

| 플랜 | 가격 | 대상 |
| --- | --- | --- |
| EARLY | $49 (선착순 100) | 얼리버드 |
| STARTER | $99 | 개인 무제한 프로젝트, 평생 업데이트 |
| PRO | $199 | 팀 라이선스 + 상업 고객용 문서·MCP 모듈 |

- 판매 채널: Polar.sh (Merchant of Record, 글로벌 세금 처리) — Zero-Leak Pro와 같은 계정.
- 환불·라이선스 문구는 ShipFast 관례(구매 후 저장소 접근 → 환불 불가)를 참고하되 소비자보호에 맞게 명시.

## 6. 데모·문서

- 데모: `https://shipfast-ai.changgi.vercel.app` (Vercel, 무료 티어)
- 판매 페이지: 데모 랜딩과 동일
- 문서: README(5분 셋업) + `docs/` (Auth, Polar, Credits, BYOK, MCP, Deploy)
- 캡처·매뉴얼·책: 창기님 관례대로 과정 캡처 → 매뉴얼 → 『쉽패스트』 책으로 남긴다.

## 7. 로드맵

1. **P1 뼈대** (12-23~24): 저장소 `changgi/shipfast-ai` 생성, Next.js 16 + TS + Tailwind 스캐폴드, CI, AGENTS.md, 랜딩 초안 푸시.
2. **P2 인증·DB·크레딧·BYOK** (12-23 **완료**): `0001_init.sql` 스키마(profiles, subscriptions, credit_ledger, chats, messages, api_keys, mcp_servers, polar_events) + RLS + 가입 trigger, Polar 웹훅 크레딧 지급(EARLY 500·STARTER 1,000·PRO 2,500, event_id 멱등), BYOK AES-256-GCM, `/api/chat` 크레딧 차감·대화 저장, middleware 보호, 대시보드 실데이터.
3. **P3 실연동·강화**: 실제 Supabase 프로젝트에 migration 적용, Polar 샌드박스 웹훅 실측, `spend_credits` 원자적 RPC, 월 한도, BYOK 키 저장/회전/삭제 라우트.
4. **P4 AI·MCP**: MCP 도구 연결 샘플, BYOK 대시보드 폼, 스트리밍 대화 기록 UI.
5. **P5 판매 개시**: Vercel 배포, 3D 히어로 완성, 데모 페이지, 문서, Polar 상품 등록, 홍보 키트(카드뉴스·LinkedIn·X).

## 8. 제약·원칙

- 추가 결제 없음(무료 티어만), 시크릿은 커밋 금지(`.env.example`만).
- 실제 동작과 스텁을 정직하게 구분해 표기한다.
- 기존 `archive-tools` 등 동결 저장소는 건드리지 않는다.
