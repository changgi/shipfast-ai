# 크레딧 — 사용량 계량·원장·월 한도 요약

쉽패스트 AI는 AI 사용량을 **크레딧**으로 셉니다. 크레딧 1개 = 토큰 1,000개, 잔액은
덧붙이기 전용 원장의 합계이며, 차감은 Postgres 함수로 원자적으로 처리합니다.

코드: `src/lib/server/credits.ts`, `src/app/api/chat/route.ts`,
`supabase/migrations/0002_credits_rpc.sql`

> **상태:** 구현·단위 테스트 완료(메모리 스토어 + mock Supabase). SQL은 실제
> Supabase 프로젝트에서 돌려 본 적이 아직 없으므로 먼저 `0001`~`0003`을 적용하세요.
>
> 영문 원문(전체): [credits.md](../credits.md)

## 1. 토큰 → 크레딧

```
TOKENS_PER_CREDIT = 1_000
tokensToCredits(tokens) = tokens <= 0 ? 0 : max(1, ceil(tokens / 1_000))
```

- 0 토큰 → 0 크레딧(원장에 아무것도 안 씀)
- 사용량이 있으면 **최소 1 크레딧**: 12 토큰 = 1, 1,000 = 1, 1,001 = 2
- `chargeForUsage(usage)`: `totalTokens`가 양수면 그것을, 아니면
  `inputTokens + outputTokens`를 씁니다.

차감은 스트림이 끝난 뒤 `streamText`의 `onEnd`에서 기록됩니다.

## 2. 원장(`credit_ledger`)

**잔액은 컬럼이 아닙니다.** 항상 `coalesce(sum(amount), 0)`입니다. 행은 덧붙이기만
하며 양수 = 지급, 음수 = 차감입니다. `(user_id, ref)` 부분 유니크 인덱스가 멱등성을
보장합니다.

| `reason` | 쓰는 주체 | `ref` 형태 |
| --- | --- | --- |
| `polar_order:<plan>` | Polar `order.paid` 웹훅 | `polar:order:<order-id>` |
| `polar_subscription:<plan>` | `subscription.created` / `subscription.active` | `polar:sub:<subscription-id>:<period-end\|initial>` |
| `monthly_reset:<plan>` | `monthly_reset()` | `monthly:<YYYY-MM>:<user-id>` |
| `chat` | `/api/chat` (플랫폼 키) | `chat:<uuid>` |
| `chat:byok` | `/api/chat` (사용자 BYOK 키) | `chat:<uuid>` |

대시보드는 잔액, 누적 지급량, 월 한도 사용량, 최근 원장 10행을 보여 줍니다
(`labelForReason`이 **Polar purchase**, **Streaming chat** 같은 라벨로 바꿔 표시).

## 3. 차감 — `spend_credits` RPC

"잔액 읽고 → 차감 행 insert"를 두 문장으로 하면 경쟁 상태가 생깁니다. 그래서
`0002_credits_rpc.sql`이 원자적인 함수를 제공합니다.

```sql
select public.spend_credits(p_user_id uuid, p_amount integer, p_reason text, p_ref text) returns boolean
```

동작 순서:

1. null 사용자, 0 이하 금액, 빈 reason 거부
2. 같은 사용자·같은 `p_ref`가 이미 있으면 쓰지 않고 `true` (멱등)
3. `pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0))`로 그 사용자의 동시
   차감을 트랜잭션 끝까지 직렬화
4. 락 후 `p_ref` 재확인 → 잔액(`sum(amount)`) 확인 → 부족하면 **아무것도 쓰지 않고
   `false`**
5. `-p_amount` 행 insert. `(user_id, ref)` 유니크 충돌이면 다른 요청이 먼저 기록한
   것이므로 `true`

보안: `security definer`, `set search_path = public, pg_temp`, execute는
`public`/`anon`/`authenticated`에서 회수해 **`service_role`만** 호출 가능합니다.
로그인 사용자가 직접 호출해 잔액을 바꿀 수 없고, 어차피 `credit_ledger`의 RLS도
사용자에게는 select만 허용합니다.

TypeScript 쪽(`createSupabaseCreditStore().spendCredits`)은 `supabase.rpc("spend_credits", …)`를
부르고, **함수가 없을 때만**(`PGRST202`/`42883`/`could not find the function`) 경고 로그를
남기고 read-then-insert 폴백으로 내려갑니다. 이 폴백은 원자적이지 않으니 그 경고가
보이면 `0002_credits_rpc.sql`을 적용하세요.

