# Supabase — DB·인증·RLS 요약

Supabase는 쉽패스트 AI에서 세 가지를 맡습니다: **Postgres(RLS 포함)**, **Auth(Google
OAuth + 이메일 매직 링크)**, 그리고 `/dashboard`·`/api/chat`·`/api/keys`·`/api/mcp`가
요구하는 **세션**.

> **상태:** `supabase/migrations/`의 SQL은 완성돼 있고 단위 테스트(`schema.test.ts`,
> `credits-rpc.test.ts`)가 파싱해 검증합니다. 다만 **실제 Supabase 프로젝트에 적용해
> 본 적은 아직 없습니다.** 아래 순서대로 적용하는 것이 첫 실제 실행입니다.
>
> 영문 원문(전체): [supabase.md](../supabase.md)

## 1. 프로젝트 생성과 키 복사

**Project Settings → API**에서 세 값을 복사합니다.

| Supabase에서 | 환경변수 |
| --- | --- |
| Project URL | `NEXT_PUBLIC_SUPABASE_URL` |
| anon public key | `NEXT_PUBLIC_SUPABASE_ANON_KEY` |
| service_role secret key | `SUPABASE_SERVICE_ROLE_KEY` |

`SUPABASE_SERVICE_ROLE_KEY`는 **RLS를 우회**합니다. 서버의
`src/lib/server/supabase-admin.ts`(웹훅 크레딧 지급, 원장 쓰기, 채팅 저장)에서만 쓰며,
`NEXT_PUBLIC_*`에 넣거나 클라이언트 컴포넌트로 넘기면 안 됩니다. URL이나
service_role 키가 없으면 서버 라우트는 죽지 않고 타입 있는 `503`을 돌려줍니다.

## 2. 마이그레이션 — 순서대로 한 번씩

| 파일 | 만드는 것 |
| --- | --- |
| `0001_init.sql` | 테이블 8개(`profiles`, `subscriptions`, `credit_ledger`, `chats`, `messages`, `api_keys`, `mcp_servers`, `polar_events`), RLS와 정책, `on_auth_user_created` 트리거, 원장 `(user_id, ref)` 유니크 인덱스 |
| `0002_credits_rpc.sql` | `plan_monthly_credits(text)`, `spend_credits(p_user_id, p_amount, p_reason, p_ref)`, `monthly_reset(p_period)` — execute는 `public`/`anon`/`authenticated`에서 회수하고 `service_role`에만 부여 |
| `0003_email_welcome.sql` | `profiles.welcomed_at` (환영 메일을 계정당 한 번만 보내기 위한 표시) |

적용 방법은 두 가지입니다.

- **SQL 에디터:** `0001` → `0002` → `0003` 내용을 차례로 붙여넣고 실행
- **CLI:** `supabase link` 후 `supabase db push`

`0001`은 `create policy`에 `if not exists`가 없어 두 번 실행하면 이미 있는 정책에서
에러가 납니다(정상). `0002`·`0003`은 다시 돌려도 안전합니다. `monthly_reset`용 pg_cron
스케줄은 `0002` 파일 맨 아래 주석으로 있습니다.

## 3. Auth 설정

**Authentication → URL Configuration**

| 설정 | 로컬 | 프로덕션 |
| --- | --- | --- |
| Site URL | `http://localhost:3000` | `https://<도메인>` |
| Redirect URL | `http://localhost:3000/auth/callback` | `https://<도메인>/auth/callback` |

**Authentication → Providers**

- **Email:** Magic link 유지(기본). 로그인 폼이 `signInWithOtp`를 호출하며
  `emailRedirectTo`가 `/auth/callback`을 가리킵니다.
- **Google:** 사용 설정 후 Google Cloud 콘솔의 OAuth 클라이언트 id/secret을 입력.
  Google 쪽 승인된 리디렉션 URI에는 Supabase가 알려 주는
  `https://<project-ref>.supabase.co/auth/v1/callback`을 등록합니다.

## 4. 인증 흐름

1. `/login`(`src/components/login-form.tsx`)에서 **Google**(`signInWithOAuth`) 또는
   **매직 링크**(`signInWithOtp`) → 둘 다 `/auth/callback?next=<경로>`로 돌아옵니다.
2. `src/app/auth/callback/route.ts`가 자격 증명을 쿠키 세션으로 교환합니다.
   - `?code=` → `exchangeCodeForSession(code)` (OAuth, PKCE 매직 링크)
   - `?token_hash=&type=` → `verifyOtp({ token_hash, type })`
3. 성공하면 `next`로 이동합니다. `next`는 로컬 경로(`/…`, `//…` 제외)일 때만 쓰고
   아니면 `/dashboard`로 보냅니다. 실패하면 `/login?error=<코드>`로 보내고 폼이
   이유를 설명합니다: `supabase_not_configured`, `exchange_failed`, `otp_failed`,
   `missing_code`, `callback_failed`.
4. 첫 로그인 성공 시 **환영 메일을 한 번** 보냅니다. `sendWelcomeEmailOnce`가
   `profiles.welcomed_at`을 확인 → 발송 → 값 기록. 실패해도 리다이렉트는 계속됩니다.

