# Polar.sh — 상품·환경변수·웹훅·샌드박스 요약

[Polar.sh](https://polar.sh)가 이 저장소의 **Merchant of Record**입니다. 체크아웃을
호스팅하고 글로벌 세금·인보이스를 처리하며, 결제가 끝나면 웹훅으로 알려 줍니다.
저장소에는 두 조각이 있습니다.

- `POST /api/checkout` — Polar 체크아웃 세션을 만들고 URL을 반환
- `POST /api/webhook/polar` — Standard-Webhooks 서명을 검증하고, 이벤트를 멱등하게
  기록한 뒤, 맞는 계정에 플랜 크레딧을 지급

> **상태:** 웹훅 핸들러·서명 검증·지급 로직은 구현되고 단위 테스트로 검증했습니다.
> 체크아웃 라우트는 **키 대기 스텁**으로, `POLAR_ACCESS_TOKEN`과 상품 id가 있으면
> 실제 Polar API를 부릅니다. 아직 **Polar 샌드박스에 실제로 붙여 본 적은 없습니다** —
> 아래 5절이 그 체크리스트입니다.
>
> 영문 원문(전체): [polar.md](../polar.md)

## 1. 상품 3종 (일회 결제)

| 플랜 | 가격 | 상품 id 환경변수 | 지급 크레딧 |
| --- | --- | --- | --- |
| EARLY | $49 | `POLAR_PRODUCT_ID_EARLY` | 500 |
| STARTER | $99 | `POLAR_PRODUCT_ID_STARTER` | 1,000 |
| PRO | $199 | `POLAR_PRODUCT_ID_PRO` | 2,500 |

가격은 [`src/lib/plans.ts`](../../src/lib/plans.ts), 지급량은
[`src/lib/server/polar-grants.ts`](../../src/lib/server/polar-grants.ts)의
`PLAN_CREDITS`(와 `0002_credits_rpc.sql`의 `plan_monthly_credits`)에 있습니다.

## 2. 환경변수

```bash
POLAR_ACCESS_TOKEN=              # 조직 액세스 토큰 — 체크아웃 생성
POLAR_WEBHOOK_SECRET=polar_whs_...  # 웹훅 엔드포인트 서명 시크릿
POLAR_PRODUCT_ID_EARLY=
POLAR_PRODUCT_ID_STARTER=
POLAR_PRODUCT_ID_PRO=
POLAR_API_BASE=https://api.polar.sh   # 선택. 샌드박스: https://sandbox-api.polar.sh
```

- `/api/checkout`이 동작하려면 `POLAR_ACCESS_TOKEN`과 해당 플랜의 상품 id가 **둘 다**
  필요합니다. 없으면 빠진 변수 이름을 메시지에 담아 `503 not_configured`.
- 웹훅 서명 검증에는 `POLAR_WEBHOOK_SECRET`, 이벤트·크레딧 저장에는 Supabase
  서비스 롤 환경변수(`NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`)가
  필요합니다.

## 3. 체크아웃 — `POST /api/checkout`

요청 본문(zod 검증): `{ "plan": "early" }` — `early` | `starter` | `pro`, 선택 `email`.

1. `success_url`용으로 `NEXT_PUBLIC_APP_URL`(없으면 요청 오리진)을 읽고
   `<app-url>/dashboard?checkout=success`를 만듭니다.
2. 로그인 세션이 있으면 사용자를 찾습니다.
3. `<POLAR_API_BASE>/v1/checkouts/`에 `products: [productId]`, `success_url`,
   `customer_email`, `metadata: { plan, user_id }`로 POST합니다.

`metadata.user_id` 덕분에 웹훅은 체크아웃 이메일과 로그인 이메일이 달라도 구매자
계정을 찾을 수 있습니다.

| 응답 | 의미 |
| --- | --- |
| `200 { url, plan }` | 브라우저를 `url`로 보내면 됨 |
| `400 invalid_body` / `unknown_plan` | 잘못된 JSON 또는 없는 플랜 |
| `503 not_configured` | `POLAR_ACCESS_TOKEN` 또는 해당 `POLAR_PRODUCT_ID_*` 누락 |
| `502 upstream_error` | Polar가 비정상 응답이거나 연결 불가 |

## 4. 웹훅 — `POST /api/webhook/polar`

Polar 웹훅을 `https://<도메인>/api/webhook/polar`로 등록하고, 시크릿을
`POLAR_WEBHOOK_SECRET`에 넣습니다. 최소 `order.paid`를 구독하고, 구독 상품을 팔
거면 `subscription.*`도 구독합니다.

### 서명 검증

Standard Webhooks 방식입니다 (`src/lib/server/polar.ts`).

- 서명 키: `POLAR_WEBHOOK_SECRET` — 앞의 `polar_whs_`/`whsec_` 접두를 떼고
  base64 디코딩(로컬 개발용 평문 시크릿도 허용)
- 서명 대상: `${webhook-id}.${webhook-timestamp}.${raw-body}`
- HMAC-SHA256 → base64 → `webhook-signature` 헤더에 `v1,<서명>` 형태
  (공백으로 구분된 후보를 모두 상수 시간 비교)
- 재전송 방지: 타임스탬프가 서버 시각과 **300초** 이내여야 함
- 서명 없음/불일치 → `401 invalid_signature`

### 이벤트별 동작

| 이벤트 | 하는 일 |
| --- | --- |
| `order.paid` | 플랜 크레딧 지급(500/1,000/2,500) + 영수증 메일 시도 |
| `subscription.created` | 구독 상태 upsert(`created`) + 플랜 크레딧 지급 |
| `subscription.active` | 구독 상태 upsert(`active`) + 플랜 크레딧 지급 |
| `subscription.updated` | 구독 상태만 갱신, 크레딧 없음 |
| `subscription.canceled` / `revoked` / `past_due` | 상태만 변경, 크레딧 없음 |
| 그 밖의 이벤트 | 수신 확인(`ignored`), 저장 없음 |

기본 상품이 일회 결제라면 실제로는 `order.paid`만 발생합니다. 구독 핸들러는 월 정기
플랜을 팔 때 쓰라고 들어 있습니다(그때 `monthly_reset()`이 활성 구독자에게 매월
지급). → [credits.md](./credits.md)

### 플랜과 구매자 찾기

- **플랜:** 이벤트의 상품 id(`product_id`, `product.id`, `items[].product_id`)를
  `POLAR_PRODUCT_ID_*`와 대조 → 없으면 `metadata.plan`. **모르는 상품은 수신 확인만
  하고 크레딧을 주지 않습니다.**
- **구매자:** `customer.external_id` / `data.external_id` / `metadata.user_id`(체크아웃
  라우트가 로그인 구매자에게 넣어 줌) → 없으면 고객 이메일을 `profiles.email`에서
  대소문자 무시 조회. 아무도 안 맞으면 `unmapped_user`, 지급 없음.

### 멱등성

Polar는 웹훅을 재시도하므로 두 겹으로 막습니다.

1. `polar_events.event_id`(=`webhook-id` 헤더)를 먼저 insert — 이미 있으면
   `duplicate_event`로 끝
2. 원장의 `(user_id, ref)` 유니크 인덱스 — `ref`는 주문이
   `polar:order:<order-id>`, 구독이 `polar:sub:<subscription-id>:<current_period_end|initial>`

### 응답 코드

| 코드 | 본문/의미 |
| --- | --- |
| `200` | `{ received, handled, stub: false, eventId, type, status, plan, credits, granted, subscriptionUpdated, message }` |
| `400` | `invalid_payload` / `missing_event_id` |
| `401` | `invalid_signature` |
| `503` | `webhook_not_configured` (`POLAR_WEBHOOK_SECRET` 누락) / `credits_not_configured` (Supabase 서비스 롤 누락) |
| `500` | `event_processing_failed` — Polar가 재시도 |

## 5. 샌드박스 테스트

```bash
POLAR_API_BASE=https://sandbox-api.polar.sh
POLAR_ACCESS_TOKEN=<샌드박스 조직 액세스 토큰>
POLAR_WEBHOOK_SECRET=<샌드박스 웹훅 시크릿>
POLAR_PRODUCT_ID_EARLY=<샌드박스 상품 id>   # 나머지도 동일
```

**공개 URL이 있을 때:** 배포/터널로 `https://<호스트>/api/webhook/polar`가 닿게 하고,
샌드박스 조직에 웹훅을 등록 → 샌드박스에서 로그인해 둔 계정의 이메일로 테스트 구매
(또는 로그인 상태로 구매해 `metadata.user_id` 붙이기) → DB 확인:

```sql
select * from public.polar_events  order by received_at desc limit 5;
select * from public.credit_ledger order by created_at desc limit 5;
select * from public.subscriptions order by updated_at desc limit 5;
```

**공개 URL이 없을 때:** 웹훅과 같은 방식으로 본문에 서명해 로컬로 `curl`합니다.
먼저 `SECRET`·`BODY`·`ID`·`TS`를 정하고,

```bash
SIG="$(node -e '
const { createHmac } = require("node:crypto");
const [secret, id, ts, body] = process.argv.slice(1);
const raw = secret.replace(/^(polar_whs_|whsec_)/, "");
const buf = Buffer.from(raw, "base64");
const isB64 = buf.length > 0 && buf.toString("base64").replace(/=+$/, "") === raw.replace(/=+$/, "");
const key = isB64 ? buf : Buffer.from(secret, "utf8");
console.log("v1," + createHmac("sha256", key).update(`${id}.${ts}.${body}`).digest("base64"));
' "$SECRET" "$ID" "$TS" "$BODY")"

curl -s -X POST http://localhost:3000/api/webhook/polar \
  -H "content-type: application/json" \
  -H "webhook-id: $ID" -H "webhook-timestamp: $TS" -H "webhook-signature: $SIG" \
  --data-raw "$BODY"
```

예: `BODY='{"type":"order.paid","data":{"id":"ord_test_1","product_id":"<POLAR_PRODUCT_ID_EARLY>","customer":{"email":"you@example.com"}}}'`

성공 응답은 대략 이렇습니다.

```json
{ "received": true, "handled": true, "stub": false, "type": "order.paid",
  "status": "processed", "plan": "early", "credits": 500, "granted": true,
  "message": "Granted 500 credits (early)." }
```

같은 요청을 한 번 더 보내면 `"status": "duplicate_event"`이고 원장 행이 늘지 않습니다.
`signPolarWebhook` / `verifyPolarWebhook` 헬퍼가 `src/lib/server/polar.ts`에 있고
`polar.test.ts`·`polar-grants.test.ts`가 검증합니다.

## 문제 해결

| 증상 | 원인 |
| --- | --- |
| `503 webhook_not_configured` | 배포 환경에 `POLAR_WEBHOOK_SECRET` 없음 |
| `401 invalid_signature` | 시크릿 불일치, 또는 JSON을 다시 직렬화해 원문이 바뀜 |
| `200` + `status: "ignored"` | 상품 id가 `POLAR_PRODUCT_ID_*` 어느 것과도 다름 |
| `200` + `status: "unmapped_user"` | `metadata.user_id`도 없고 `profiles.email`과도 안 맞음 |
| `200` + `status: "duplicate_event"` | 같은 `webhook-id` 재수신 — 재시도라면 정상 |
| 체크아웃 `503 not_configured` | `POLAR_ACCESS_TOKEN`·상품 id 설정 후 서버 재시작 |

## 같이 보기

[credits.md](./credits.md) · [supabase.md](./supabase.md) · [시작하기](./getting-started.md) ·
영문 [email.md](../email.md) · [faq.md](../faq.md)