## 4. 월 한도 — `MONTHLY_CREDIT_CAP`

```bash
MONTHLY_CREDIT_CAP=0     # 0 또는 미설정 = 무제한(기본)
```

- 사용자당 **UTC 달력 월** 기준 지출 상한. 창 시작은 `Date.UTC(year, month, 1)`이고,
  지출은 그 시각 이후 음수 원장 행의 합입니다.
- `POST /api/chat` **시작 시점**에 `evaluateCreditGate`가 판정합니다.

| 조건 | 결과 |
| --- | --- |
| `balance < 1` | `402 { error: { code: "insufficient_credits", … } }` |
| `monthlyCap > 0 && monthlySpent >= monthlyCap` | `402 { error: { code: "monthly_cap_reached", … } }` |
| 그 외 | 스트림 진행 |

- `402` 본문에는 `balance`, `remaining`, `monthlyCap`, `monthlySpent`,
  `monthlyRemaining`이 함께 옵니다(`remaining`은 `balance`와 같은 값,
  `monthlyRemaining`은 숫자이고 한도 도달 시 `0`, 한도가 꺼져 있을 때의 `null`은 허용 경로에만).
- 판정은 스트림 **전**, 차감은 스트림 **후**라서 한도 직전의 마지막 요청은 완료분만큼
  한도를 살짝 넘길 수 있습니다. 그다음 요청부터 거절됩니다.

## 5. `monthly_reset`

```sql
select public.monthly_reset(p_period text default null) returns integer
```

- 기간 기본값은 현재 UTC 월(`YYYY-MM`)
- **`subscriptions.status = 'active'` 행이 있는 사용자**(사용자별 최신 행)에게
  `plan_monthly_credits(plan)` 지급: EARLY 500 · STARTER 1,000 · PRO 2,500
- 원장 행은 `reason = 'monthly_reset:<plan>'`, `ref = 'monthly:<YYYY-MM>:<user_id>'`라서
  같은 달에 다시 돌려도 새 지급이 없고, 반환값은 새로 지급한 사용자 수
- execute는 `service_role`만

**누가 매월 받나?** 활성 구독 레코드가 있는 계정뿐입니다. 기본 상품은 일회 결제라
`order.paid`가 **한 번** 지급(상품별 500/1,000/2,500)하고 `subscriptions`에는 행을
넣지 않습니다. 정기 구독 상품을 팔면 `subscription.created`/`active` 이벤트가
`subscriptions`를 채우고, `monthly_reset`이 매월 채워 줍니다.

### 스케줄 등록

`monthly_reset()`은 자동으로 돌지 않습니다. 두 가지 방법:

```sql
-- pg_cron (Database → Extensions에서 확장을 켠 뒤 한 번)
select cron.schedule(
  'shipfast-monthly-reset',
  '0 0 1 * *',
  $$select public.monthly_reset()$$
);
```

또는 외부 크론(Vercel Cron / GitHub Actions)에서 service-role 키로 RPC를 호출:

```bash
curl -s -X POST "https://<project-ref>.supabase.co/rest/v1/rpc/monthly_reset" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" -d '{}'
```

## 6. `/api/chat`의 돈 흐름 순서

1. zod 검증 → `400 invalid_body`
2. Supabase 설정 시 세션 요구(`401 unauthenticated`), 서비스 롤 클라이언트 요구
   (`503 credits_not_configured`)
3. 잔액·월 지출·월 한도 → 게이트 → `402`
4. 모델 키 해석(BYOK OpenAI → BYOK Anthropic → 플랫폼 `OPENAI_API_KEY`) →
   없으면 `503 ai_not_configured`
5. MCP 도구 연결(최선 노력 — 실패해도 도구 없이 계속)
6. `streamText(...)` 스트리밍
7. `onEnd`: `chargeForUsage(usage)` → 채팅·메시지 저장 → `spendCredits(userId, credits,
   "chat" | "chat:byok", "chat:<uuid>")`

> 참고: BYOK 키로 대화해도 크레딧은 차감됩니다(`chat:byok`). BYOK를 무료로 하려면
> `src/app/api/chat/route.ts`의 `onEnd`에서 그 한 줄을 바꾸면 됩니다.

## 확인

```sql
select amount, reason, ref, created_at
  from public.credit_ledger
 order by created_at desc
 limit 10;
```

## 같이 보기

[supabase.md](./supabase.md) · [polar.md](./polar.md) · [byok.md](./byok.md)