새 사용자가 `auth.users`에 생기면 `on_auth_user_created` 트리거가
`handle_new_user()`를 불러 `public.profiles`에 행(`id`, `email`, `full_name`)을
자동으로 만듭니다.

## 5. 라우트 보호 — `src/proxy.ts`

Next.js 16에서 `middleware.ts`가 **proxy** 규칙으로 바뀌었고, 이 저장소는
`src/proxy.ts`(`export async function proxy`)를 씁니다. 매칭되는 요청마다:

1. `@supabase/ssr`의 `createServerClient`로 쿠키 세션을 갱신(`getUser()`)
2. 익명 페이지 요청 → `/login?next=<pathname>`으로 리다이렉트
3. 익명 API 요청 → `401 { error: { code: "unauthenticated" } }`

matcher: `/dashboard/:path*`, `/api/chat`, `/api/keys`, `/api/mcp`.
`NEXT_PUBLIC_SUPABASE_URL` 또는 `NEXT_PUBLIC_SUPABASE_ANON_KEY`가 없으면 proxy는
그냥 통과시키며, 그래서 새 클론에서도 `/dashboard` 미리보기가 동작합니다.

`POST /api/checkout`과 `POST /api/webhook/polar`는 일부러 matcher 밖입니다. 체크아웃은
로그아웃 구매자도 쓸 수 있고(세션이 있을 때만 `metadata.user_id`를 붙임), 웹훅은
자기 HMAC 서명으로 인증하기 때문입니다.

## 6. 테이블과 RLS 한눈에

모든 테이블에 RLS가 켜져 있습니다. 원칙 한 줄: **사용자는 자기 결제 이력을 읽을 수만
있고 쓸 수는 없다. 쓰기는 서비스 롤(웹훅·원장·채팅 저장)이 한다.**

| 테이블 | 쓰는 주체 | RLS 정책 |
| --- | --- | --- |
| `profiles` | 가입 트리거, 본인 update(`welcomed_at`) | 본인 select/insert/update |
| `subscriptions` | 서비스 롤 전용(Polar 웹훅) | 본인 select만 |
| `credit_ledger` | 서비스 롤 전용(웹훅 지급, `/api/chat` 차감) | 본인 select만 |
| `chats` | 본인 | 본인 select/insert/update/delete |
| `messages` | 본인 | 부모 chat이 본인 것일 때 select/insert/update/delete |
| `api_keys` | 본인 (PK: `user_id, provider`) | 본인 select/insert/update/delete |
| `mcp_servers` | 본인 | 본인 select/insert/update/delete |
| `polar_events` | 서비스 롤 전용 | RLS 켜짐, **정책 없음** → anon/authenticated 거부 |

알아 둘 설계:

- **잔액은 컬럼이 아닙니다.** 잔액은 항상
  `select coalesce(sum(amount), 0) from credit_ledger where user_id = …`.
  원장은 덧붙이기 전용이며 양수=지급, 음수=차감입니다.
- **사용자가 스스로 크레딧을 찍어 낼 수 없습니다.** `credit_ledger`·`subscriptions`는
  소유자에게 `select` 정책만 있고, `spend_credits`/`monthly_reset`은
  `public`·`anon`·`authenticated`에서 execute를 회수해 `service_role`에만 줍니다.
- **멱등성은 DB가 보장합니다.** `credit_ledger_user_ref_uidx`(값이 null이 아닌 null
  제외 `(user_id, ref)` 유니크 인덱스) 덕분에 같은 `ref`의 재지급·재차감은 무시됩니다.
  `polar_events.event_id`(`webhook-id` 헤더)가 기본키인 것도 같은 이유입니다.

## 7. 적용 확인

```sql
select table_name from information_schema.tables where table_schema = 'public';
select proname from pg_proc
 where pronamespace = 'public'::regnamespace
   and proname in ('spend_credits', 'monthly_reset', 'plan_monthly_credits');
```

그다음 앱에서: `/login`으로 로그인 → `profiles` 행 확인 → 시크릿 창에서 `/dashboard`
익명 접근 시 `/login?next=%2Fdashboard`로 가는지 확인 → 서명된 웹훅 후
`credit_ledger` 양수 행과 `polar_events` 행 확인.

## 문제 해결

| 증상 | 흔한 원인 |
| --- | --- |
| `/login?error=missing_code` | Supabase Redirect URL에 그 오리진의 `/auth/callback`이 없음 |
| Google 로그인 후 Google 에러 화면 | Google OAuth 클라이언트의 승인된 리디렉션 URI가 Supabase 콜백 주소가 아님 |
| `/dashboard`가 계속 미리보기 | `NEXT_PUBLIC_SUPABASE_*` 누락, 또는 `.env.local` 수정 후 개발 서버 미재시작 |
| `/api/chat`이 `503 credits_not_configured` | `SUPABASE_SERVICE_ROLE_KEY` 누락 |
| `[credits] … using non-atomic fallback` 경고 | `0002_credits_rpc.sql` 미적용 → 적용 필요 |

## 같이 보기

[credits.md](./credits.md) · [polar.md](./polar.md) · [byok.md](./byok.md) ·
[mcp.md](./mcp.md) · 영문 [deploy.md](../deploy.md)
