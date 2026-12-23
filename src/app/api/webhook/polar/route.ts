import { NextResponse } from "next/server";
import { maybeSendPurchaseReceipt } from "@/lib/server/email";
import { handlePolarEvent, type PolarEventEnvelope } from "@/lib/server/polar-grants";
import { createSupabasePolarStore } from "@/lib/server/polar-store";
import { verifyPolarWebhook } from "@/lib/server/polar";
import { getSupabaseAdminClient } from "@/lib/server/supabase-admin";

/**
 * POST /api/webhook/polar — Polar.sh webhook receiver.
 *
 * - Verifies Standard-Webhooks HMAC-SHA256 signature (5-minute replay window).
 * - Idempotent on `webhook-id` via the polar_events table.
 * - `order.paid` / `subscription.created` / `subscription.active` grant plan
 *   credits (EARLY 500 · STARTER 1,000 · PRO 2,500) mapped through
 *   POLAR_PRODUCT_ID_EARLY / _STARTER / _PRO.
 * - Without POLAR_WEBHOOK_SECRET → 503 webhook_not_configured.
 * - Without Supabase service-role env → 503 credits_not_configured.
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
  const webhookId = request.headers.get("webhook-id");

  const valid = verifyPolarWebhook(
    rawBody,
    {
      id: webhookId,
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

  let event: PolarEventEnvelope;
  try {
    event = JSON.parse(rawBody) as PolarEventEnvelope;
  } catch {
    return NextResponse.json(
      { error: { code: "invalid_payload", message: "Body is not JSON." } },
      { status: 400 },
    );
  }

  const type = event.type ?? "unknown";
  const eventId = webhookId ?? event.id ?? null;
  if (!eventId) {
    return NextResponse.json(
      {
        error: {
          code: "missing_event_id",
          message: "Missing webhook-id header (needed for idempotency).",
        },
      },
      { status: 400 },
    );
  }

  const admin = getSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json(
      {
        error: {
          code: "credits_not_configured",
          message:
            "Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to store webhook events and credits.",
        },
      },
      { status: 503 },
    );
  }

  try {
    const result = await handlePolarEvent({
      eventId,
      event,
      store: createSupabasePolarStore(admin),
    });

    // Receipt email goes out after an order.paid grant. Email problems must
    // never fail the webhook (Polar would retry the whole event).
    try {
      await maybeSendPurchaseReceipt({ event, result });
    } catch (emailError) {
      console.warn(
        `[polar] receipt email failed for ${eventId}:`,
        emailError instanceof Error ? emailError.message : "unknown error",
      );
    }

    return NextResponse.json({
      received: true,
      handled: result.status === "processed",
      stub: false,
      ...result,
    });
  } catch (error) {
    // Do not echo database error details to the caller; Polar retries non-2xx.
    console.error(
      `[polar] failed to process ${type} (${eventId}):`,
      error instanceof Error ? error.message : "unknown error",
    );
    return NextResponse.json(
      {
        error: {
          code: "event_processing_failed",
          message: "Could not process the webhook event. Retry later.",
        },
      },
      { status: 500 },
    );
  }
}
