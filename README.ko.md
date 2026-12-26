# 쉽패스트 AI (ShipFast AI) — 한국어 안내

> **ShipFast의 뼈대 위에 AI 배관을 미리 붙여 둔 스타터 키트.**  
> Next.js 16 · React 19 · TypeScript · Tailwind CSS · Supabase · Polar.sh · Vercel AI SDK · MCP · Resend

쉽패스트 AI는 AI SaaS를 만드는 1인 개발자·바이브 코더를 위한 **일회 결제 스타터 키트**입니다.
로그인, 결제, 데이터베이스, 크레딧 과금, 스트리밍 AI 채팅, BYOK 키 금고, MCP 도구 연결,
메일, SEO까지 한 저장소에 이미 배선돼 있어서, 빈 화면이 아니라 **돌아가는 제품**에서 출발합니다.

- 저장소: https://github.com/changgi/shipfast-ai
- 영문 원문 문서: [`README.md`](./README.md) · [`SPEC.md`](./SPEC.md) · [`AGENTS.md`](./AGENTS.md)
- 웹 문서(배포 후): `/docs`, 한국어 `/docs/ko`
- 이 문서는 영문 README의 번역이 아니라 한국어 독자를 위해 다시 쓴 안내서입니다.

---

## 지금 들어 있는 것 (v0.3 + P4 문서 패스 — 2026-12-23)

상태 표기는 영문 README와 같은 원칙입니다. **동작**은 오늘 실행할 수 있는 코드,
**스텁**은 타입이 잡힌 계약과 화면은 있으나 키를 넣기 전에는 선택한 기능이 꺼져 있는
모듈입니다. 키가 없으면 막히는 대신 **어떤 환경변수가 없는지 이름을 붙여** 알려 줍니다.

| 모듈 | 상태 | 지금 되는 것 |
| --- | --- | --- |
| 랜딩 `/` | **동작** | 다크 에디토리얼 랜딩, 스크롤 구동 CSS 3D 히어로(3단계), 기능·가격·FAQ·푸터, 모바일 내비 |
| SEO·블로그 | **동작** | 메타데이터·Open Graph, `sitemap.ts`, `robots.ts`, 정적 블로그 글 1편(타입 블록 방식, MDX 아님) |
| 문서 `/docs` | **동작** | `docs/`의 마크다운을 정적 페이지로 표시(영문 9편 + 한국어 6편) |
| 로그인 `/login` | **라이브 (Google·매직 링크)** | Google OAuth + 매직 링크, `?next=` 복귀, `/auth/callback`, 첫 로그인 환영 메일 1회. 2026-12-24 라이브: 매직 링크 → `/dashboard` 세션·새로고침 유지, Google 버튼 → 동의 → `/auth/callback` → `/dashboard`(같은 사용자에 Google 신원 연결) 확인 |
| 대시보드 `/dashboard` | **라이브** | 세션 이메일, 크레딧 잔액·월 한도·원장 10행, BYOK 카드, MCP 카드. 키 없으면 샘플 데이터 미리보기 |
| 크레딧·원장 | **라이브** | 1,000토큰 = 1크레딧(최소 1), 원장 합계 = 잔액, 원자적 `spend_credits` RPC, `monthly_reset`, `MONTHLY_CREDIT_CAP` 월 한도. 2026-12-24 라이브: 채팅 1회가 `spend_credits`로 `−1` 원장 행 기록(잔액 10→9) |
| AI 채팅 `/api/chat` | **라이브 (플랫폼 크레딧)** | Zod 검증, 세션·크레딧·월 한도 게이트(401/402), `streamText` 스트리밍, BYOK OpenAI → Anthropic → 플랫폼 키, MCP 도구 연결, 사용량 차감·대화 저장. 2026-12-24 라이브: `gpt-4o-mini` 스트리밍 응답 1회(148토큰·1크레딧 차감) 확인 |
| BYOK 금고 | **라이브** | AES-256-GCM 암호화 저장, `GET/POST/DELETE /api/keys`(목록은 `provider`·`last4`·`created_at`만), 저장·회전·삭제. 2026-12-24 라이브: 테스트 키 저장 → `••••••••abcd` 마스킹, 암호문·iv·tag만 저장·복호·삭제 확인 |
| MCP | **동작 (외부 서버 e2e 남음)** | `GET/POST/DELETE /api/mcp`(사용자당 5대), SSRF 가드(사설 IP·localhost·DNS·리다이렉트 차단), Streamable HTTP/SSE 클라이언트, 도구 12개·호출 4회 상한 |
| 결제 `/api/checkout` | **라이브** | 요청 검증 + Polar 체크아웃 호출. 2026-12-24 라이브 가격표 → Polar 체크아웃(EARLY $49, 실결제 모드) 이동 확인 — 결제는 하지 않음 |
| Polar 웹훅 | **라이브 (첫 주문 대기)** | 서명 검증(5분 창), `order.paid` 등 이벤트 멱등 처리, EARLY 500 · STARTER 1,000 · PRO 2,500 크레딧 지급, 구매 영수증 메일. 엔드포인트를 Polar에 등록(7개 이벤트·API 2026-10), 서명 없는 POST는 401 `invalid_signature` |
| 메일(Resend) | **라이브** | 첫 로그인 환영 메일, 구매 영수증. `RESEND_API_KEY`가 없으면 조용히 건너뜀. 2026-12-24 라이브: 첫 Google 로그인에서 환영 메일이 `warpies@gmail.com`에 실제 도착(`onboarding@resend.dev` 발신, `profiles.welcomed_at` 기록). 발신 도메인은 아직 미인증이라 계정 소유자 외 수신자는 불가 |
| DB(마이그레이션) | **실DB 적용 완료** | `0001` 스키마·RLS·트리거, `0002` 크레딧 RPC, `0003` 환영 메일 표시 — 2026-12-24 Supabase `oxmahiukcsptjjrufuaz`(org `changgigo`, 서울 `ap-northeast-2`)에 0001→0002→0003 적용·검증 |
| 품질 | **동작** | Vitest 단위 테스트, GitHub Actions CI(lint·typecheck·test·build), 링크 검사 스크립트 |

