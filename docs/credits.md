# Credits — metering, the ledger, and the monthly cap

ShipFast AI bills AI usage in **credits** on top of (or instead of) a Polar purchase. One
credit is one thousand tokens; a credit balance is the sum of an append-only ledger, and a
Postgres function makes spending atomic.

The code is [`src/lib/server/credits.ts`](../src/lib/server/credits.ts),
[`src/app/api/chat/route.ts`](../src/app/api/chat/route.ts) and
[`supabase/migrations/0002_credits_rpc.sql`](../supabase/migrations/0002_credits_rpc.sql).

> **Status:** implemented and unit-tested (memory store and a mocked Supabase client).
> The SQL has not been run against a live Supabase project yet — apply `0001`–`0003`
> first ([supabase.md](./supabase.md)).

## 1. Tokens → credits

```ts
TOKENS_PER_CREDIT = 1_000
tokensToCredits(tokens) = tokens <= 0 ? 0 : max(1, ceil(tokens / 1_000))
```

- 0 tokens → 0 credits (nothing is booked).
- Any non-zero usage costs **at least 1 credit**: 12 tokens = 1 credit, 1,000 = 1,
  1,001 = 2.
- `chargeForUsage(usage)` reads the Vercel AI SDK usage object: it uses `totalTokens` when
  it is present and positive, otherwise `inputTokens + outputTokens`.

The charge is booked in `streamText`'s `onEnd` callback, after the stream finishes — the
tokens reported by the provider for that completion.

## 2. The ledger

`public.credit_ledger` is append-only. **The balance is never a stored column**; it is
`coalesce(sum(amount), 0)` for the user.

| Column | Meaning |
| --- | --- |
| `user_id` | owner (`auth.users.id`) |
| `amount` | positive = grant, negative = charge; never 0 |
| `reason` | machine label, see below |
| `ref` | idempotency key; unique together with `user_id` (partial unique index where `ref is not null`) |
| `created_at` | `timestamptz` |

Reasons written by the app:

| `reason` | Written by | `ref` shape |
| --- | --- | --- |
| `polar_order:<plan>` | Polar `order.paid` webhook | `polar:order:<order-id>` |
| `polar_subscription:<plan>` | `subscription.created` / `subscription.active` | `polar:sub:<subscription-id>:<period-end\|initial>` |
| `monthly_reset:<plan>` | `monthly_reset()` | `monthly:<YYYY-MM>:<user-id>` |
| `chat` | `/api/chat` on platform credits | `chat:<uuid>` |
| `chat:byok` | `/api/chat` when the user's own key resolved the model | `chat:<uuid>` |

The dashboard labels them **Polar purchase**, **Subscription credits**, **Streaming
chat**, **Streaming chat · BYOK** (`labelForReason` in
[`src/lib/server/ledger-view.ts`](../src/lib/server/ledger-view.ts)) and shows the balance,
total granted, the monthly cap usage and the last 10 ledger rows.

## 3. Spending — the `spend_credits` RPC

Doing "read the balance, then insert a debit" in two statements races: two requests can
both see enough balance. Migration `0002` therefore ships an atomic Postgres function:

```sql
select public.spend_credits(p_user_id uuid, p_amount integer, p_reason text, p_ref text) returns boolean
```

What it does:

1. Rejects a null user, a non-positive amount, or a blank reason.
2. If `p_ref` already exists for the user, returns `true` without writing (idempotent
   replay).
3. Takes `pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0))` to serialise
   concurrent spends for that one user for the rest of the transaction.
4. Re-checks `p_ref`, computes the balance (`sum(amount)`), returns `false` **writing
   nothing** when the balance is below `p_amount`.
5. Inserts `-p_amount` with the reason and ref; a unique violation on `(user_id, ref)`
   (another request booked it first) returns `true`.

Security: `security definer`, `set search_path = public, pg_temp`, and execute is revoked
from `public`, `anon` and `authenticated` — only `service_role` can call it. A signed-in
user cannot call the function to change their own balance; RLS on `credit_ledger` is
select-only for them anyway.

In TypeScript (`createSupabaseCreditStore().spendCredits`) the flow is:

```ts
const { data, error } = await supabase.rpc("spend_credits", {
  p_user_id: userId, p_amount: amount, p_reason: reason, p_ref: ref ?? null,
});
if (!error) return data === true;
// only when the function is missing (PGRST202 / 42883 / "could not find the function"):
//   console.warn("… using non-atomic fallback") and do read-then-insert
```

The fallback exists so an un-migrated database keeps working; it is **not atomic** and
logs a warning. If you see that warning, apply `0002_credits_rpc.sql`.

## 4. The monthly cap — `MONTHLY_CREDIT_CAP`

```bash
MONTHLY_CREDIT_CAP=0     # 0 or unset = unlimited (default)
```

