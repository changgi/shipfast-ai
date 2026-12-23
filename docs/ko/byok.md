# BYOK — 내 키 금고 요약

사용자가 자기 **OpenAI** 또는 **Anthropic** API 키를 넣어 플랫폼 키 대신 그 키로
대화할 수 있게 합니다. 키는 **AES-256-GCM**으로 암호화해 저장하고, 서버가 요청 하나를
처리하는 동안에만 복호화하며, 브라우저로는 절대 돌려주지 않습니다.

코드: `src/lib/server/byok.ts`, `src/lib/server/keys.ts`, `src/app/api/keys/route.ts`,
`src/components/byok-card.tsx`, `src/lib/server/chat-provider.ts`

> 영문 원문(전체): [byok.md](../byok.md)

## 1. 암호화 키 — `BYOK_ENCRYPTION_KEY`

```bash
openssl rand -base64 32     # 32바이트 → BYOK_ENCRYPTION_KEY=…
```

- 디코딩 결과가 **정확히 32바이트**인 표준 base64여야 합니다(아니면
  `ByokError("invalid_key_length")`), 없으면 `ByokError("missing_key")`.
- 이 값이 없으면 `POST /api/keys`가 `503 byok_not_configured`(openssl 안내 포함),
  `/api/chat`은 BYOK 조회를 건너뛰고 플랫폼 키로 내려갑니다.
- 서버 환경변수(Vercel 환경변수·`.env.local`)에만 두고 `NEXT_PUBLIC_` 접두는 붙이지
  마세요.

## 2. 저장 구조 — `api_keys` 테이블

| 컬럼 | 내용 |
| --- | --- |
| `user_id` | 소유자(`auth.users.id`) |
| `provider` | `openai` 또는 `anthropic` (CHECK) |
| `ciphertext` | AES-256-GCM 암호문 base64 |
| `iv` | 무작위 12바이트 논스 base64 |
| `tag` | 16바이트 GCM 인증 태그 base64 |
| `last4` | 키 끝 4글자 (마스킹 표시용) |
| `created_at` | (재)저장 시각 |

기본키는 `(user_id, provider)` — 사용자당 제공자별 키 하나. 평문은 저장되지 않습니다.
RLS는 켜져 있고 소유자(`auth.uid() = user_id`) 정책만 있습니다.

암호화 세부:

- 알고리즘 `aes-256-gcm`, 암호화할 때마다 `randomBytes(12)` 새 IV, 16바이트 태그
- 평문은 trim 후 빈 값이면 `ByokError("empty_plaintext")`
- 암호문·IV·태그 중 하나라도 바뀌면 GCM 인증 실패 → `ByokError("decrypt_failed")`
  (변조·다른 키 실패를 테스트로 확인)
- UI 표시는 `maskKey(last4)` → `••••••••abcd`

## 3. API — `/api/keys`

세 라우트 모두 Supabase 세션이 필요하고(`401 unauthenticated`), 쿼리가 항상
`user_id = auth.user.id`로 좁혀져 본인 행만 다룹니다. Supabase 환경변수가 없으면
`503 supabase_not_configured`.

| 라우트 | 본문/쿼리 | 결과 |
| --- | --- | --- |
| `GET /api/keys` | — | `{ keys: [{ provider, last4, created_at }] }` — **ciphertext·iv·tag는 선택조차 하지 않음** |
| `POST /api/keys` | `{ provider: "openai" \| "anthropic", apiKey: string }` | `201 { key: { provider, last4, created_at } }` |
| `DELETE /api/keys?provider=openai` | 쿼리 `provider` | `{ ok: true, provider }` |

검증(zod `apiKeyBodySchema`): `apiKey`는 trim 후 20~512자, 공백 금지.
`POST`는 `(user_id, provider)` **upsert**라서 같은 제공자에 다시 저장하면 교체 —
곧 대시보드의 **저장·회전** 동작입니다.

## 4. 어느 키로 대화하나

`resolveChatKey`(`chat-provider.ts`):

