# BYOK — the bring-your-own-key vault

Users can paste their own OpenAI or Anthropic API key and chat with it instead of the
platform key. The key is encrypted at rest with **AES-256-GCM**, decrypted only on the
server for the duration of one request, and never returned to a browser.

Code: [`src/lib/server/byok.ts`](../src/lib/server/byok.ts),
[`src/lib/server/keys.ts`](../src/lib/server/keys.ts),
[`src/app/api/keys/route.ts`](../src/app/api/keys/route.ts),
[`src/components/byok-card.tsx`](../src/components/byok-card.tsx),
[`src/lib/server/chat-provider.ts`](../src/lib/server/chat-provider.ts).

## 1. The encryption key

```bash
# 32 random bytes, base64-encoded
openssl rand -base64 32
# → BYOK_ENCRYPTION_KEY=…
```

`parseEncryptionKey` requires **exactly 32 decoded bytes** of canonical base64 and
rejects anything else with `ByokError("invalid_key_length")`. A missing value is
`ByokError("missing_key")`.

- `POST /api/keys` without `BYOK_ENCRYPTION_KEY` → `503 byok_not_configured` (with the
  `openssl` hint).
- `/api/chat` without it simply skips the BYOK lookup and falls through to the platform
  key (or `503 ai_not_configured`).
- Keep this key in the server environment (Vercel env vars, `.env.local`). Never prefix it
  with `NEXT_PUBLIC_`.

## 2. What is stored — the `api_keys` table

| Column | Content |
| --- | --- |
| `user_id` | owner (`auth.users.id`) |
| `provider` | `openai` or `anthropic` (check constraint) |
| `ciphertext` | base64 of the AES-256-GCM ciphertext |
| `iv` | base64 of the random 12-byte nonce |
| `tag` | base64 of the 16-byte GCM authentication tag |
| `last4` | last 4 characters of the key, for the masked display |
| `created_at` | when this record was (re)written |

Primary key `(user_id, provider)` — one key per provider per user. The plaintext is
never stored. The table has RLS enabled with select/insert/update/delete policies scoped
to `auth.uid() = user_id`.

Encryption details (`encryptApiKey` / `decryptApiKey`):

- Algorithm `aes-256-gcm`, a fresh `randomBytes(12)` IV per encryption, 16-byte auth tag;
- plaintext is trimmed before encryption; an empty value throws
  `ByokError("empty_plaintext")`;
- any change to the ciphertext, IV or tag makes GCM authentication fail →
  `ByokError("decrypt_failed")` (the tests assert tamper detection and wrong-key
  failure);
- `maskKey(last4)` renders `••••••••abcd` for the UI.

## 3. The API

All three routes require a Supabase session (`401 unauthenticated`) and only ever touch
the caller's rows (`403`-free by construction: queries filter by `user_id = auth.user.id`).
Missing Supabase env → `503 supabase_not_configured`.

| Route | Body / query | Result |
| --- | --- | --- |
| `GET /api/keys` | — | `{ keys: [{ provider, last4, created_at }] }` — **no ciphertext, iv or tag** is selected or returned |
| `POST /api/keys` | `{ provider: "openai" \| "anthropic", apiKey: string }` | `201 { key: { provider, last4, created_at } }` |
| `DELETE /api/keys?provider=openai` | query `provider` | `{ ok: true, provider }` (deleting a missing key is fine) |

Validation (`apiKeyBodySchema`, zod): `provider` is one of the two enum values; `apiKey`
is trimmed, 20–512 characters, and must not contain whitespace. Bad input → `400
invalid_body` (or `400 invalid_query` for a bad `provider` query).

The `POST` is an **upsert** on `(user_id, provider)`: saving a key for a provider that
already has one replaces it — that is how the dashboard's **save / rotate** action works.

## 4. Which key a chat uses

`resolveChatKey` in [`src/lib/server/chat-provider.ts`](../src/lib/server/chat-provider.ts):

1. If the request body has an optional `provider` (`"openai"` or `"anthropic"`), that one
   is tried first.
