# Polar.sh — checkout, webhooks and credit grants

[Polar.sh](https://polar.sh) is the Merchant of Record in ShipFast AI: it hosts checkout,
handles global tax and invoices, and calls your webhook when an order is paid. The repo
ships two halves:

- `POST /api/checkout` — creates a Polar checkout session and returns its URL.
- `POST /api/webhook/polar` — verifies the Standard-Webhooks signature, idempotently
  records the event, and grants plan credits to the right account.

> **Status:** the webhook handler, signature verification and grant logic are implemented
> and unit-tested. The checkout route is **key-ready**: it calls the real Polar API as soon
> as `POLAR_ACCESS_TOKEN` and the plan's product id are set; without them it returns a
> typed `503`. Neither has been exercised against a live Polar sandbox in this repository
> yet — the sandbox section below is the checklist for doing so.

## 1. Create three products

Create one **one-time** product per plan in the Polar dashboard (prices live in
[`src/lib/plans.ts`](../src/lib/plans.ts)):

| Plan | Price | Product id variable | Credits granted |
| --- | --- | --- | --- |
| EARLY | $49 | `POLAR_PRODUCT_ID_EARLY` | 500 |
| STARTER | $99 | `POLAR_PRODUCT_ID_STARTER` | 1,000 |
| PRO | $199 | `POLAR_PRODUCT_ID_PRO` | 2,500 |

The grant amounts are `PLAN_CREDITS` in
[`src/lib/server/polar-grants.ts`](../src/lib/server/polar-grants.ts) and are mirrored in
`plan_monthly_credits()` in [`0002_credits_rpc.sql`](../supabase/migrations/0002_credits_rpc.sql).

## 2. Environment variables

```bash
POLAR_ACCESS_TOKEN=            # organization access token — creates checkouts
POLAR_WEBHOOK_SECRET=polar_whs_...   # signing secret of the webhook endpoint
POLAR_PRODUCT_ID_EARLY=
POLAR_PRODUCT_ID_STARTER=
POLAR_PRODUCT_ID_PRO=
POLAR_API_BASE=https://api.polar.sh   # optional; sandbox: https://sandbox-api.polar.sh
```

- `POLAR_ACCESS_TOKEN` and the product id for the chosen plan are both needed before
  `/api/checkout` will create a session.
- `POLAR_WEBHOOK_SECRET` is the only thing the webhook needs to verify a delivery; the
  Supabase service-role env (`NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`) is
  needed to store events and credits.
- `POLAR_API_BASE` lets the same code talk to the Polar sandbox.

## 3. Checkout — `POST /api/checkout`

Request body (zod-validated):

```json
{ "plan": "early" }
```

`plan` is one of `early`, `starter`, `pro`; an optional `email` is accepted. The route:

1. resolves `NEXT_PUBLIC_APP_URL` (or the request origin) for `success_url`
   (`<app-url>/dashboard?checkout=success`);
2. looks up the signed-in user, if there is one;
3. calls `POST <POLAR_API_BASE>/v1/checkouts/` with `products: [productId]`,
   `success_url`, `customer_email` (from the body or the session) and
   `metadata: { plan, user_id }`.

The `metadata.user_id` is how the webhook finds the buyer's account even if the checkout
email differs from the sign-in email.

| Response | When |
| --- | --- |
| `200 { url, plan }` | Polar returned a checkout URL — redirect the browser to `url` |
| `400 invalid_body` / `unknown_plan` | Bad JSON or a plan other than early / starter / pro |
| `503 not_configured` | `POLAR_ACCESS_TOKEN` or the plan's `POLAR_PRODUCT_ID_*` is missing (the message names it) |
| `502 upstream_error` | Polar answered non-2xx or could not be reached |

## 4. Webhook — `POST /api/webhook/polar`

Create a webhook in Polar pointing at `https://<your-domain>/api/webhook/polar` and put
its secret into `POLAR_WEBHOOK_SECRET`. Subscribe to at least `order.paid`; subscribe to
the `subscription.*` events as well if you sell subscription products.

### Signature verification

Polar signs deliveries using the Standard Webhooks scheme
([`src/lib/server/polar.ts`](../src/lib/server/polar.ts)):

- signing key: `POLAR_WEBHOOK_SECRET`, base64-decoded after stripping an optional
  `polar_whs_` / `whsec_` prefix (a plain-text secret is accepted for local development);
- signed content: `${webhook-id}.${webhook-timestamp}.${raw-body}`;
- HMAC-SHA256, base64-encoded, sent in `webhook-signature` as `v1,<signature>`
  (space-separated candidates are all checked, in constant time);
- replay protection: the timestamp must be within **300 seconds** of server time.

A missing or invalid signature returns `401 invalid_signature`.

### Events and what they do

| Event | Effect |
| --- | --- |
| `order.paid` | Grants the plan's credits (500 / 1,000 / 2,500) and sends the receipt email |
| `subscription.created` | Upserts the subscription (status `created`) and grants the plan's credits |
| `subscription.active` | Upserts the subscription (status `active`) and grants the plan's credits |
| `subscription.updated` | Upserts subscription state (`data.status` or `active`), no credits |
| `subscription.canceled` | Marks the subscription `canceled`, no credits |
| `subscription.revoked` | Marks the subscription `revoked`, no credits |
| `subscription.past_due` | Marks the subscription `past_due`, no credits |
| anything else | Acknowledged (`status: "ignored"`), nothing stored |

With the default one-time products only `order.paid` fires. The subscription handlers are
there for teams that sell recurring plans; `monthly_reset()` in
[credits.md](./credits.md#5-monthly_reset) pays active subscribers their monthly allowance.

### How the plan and the buyer are resolved

- **Plan:** first by matching the event's product id(s) against `POLAR_PRODUCT_ID_EARLY`
  / `_STARTER` / `_PRO` (product ids can appear as `product_id`, `product.id` or
  `items[].product_id`); fallback: `metadata.plan`. An unknown product is acknowledged and
  ignored — **no credits are granted**.
- **Buyer:** `customer.external_id` / `data.external_id` / `metadata.user_id` (the
  checkout route sets this last one for signed-in buyers), then a case-insensitive lookup
  of the event's customer email in `profiles.email`. Nothing matched → `status:
  "unmapped_user"`, no credits.

### Idempotency

Two guards, because Polar retries webhooks:

1. `polar_events.event_id` (from the `webhook-id` header) is inserted first; if it already
   exists the handler returns `status: "duplicate_event"` without touching credits.
2. The ledger's unique `(user_id, ref)` index. Refs are
   `polar:order:<order-id>` for orders and `polar:sub:<subscription-id>:<current_period_end|initial>`
   for subscription grants.

So replaying the same delivery — or receiving both `subscription.created` and
`subscription.active` for the same period — grants credits once.

### Response codes

| Status | Body | Meaning |
| --- | --- | --- |
| `200` | `{ received: true, handled, stub: false, eventId, type, status, plan, credits, granted, subscriptionUpdated, message }` | Processed (or acknowledged as duplicate / ignored / unmapped) |
| `400` | `invalid_payload` / `missing_event_id` | Body is not JSON, or no `webhook-id` header and no event `id` |
| `401` | `invalid_signature` | Signature failed or timestamp is stale |
| `503` | `webhook_not_configured` | `POLAR_WEBHOOK_SECRET` is unset |
| `503` | `credits_not_configured` | `NEXT_PUBLIC_SUPABASE_URL` or `SUPABASE_SERVICE_ROLE_KEY` is unset |
| `500` | `event_processing_failed` | Database error — Polar retries non-2xx deliveries |

## 5. Sandbox testing

Polar runs a separate sandbox at `https://sandbox.polar.sh` with its own API host:

```bash
POLAR_API_BASE=https://sandbox-api.polar.sh
POLAR_ACCESS_TOKEN=<sandbox organization access token>
POLAR_WEBHOOK_SECRET=<sandbox webhook secret>
POLAR_PRODUCT_ID_EARLY=<sandbox product id>   # etc.
```

### With a public URL (closest to production)

1. Deploy a preview or run a tunnel so `https://<public-host>/api/webhook/polar` is
   reachable.
2. Register that URL as a webhook in the sandbox organization and subscribe to
   `order.paid` and `subscription.*`.
3. Run a test purchase in the sandbox with the buyer email of an account you have signed
   in with (or while signed in, so `metadata.user_id` is attached).
4. Check the response and the database:

```sql
select * from public.polar_events      order by received_at desc limit 5;
select * from public.credit_ledger     order by created_at desc limit 5;
select * from public.subscriptions     order by updated_at desc limit 5;
```

### Without a public URL (signed local request)

Sign the exact request body with the same scheme the webhook verifies, then `curl` it at
`localhost`:

```bash
SECRET="<POLAR_WEBHOOK_SECRET>"
BODY='{"type":"order.paid","data":{"id":"ord_test_1","product_id":"<POLAR_PRODUCT_ID_EARLY>","customer":{"email":"you@example.com"}}}'
ID="msg_test_$(date +%s)"
TS="$(date +%s)"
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
  -H "webhook-id: $ID" \
  -H "webhook-timestamp: $TS" \
  -H "webhook-signature: $SIG" \
  --data-raw "$BODY"
```

A successful response looks like:

```json
{ "received": true, "handled": true, "stub": false,
  "eventId": "msg_test_…", "type": "order.paid", "status": "processed",
  "plan": "early", "credits": 500, "granted": true,
  "subscriptionUpdated": false, "message": "Granted 500 credits (early)." }
```

Send the exact same request again → `"status": "duplicate_event"` and no second ledger
row. The same signing helpers are exported as `signPolarWebhook` / `verifyPolarWebhook`
in `src/lib/server/polar.ts` and covered by `polar.test.ts` and `polar-grants.test.ts`.

A receipt email is attempted after a granted `order.paid` when the event carries a
customer email — see [email.md](./email.md).

## 6. Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| `503 webhook_not_configured` | `POLAR_WEBHOOK_SECRET` missing on the deployment |
| `401 invalid_signature` | Wrong secret, or the raw body was modified (do not re-serialize JSON before verifying) |
| `200` with `status: "ignored"` | Product id does not match any `POLAR_PRODUCT_ID_*` variable |
| `200` with `status: "unmapped_user"` | No signed-in `metadata.user_id` and no `profiles.email` matching the customer email |
| `200` with `status: "duplicate_event"` | The same `webhook-id` was already received — expected on Polar retries |
| Checkout returns `503 not_configured` | Set `POLAR_ACCESS_TOKEN` and the plan's product id; restart the server |

## See also

- [credits.md](./credits.md) — the ledger and `monthly_reset`
- [supabase.md](./supabase.md) — `polar_events`, `subscriptions`, `credit_ledger` RLS
- [email.md](./email.md) — the purchase receipt
- [faq.md](./faq.md) — licence scope and refund policy
