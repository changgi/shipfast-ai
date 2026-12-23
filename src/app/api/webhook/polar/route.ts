import { NextResponse } from "next/server";
import { verifyPolarWebhook } from "@/lib/server/polar";

/**
 * POST /api/webhook/polar — Polar.sh webhook receiver (P1 skeleton).
 *
 * Real today: Standard-Webhooks HMAC-SHA256 signature verification with a
 * replay window, and JSON acknowledgement.
 * Stub (P3): granting credits / storing subscription state in Supabase.
 */
export async function POST(request: Request) {
  const secret = process.env.POLAR_WEBHOOK_SECRET;
  if (!secret) {
    return NextResponse.json(
      {
        error: {
          code: "webhook_not_configured",
          message: "Set POLAR_WEBHOOK_SECRET to verify Polar webhooks.",
        },
      },
      { status: 503 },
    );
  }

  const rawBody = await request.text();

  const valid = verifyPolarWebhook(
    rawBody,
    {
      id: request.headers.get("webhook-id"),
      timestamp: request.headers.get("webhook-timestamp"),
      signature: request.headers.get("webhook-signature"),
    },
    secret,
  );

  if (!valid) {
    return NextResponse.json(
      {
        error: {
          code: "invalid_signature",
          message: "Webhook signature verification failed.",
        },
      },
      { status: 401 },
    );
  }

  let event: { type?: string; data?: unknown };
  try {
    event = JSON.parse(rawBody) as { type?: string; data?: unknown };
  } catch {
    return NextResponse.json(
      { error: { code: "invalid_payload", message: "Body is not JSON." } },
      { status: 400 },
    );
  }

  const type = event.type ?? "unknown";

  // TODO(P3): map event.type -> Supabase:
  //   order.paid            -> record purchase, grant lifetime access
  //   subscription.created  -> upsert subscription row, grant monthly credits
  //   subscription.canceled -> mark subscription canceled
  switch (type) {
    case "order.paid":
    case "subscription.created":
    case "subscription.updated":
    case "subscription.canceled":
      console.info(`[polar] verified ${type} (handler stub — P3)`);
      break;
    default:
      console.info(`[polar] verified unhandled event ${type}`);
  }

  return NextResponse.json({
    received: true,
    type,
    handled: false,
    stub: true,
  });
}
