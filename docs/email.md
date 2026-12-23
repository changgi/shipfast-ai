# Email (Resend) setup

ShipFast AI sends two transactional emails through [Resend](https://resend.com) — plain
HTML + text built in code, no React email templates and no extra npm package:

| Email | Trigger | Code |
| --- | --- | --- |
| **Welcome** | First successful sign-in — `/auth/callback` after the OAuth / magic-link exchange | `sendWelcomeEmailOnce` in `src/lib/server/email.ts` |
| **Purchase receipt** | Polar `order.paid` webhook, after credits are granted | `maybeSendPurchaseReceipt` in `src/lib/server/email.ts`, called from `/api/webhook/polar` |

Both go through the Resend REST API (`POST https://api.resend.com/emails`).
The `resend` npm package is not required.

## 1. Environment variables

```bash
RESEND_API_KEY=re_xxxxxxxxxxxx        # Resend → API Keys
EMAIL_FROM="ShipFast AI <hello@yourdomain.com>"
```

- `EMAIL_FROM` must be an address on a domain verified in Resend (Domains → Add
  Domain → add the SPF/DKIM DNS records). For a quick test you can leave it
  unset: it falls back to `ShipFast AI <onboarding@resend.dev>`, which Resend
  only delivers to the account owner's own address.
- **No key, no problem:** when `RESEND_API_KEY` is empty, every send is skipped
  with an info log (`[email] skipped "…" → pe****@example.com (RESEND_API_KEY
  not set)`). Sign-in and webhooks never fail because email is off.

## 2. What the emails contain

- **Welcome** (`buildWelcomeEmail`, subject `Welcome to ShipFast AI`): greets the user by
  name (or "there"), then three next steps — add a BYOK key in the dashboard, connect an
  MCP server, and buy a plan on `/pricing` to add credits.
- **Purchase receipt** (`buildPurchaseReceiptEmail`, subject
  `Your ShipFast AI receipt — <PLAN>`): the plan name, the credits added (with thousands
  separators), the order id when the event has one, and a pointer to the dashboard credit
  ledger.

User-supplied values (name, plan name, order id) are escaped with `escapeHtml`; the text
part is always included next to the HTML part.

## 3. Database

The welcome email is sent **once per account**. After a successful send,
`profiles.welcomed_at` is stamped so later sign-ins skip it:

```sql
-- supabase/migrations/0003_email_welcome.sql
alter table public.profiles add column if not exists welcomed_at timestamptz;
```

Apply `0003_email_welcome.sql` together with `0001_init.sql` and
`0002_credits_rpc.sql` (`supabase db push`, or paste into the SQL editor).

## 4. How it behaves

- **Welcome** — `/auth/callback` reads the signed-in user, calls
  `sendWelcomeEmailOnce({ supabase, userId, to, name })`. It checks
  `profiles.welcomed_at`; if empty it sends and then stamps the column. Errors
  are caught and logged — the redirect to `/dashboard` always happens.
- **Receipt** — `/api/webhook/polar` handles the event first, then calls
  `maybeSendPurchaseReceipt({ event, result })`. It only sends when:
  - `event.type === "order.paid"`,
  - the handler returned `status: "processed"` and `granted: true` (a duplicate
    event or an unknown product is not emailed), and
  - the event carries a customer email (`data.customer.email` /
    `data.customer_email`).
  A failed email is logged with the webhook id and never turns the webhook into
  a 500 (Polar would retry the whole event).
- **Templates** — plain HTML + text built in code (`buildWelcomeEmail`,
  `buildPurchaseReceiptEmail`). User-supplied values are escaped with
  `escapeHtml`, and log lines only contain masked addresses (`maskEmail`).

## 5. Test locally

```bash
# .env.local
RESEND_API_KEY=re_test_...
EMAIL_FROM="ShipFast AI <onboarding@resend.dev>"
```

1. Sign in through `/login` — the first callback sends the welcome email to the
   signed-in address; the second login does not.
2. Send a real Polar sandbox `order.paid` webhook (or replay one with the
   correct signature headers) and check the response JSON +
   `credit_ledger` row; the receipt goes to the customer email on the event.
3. Unit tests (no network): `npm test -- src/lib/server/email.test.ts`.

## 6. Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| Log shows `skipped … (RESEND_API_KEY not set)` | Key missing in `.env.local` (or the deployment env) — restart the server after adding it. |
| `HTTP 403` from Resend | `EMAIL_FROM` domain is not verified yet; add the DNS records or use the onboarding address for tests. |
| Welcome email not sent on second login | Expected — `profiles.welcomed_at` is set after the first successful send. |
| No receipt after a paid order | Check the webhook response: only `status: "processed"` **and** `granted: true` for `order.paid` triggers a receipt; duplicates and unknown products never do. |

## See also

- [polar.md](./polar.md) — the `order.paid` webhook that triggers the receipt
- [supabase.md](./supabase.md) — `profiles.welcomed_at` and the `/auth/callback` flow
- [deploy.md](./deploy.md) — `RESEND_API_KEY` and `EMAIL_FROM` in production
- [Documentation index](./README.md)