2. Otherwise, and as the fallback order: **BYOK OpenAI → BYOK Anthropic → platform
   `OPENAI_API_KEY`**.
3. The resolved `keySource` is `"byok"` or `"platform"`.

Model names:

| Provider | Model variable | Default |
| --- | --- | --- |
| OpenAI | `OPENAI_MODEL` | `gpt-4o-mini` |
| Anthropic | `ANTHROPIC_MODEL` | `claude-haiku-4-5` |

Anthropic keys are called through `@ai-sdk/anthropic`; OpenAI keys (and the platform
key) through `@ai-sdk/openai`.

In `/api/chat`, BYOK rows are read with the session-scoped client and decrypted with
`BYOK_ENCRYPTION_KEY`. A record that fails to decrypt (wrong master key, tampered data)
is skipped and the resolver falls through to the next key — one corrupt row never breaks
chat.

> Note: credits are still booked in BYOK mode (`reason = "chat:byok"`). If you want BYOK
> usage to be free of credit charges, change the `onEnd` block in
> `src/app/api/chat/route.ts` — it is one `if`.

## 5. Key rotation

There are two different keys to keep straight:

**A user's provider key (common case).**

1. The user pastes the new key in the dashboard BYOK card and saves, or
   `POST /api/keys { provider, apiKey }`.
2. The upsert replaces ciphertext/iv/tag/last4 and `created_at`. The old key is gone; the
   next chat request decrypts the new one. No restart is needed.

**The master key `BYOK_ENCRYPTION_KEY` (rare, and manual today).**

Once keys are stored, changing `BYOK_ENCRYPTION_KEY` makes existing records
undecryptable — GCM fails authentication and chat silently falls through to the next key.
There is **no built-in re-encryption script yet**. Safe procedure:

1. Set the new key and restart.
2. Ask users to re-save their keys (the old records are ignored; saving overwrites them),
   or
3. before switching, run your own migration that decrypts with the old key and
   re-encrypts with the new one using `decryptApiKey` / `encryptApiKey`.

Keep the old key value somewhere safe until every record has been rotated.

## 6. Policy — what never happens

- **Never logged.** The plaintext key is not written to logs; the BYOK card comment
  states the plaintext only travels in the `POST` body. Log lines elsewhere mask emails
  (`maskEmail`) and never print key material.
- **Never echoed.** `GET /api/keys` returns only `provider`, `last4`, `created_at`; the
  `toApiKeySummary` helper strips everything else. There is no endpoint that returns the
  plaintext or the ciphertext.
- **Server-side only.** `src/lib/server/*` is never imported from a client component;
  decryption happens per request inside `/api/chat`.
- **Owner-scoped.** All queries filter on `user_id` and the table's RLS policies enforce
  `auth.uid() = user_id` again.
- **Tamper-evident.** Any modification of ciphertext, iv or tag fails decryption.

## 7. Try it

1. `openssl rand -base64 32` → `BYOK_ENCRYPTION_KEY` in `.env.local`, restart `npm run dev`.
2. Sign in, open `/dashboard`.
3. In the BYOK card choose **OpenAI** or **Anthropic**, paste a key, save → it shows
   `••••last4`.
4. `curl -s localhost:3000/api/keys` with your session cookie → only provider/last4/created_at.
5. Send a chat message → the answer streams using your key; the ledger row says
   `chat:byok`.
6. Save a new key for the same provider (rotation), then delete it.

Unit tests: `src/lib/server/byok.test.ts` (9 tests: key parsing, encrypt/decrypt round
trip, tamper and wrong-key failures, last4) and `src/lib/server/keys.test.ts` (10 tests:
zod schema, summary stripping, upsert, delete).

## See also

- [credits.md](./credits.md) — the `chat:byok` ledger reason
- [supabase.md](./supabase.md) — `api_keys` RLS
- [deploy.md](./deploy.md) — setting `BYOK_ENCRYPTION_KEY` on Vercel