- A soft ceiling on **credits spent per user per UTC calendar month**. The window starts
  at `Date.UTC(year, month, 1)`; spend is the sum of negative ledger rows since then.
- `evaluateCreditGate({ balance, monthlySpent, monthlyCap })` runs at the **start** of
  `POST /api/chat`:

  | Condition | Result |
  | --- | --- |
  | `balance < 1` | `402 { error: { code: "insufficient_credits", … } }` |
  | `monthlyCap > 0 && monthlySpent >= monthlyCap` | `402 { error: { code: "monthly_cap_reached", … } }` |
  | otherwise | stream proceeds |

- Every `402` payload carries the numbers the UI needs to explain it:
  `{ code, message, balance, remaining, monthlyCap, monthlySpent, monthlyRemaining }`
  (`remaining` is the same value as `balance`; `monthlyRemaining` is a number — `0` on
  `monthly_cap_reached` — and only the allow path returns `null` when no cap is set).
- Because the gate is checked before the stream and the charge is booked when it ends,
  the last request before the cap can spend a few credits past `MONTHLY_CREDIT_CAP`. The
  next request is refused.
- The dashboard shows `monthlySpent / monthlyCap` when a cap is configured.

## 5. `monthly_reset`

Migration `0002` also defines:

```sql
select public.monthly_reset(p_period text default null) returns integer
```

- Period defaults to the current UTC month (`YYYY-MM`).
- For each user with a **subscription row whose `status = 'active'`** (the latest row per
  user), it grants `plan_monthly_credits(plan)`: EARLY 500 · STARTER 1,000 · PRO 2,500.
- The ledger row is `reason = 'monthly_reset:<plan>'`,
  `ref = 'monthly:<YYYY-MM>:<user_id>'` — so re-running it in the same month inserts
  nothing (the unique index catches it) and the return value counts only fresh grants.
- Execute is revoked from `public`/`anon`/`authenticated`; `service_role` only.

**Who gets a monthly grant?** Only accounts with an active subscription record. The
shipped plans are one-time purchases, which `order.paid` grants **once** (500 / 1,000 /
2,500 by product) and does not insert into `subscriptions`. If you sell recurring
products, the `subscription.created` / `subscription.active` (and the state events) in the
Polar webhook maintain `subscriptions`, and `monthly_reset` tops those users up each
month. See [polar.md](./polar.md#events-and-what-they-do).

### Scheduling

`monthly_reset()` is not scheduled for you. Two options:

**pg_cron** — enable the extension (Database → Extensions), then run once:

```sql
select cron.schedule(
  'shipfast-monthly-reset',
  '0 0 1 * *',
  $$select public.monthly_reset()$$
);
```

(The same snippet is in the comments of `0002_credits_rpc.sql`.)

**External cron** — a Vercel Cron Job or a GitHub Actions schedule that calls the RPC
with the service-role key:

```bash
curl -s -X POST "https://<project-ref>.supabase.co/rest/v1/rpc/monthly_reset" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -d '{}'
```

## 6. The `/api/chat` money path, in order

1. Zod-validate the body → `400 invalid_body` on failure.
2. When Supabase is configured: require a session (`401 unauthenticated`) and the
   service-role client (`503 credits_not_configured`).
3. Read balance, `monthlySpent`, `monthlyCap` → `evaluateCreditGate` → `402` if refused.
4. Resolve the model key (BYOK OpenAI → BYOK Anthropic → platform `OPENAI_API_KEY`) →
   `503 ai_not_configured` when there is none.
5. Attach the user's enabled MCP servers as tools (best effort — see [mcp.md](./mcp.md)).
6. `streamText(...)` streams the answer to the browser.
7. In `onEnd`: `chargeForUsage(usage)` → save the chat (title = first 60 characters of the
   last user message) and both messages (`messages.tokens`, `messages.credits`) →
   `spendCredits(userId, credits, "chat" | "chat:byok", "chat:<uuid>")`.

## 7. Verifying locally

```ts
// unit tests (no network)
// src/lib/server/credits.test.ts      — tokensToCredits, chargeForUsage, memory store,
//                                       evaluateCreditGate, monthly cap parsing
// src/lib/server/credits-rpc.test.ts  — RPC call, non-atomic fallback, 402 payloads,
//                                       SQL parser checks for 0002/0003
```

```sql
-- in a live project, after signing in and sending one chat message
select amount, reason, ref, created_at
  from public.credit_ledger
 order by created_at desc
 limit 10;
```

## See also

- [supabase.md](./supabase.md) — `credit_ledger` RLS, the migrations
- [polar.md](./polar.md) — where the grants come from
- [byok.md](./byok.md) — `chat:byok` charges (credits are still charged in BYOK mode)
- [deploy.md](./deploy.md) — environment variables in production
