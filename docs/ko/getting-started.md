# 시작하기 — 5분 셋업

계정과 키가 하나도 없어도 **5분이면 로컬에서 돌아갑니다.** Supabase·Polar·LLM 키를
넣어 실제로 켜는 데는 20~30분이 더 걸리고, 순서는 어느 쪽이든 상관없습니다. 키가 없는
모듈은 꺼진 채로 두고, 요청이 오면 **어떤 환경변수가 없는지 이름을 붙여** `503`을
돌려줍니다.

> 영문 원문(전체): [getting-started.md](../getting-started.md)

## 준비물

- **Node 22 이상**과 npm
- **Supabase** 프로젝트 (인증 + Postgres) → [supabase.md](./supabase.md)
- **Polar.sh** 계정 (결제 + 웹훅) → [polar.md](./polar.md)
- **OpenAI** 키(플랫폼 크레딧 채팅)와/또는 **Anthropic** 키(BYOK)
  → [credits.md](./credits.md), [byok.md](./byok.md)
- 선택: **Resend**(메일), 공개 **MCP** 서버 → `docs/email.md`, [mcp.md](./mcp.md)
- 배포용 **Vercel** → `docs/deploy.md`

## 1. 클론하고 설치

```bash
git clone https://github.com/changgi/shipfast-ai.git
cd shipfast-ai
npm install
cp .env.example .env.local
```

`.env.example`에 앱이 읽는 환경변수가 전부 있습니다. 지금은 비워 두어도 됩니다.

## 2. 실행

```bash
npm run dev
# → http://localhost:3000
```

`/`(랜딩), `/pricing`, `/blog`, `/docs`가 열리고, `/api/health`는 다음을 돌려줍니다.

```json
{ "status": "ok", "service": "shipfast-ai", "version": "0.1.0", "time": "..." }
```

## 키 없이 되는 것 / 안 되는 것

| 표면 | 키가 없을 때 |
| --- | --- |
| `/`, `/pricing`, `/blog`, `/docs` | 정적 페이지 전부 정상 |
| `GET /api/health` | `200` |
| `/dashboard` | 샘플 데이터로 그리는 **미리보기 모드** (Supabase 환경변수가 없으면 `src/proxy.ts`가 통과시킴) |
| `/login` | 폼은 뜨지만 "Supabase가 연결되지 않았다"고 안내 |
| `POST /api/chat` | `503 ai_not_configured` |
| `POST /api/checkout` | `503 not_configured` (빠진 환경변수 이름 포함) |
| `/api/keys`, `/api/mcp` | `503 supabase_not_configured` |
| `POST /api/webhook/polar` | `503 webhook_not_configured` |

## 3. 서비스 연결 (순서는 자유)

### Supabase — 인증·DB·대시보드

1. [supabase.com](https://supabase.com)에서 프로젝트 생성 → **Project Settings → API**
2. `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
   `SUPABASE_SERVICE_ROLE_KEY`를 `.env.local`에 넣기
3. 마이그레이션을 **순서대로** 적용: `supabase/migrations/0001_init.sql` →
   `0002_credits_rpc.sql` → `0003_email_welcome.sql` (SQL 에디터에 붙여넣기 또는
   `supabase db push`)
4. **Authentication → URL Configuration**: Site URL `http://localhost:3000`,
   Redirect URL `http://localhost:3000/auth/callback`
5. **Authentication → Providers**: Google 사용(클라이언트 id/secret 입력),
   Email → Magic link 유지

자세히: [supabase.md](./supabase.md)

### Polar.sh — 결제·크레딧

1. Polar에 **일회 결제 상품 3개** 생성: `EARLY $49`, `STARTER $99`, `PRO $199`
2. 상품 id를 `POLAR_PRODUCT_ID_EARLY` / `_STARTER` / `_PRO`에, 조직 액세스 토큰을
   `POLAR_ACCESS_TOKEN`에 넣기
3. 웹훅 엔드포인트 `https://<도메인>/api/webhook/polar` 등록 → 서명 시크릿을
   `POLAR_WEBHOOK_SECRET`에, 이벤트는 `order.paid`와 `subscription.*` 구독

자세히: [polar.md](./polar.md)

### AI 키 — 플랫폼 크레딧 또는 BYOK

- **플랫폼 모드:** `OPENAI_API_KEY`(선택 `OPENAI_MODEL`, 기본 `gpt-4o-mini`)
- **BYOK:** `BYOK_ENCRYPTION_KEY`(`openssl rand -base64 32`)를 넣고 대시보드에서
  OpenAI/Anthropic 키 저장
- `/api/chat`의 키 우선순위: **BYOK OpenAI → BYOK Anthropic → 플랫폼 `OPENAI_API_KEY`**
  (요청 본문의 선택 `provider`가 있으면 그걸 먼저 시도)

자세히: [credits.md](./credits.md), [byok.md](./byok.md)

## 4. 잘 연결됐는지 확인

1. 로그아웃 상태로 `/dashboard` → `/login?next=%2Fdashboard`로 이동
2. Google 또는 매직 링크 로그인 → `/auth/callback`이 쿠키 세션을 만들고 `/dashboard` 도착
3. 대시보드에 이메일·크레딧 잔액(처음엔 0)·월 한도 사용량·원장이 보임
4. BYOK 카드에서 키 저장 → `••••last4`로 표시
5. `OPENAI_API_KEY`가 있으면 채팅 전송 → 스트리밍 응답, 끝나면 원장에 음수 행
6. 서명된 테스트 웹훅 전송 → 플랜 크레딧 지급 + 영수증 메일 시도

## 스크립트

| 명령 | 하는 일 |
| --- | --- |
| `npm run dev` | `next dev` (Turbopack) |
| `npm run build` / `npm run start` | 프로덕션 빌드 / 실행 |
| `npm run lint` | `eslint .` |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | `vitest run` (네트워크 없는 단위 테스트) |
| `npm run check:links` | `README.md`·`README.ko.md`·`docs/`의 상대 링크 검사 |

CI(GitHub Actions)는 `main` 푸시와 PR마다 `npm ci && lint && typecheck && test && build`를
돌립니다.

## 다음에 읽을 것

[supabase.md](./supabase.md) · [polar.md](./polar.md) · [credits.md](./credits.md) ·
[byok.md](./byok.md) · [mcp.md](./mcp.md) · [영문 FAQ](../faq.md) ·
[영문 Deploy](../deploy.md)