자세한 모듈별 표는 영문 [`README.md`](./README.md#module-status-v06-p6--2026-12-24)에 있습니다.

## 5분 셋업

Node 22 이상과 npm만 있으면 계정 없이 바로 돌아갑니다.

```bash
git clone https://github.com/changgi/shipfast-ai.git
cd shipfast-ai
npm install
cp .env.example .env.local
npm run dev          # → http://localhost:3000
```

키가 하나도 없어도 `/`, `/pricing`, `/blog`, `/docs`와 `/api/health`는 그대로 동작하고,
`/dashboard`는 샘플 데이터 미리보기로 열립니다. `/api/chat`·`/api/checkout`은 어떤
환경변수가 없는지 적은 `503`을 돌려줍니다.

서비스 연결은 순서가 자유롭습니다.

1. **Supabase** — [Project Settings → API]의 URL·anon 키·service_role 키를 `.env.local`에,
   [`supabase/migrations/`](./supabase/migrations)의 `0001` → `0002` → `0003`을 SQL 에디터에서
   실행, Authentication에 Site URL(`http://localhost:3000`)과 Redirect URL
   (`http://localhost:3000/auth/callback`) 등록, Google 제공자 사용 + Email 매직 링크 유지
2. **Polar.sh** — 일회 결제 상품 3개(EARLY $49 / STARTER $99 / PRO $199) 생성, 상품 id를
   `POLAR_PRODUCT_ID_*`에, 웹훅 `https://<도메인>/api/webhook/polar` 등록
3. **AI 키** — `OPENAI_API_KEY`(플랫폼 크레딧) 또는 `BYOK_ENCRYPTION_KEY` + 대시보드에서
   사용자 키 저장
4. **선택** — `RESEND_API_KEY`·`EMAIL_FROM`(메일), 공개 MCP 서버(MCP 카드에서 등록)
5. **배포** — Vercel에 저장소를 import하고 환경변수를 붙여넣기

전체 환경변수 표와 배포 체크리스트는 영문 [`docs/deploy.md`](./docs/deploy.md)에 있습니다.

## 한국어 문서 (요약 6편)

영문 문서 전체를 번역하지 않고, 핵심만 정확히 추린 한국어 요약입니다.

| 문서 | 다루는 것 |
| --- | --- |
| [한국어 문서 안내](./docs/ko/README.md) | 여섯 편 안내와 상태 표기 원칙 |
| [시작하기](./docs/ko/getting-started.md) | 5분 실행, 키 없이 되는 것, 서비스 연결 순서, 스크립트 |
| [Supabase](./docs/ko/supabase.md) | 마이그레이션 `0001`~`0003`, Auth(Google·매직 링크), RLS, `src/proxy.ts` |
| [Polar.sh](./docs/ko/polar.md) | 상품 3종, 환경변수, 웹훅 이벤트, 크레딧 매핑, 샌드박스 테스트 |
| [크레딧](./docs/ko/credits.md) | 토큰→크레딧, 원장, `spend_credits` RPC, 월 한도, `monthly_reset` |
| [BYOK](./docs/ko/byok.md) | AES-256-GCM 구조, `/api/keys`, 키 회전, 정책 |
| [MCP](./docs/ko/mcp.md) | 서버 등록, SSRF 가드, 도구·호출 상한, 실패 시 동작 |

영문 문서는 [`docs/README.md`](./docs/README.md)에서 시작합니다
(위 6편 + [메일](./docs/email.md) · [배포](./docs/deploy.md) · [FAQ](./docs/faq.md)).

## 가격과 라이선스

일회 결제(Polar.sh가 Merchant of Record로 VAT·인보이스 처리), 플랜 정의는
[`src/lib/plans.ts`](./src/lib/plans.ts).

| 플랜 | 가격 | 대상 |
| --- | --- | --- |
| EARLY | $49 | 얼리버드(선착순 100 배지), 개인 프로젝트 1인, v1 업데이트 |
| STARTER | $99 | 개인·클라이언트 무제한 1인, 새 AI 모듈 포함 평생 업데이트, 우선 이메일 지원 |
| PRO | $199 | 팀 라이선스 최대 5석, 상업 리스킨·클라이언트 작업, 상업용 문서, 인보이스 |

- **환불:** 저장소를 클론하지 않았다면 14일 내 전액 환불. 저장소 접근이 제공된 뒤에는
  디지털 상품이라 환불 불가. EU·UK 법정 철회권은 그대로 적용됩니다.
- **업데이트:** EARLY는 v1 업데이트, STARTER·PRO는 새 AI 모듈 포함 평생 업데이트.
  코드는 내 것이므로 업데이트는 `git pull` 또는 파일 복사로 직접 반영합니다.

자세한 내용은 영문 [`docs/faq.md`](./docs/faq.md).

## 정직하게 말해 둘 것 — 아직 검증하지 않은 부분

영문 README의 모듈 표와 같은 기준입니다. 이 저장소에서 **아직 실제 서비스로 확인하지
않은 것**:

- 마이그레이션 `0001`~`0003`은 2026-12-24 라이브 Supabase 프로젝트에 적용해 8테이블·RLS·트리거·RPC를 확인했습니다. `monthly_reset()`의 pg_cron 예약은 아직 없습니다.
- Polar 샌드박스 웹훅은 실제로 받아 본 적이 없습니다(서명 검증·지급 로직은 단위 테스트). 웹훅 엔드포인트·시크릿은 등록했고, 서명 없는 요청은 401로 거부되는 것까지 확인했습니다.
- 외부 MCP 서버와의 실제 연결(e2e)은 아직 없습니다(커넥터는 mock으로 검증).
- Resend 실제 발송은 2026-12-24 환영 메일 1통이 `warpies@gmail.com`에 도착한 것으로 확인했습니다(`onboarding@resend.dev` 발신). 발신 도메인을 인증하지 않아 다른 주소로는 보낼 수 없고, 구매 영수증 메일은 첫 유료 주문이 생겨야 실측됩니다.
- `/api/checkout`은 라이브 Polar 체크아웃 URL까지 확인했지만 실제 결제는 하지 않았습니다.
- OpenAI 플랫폼 채팅은 2026-12-24 메시지 1회로 스트리밍·크레딧 차감(−1)을 확인했습니다. Anthropic BYOK 실제 호출과 외부 MCP 서버 e2e는 아직 확인하지 않았습니다.

## 남은 일 (로드맵)

| 단계 | 범위 | 상태 |
| --- | --- | --- |
| P1 | 뼈대·랜딩·SEO·블로그·CI | 완료 |
| P2 | Supabase 스키마·RLS·Polar 웹훅·BYOK 암호화·크레딧 원장 | 완료 |
| P3 | BYOK API·MCP·`spend_credits` RPC·월 한도·Resend·`src/proxy.ts` | 완료 |
| P4 | 문서(`docs/`·`README.ko.md`·`/docs` 라우트)·판매·홍보 문안 초안 | 완료 |
| P5 | Supabase `oxmahiukcsptjjrufuaz` + 마이그레이션 적용, Vercel env, 라이브 매직 링크 로그인, Polar 웹훅·체크아웃 연결(https://shipfast-ai-nine.vercel.app) | 완료(2026-12-24) — 실결제·홍보 게시·대화 기록 UI는 남음 |
| P7 | 커스텀 도메인 `https://shipfast.archives.ai.kr` — Cloudflare CNAME(DNS only) → Vercel, SSL 발급, `NEXT_PUBLIC_APP_URL`·Supabase Auth URL·GCP OAuth origin 반영, 새 도메인에서 매직 링크·Google 로그인 실측 | 완료(2026-12-26) |
| P6 | 키 연결 — `BYOK_ENCRYPTION_KEY`·Resend·Google OAuth·OpenAI 키 생성 → Vercel env·Supabase provider, 라이브 검증(Google 로그인·환영 메일·BYOK 저장·채팅 1회 차감) | 완료(2026-12-24) |

## 저장소 구조 (요약)

```
src/app/            랜딩, pricing, blog, docs, login, dashboard, auth/callback, api/*
src/components/     히어로(3D 스크롤), 가격표, 로그인 폼, 대시보드 채팅, BYOK 카드, MCP 카드 …
src/lib/            plans, faq, posts, site, env, format, docs, markdown
src/lib/server/     supabase(-admin), credits, byok, keys, polar(-grants/-store),
                    chat-provider, mcp, email, api-auth …
src/proxy.ts        Next 16 proxy — 세션 갱신 + /dashboard·/api/chat·/api/keys·/api/mcp 보호
supabase/migrations/ 0001_init.sql · 0002_credits_rpc.sql · 0003_email_welcome.sql
docs/               영문 문서 9편 + 한국어 요약 6편(docs/ko/)
scripts/            check-doc-links.mjs — README·docs 상대 링크 검사
```

`src/lib/server/*`는 서버 전용이며 클라이언트 컴포넌트에서 import하지 않습니다.
에이전트용 규칙은 [`AGENTS.md`](./AGENTS.md)에 있습니다.