1. 요청 본문의 선택 `provider`가 있으면 그걸 먼저
2. 아니면, 그리고 폴백 순서: **BYOK OpenAI → BYOK Anthropic → 플랫폼 `OPENAI_API_KEY`**
3. 결과의 `keySource`는 `"byok"` 또는 `"platform"`

| 제공자 | 모델 변수 | 기본값 |
| --- | --- | --- |
| OpenAI | `OPENAI_MODEL` | `gpt-4o-mini` |
| Anthropic | `ANTHROPIC_MODEL` | `claude-haiku-4-5` |

Anthropic은 `@ai-sdk/anthropic`, OpenAI는 `@ai-sdk/openai`로 호출합니다. `/api/chat`은
세션 클라이언트로 BYOK 행을 읽어 `BYOK_ENCRYPTION_KEY`로 복호화하고, **복호화에
실패한 행은 건너뛰고 다음 키로 폴백**합니다 — 망가진 행 하나가 채팅 전체를 막지
않습니다.

> 크레딧은 BYOK 대화에서도 차감됩니다(`reason = "chat:byok"`). 무료로 하려면
> `/api/chat`의 `onEnd` 한 줄을 바꾸면 됩니다.

## 5. 키 회전

두 종류를 구분합니다.

**사용자의 제공자 키 교체(흔한 경우)** — 대시보드 BYOK 카드에서 새 키를 저장하거나
`POST /api/keys { provider, apiKey }`. upsert가 ciphertext/iv/tag/last4/created_at을
새 값으로 바꿉니다. 다음 요청부터 새 키를 복호화합니다. 재시작 불필요.

**마스터 키 `BYOK_ENCRYPTION_KEY` 교체(드묾, 현재는 수동)**

저장된 키가 있는 상태에서 마스터 키를 바꾸면 기존 레코드는 복호화되지 않습니다(GCM
인증 실패 → 채팅은 다음 키로 폴백). **재암호화 스크립트는 아직 없습니다.** 안전한
절차:

1. 새 키로 교체·재시작
2. 사용자에게 키를 다시 저장해 달라고 하거나(저장하면 덮어씀), 또는
3. 교체 전에 옛 키로 `decryptApiKey` → 새 키로 `encryptApiKey` 하는 마이그레이션을
   직접 실행

모든 레코드를 돌릴 때까지 옛 키 값을 보관하세요.

## 6. 지키는 정책

- **로그에 남기지 않음** — 평문 키는 로그에 쓰지 않음. 다른 로그의 이메일도 마스킹.
- **돌려주지 않음** — `GET /api/keys`는 `provider`, `last4`, `created_at`만.
  평문·암호문을 반환하는 엔드포인트는 없음.
- **서버 전용** — `src/lib/server/*`는 클라이언트 컴포넌트에서 import하지 않음.
  복호화는 `/api/chat` 요청 처리 중에만.
- **소유자 한정** — 모든 쿼리가 `user_id` 필터 + 테이블 RLS 이중 확인.
- **변조 감지** — ciphertext·iv·tag 변경 시 복호화 실패.

## 7. 직접 해 보기

1. `openssl rand -base64 32` → `.env.local`의 `BYOK_ENCRYPTION_KEY` → 개발 서버 재시작
2. 로그인 → `/dashboard` → BYOK 카드에서 OpenAI 또는 Anthropic 키 저장 → `••••last4`
3. 세션 쿠키로 `GET /api/keys` → provider/last4/created_at만 오는지 확인
4. 채팅 전송 → 내 키로 스트리밍, 원장 행은 `chat:byok`
5. 같은 제공자에 새 키 저장(회전) → 삭제

단위 테스트: `byok.test.ts` 9개(키 파싱, 암호화·복호화, 변조·다른 키 실패, last4),
`keys.test.ts` 10개(zod, 요약에서 암호문 제거, upsert, delete).

## 같이 보기

[credits.md](./credits.md) · [supabase.md](./supabase.md) · [시작하기](./getting-started.md)
