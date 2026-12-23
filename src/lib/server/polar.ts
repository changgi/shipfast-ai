import { createHmac, timingSafeEqual } from "node:crypto";
import type { PlanId } from "@/lib/plans";

/* -------------------------------------------------------------------------- */
/* Webhook signature verification (Standard Webhooks, as used by Polar.sh)     */
/* -------------------------------------------------------------------------- */

export type PolarWebhookHeaders = {
  id: string | null;
  timestamp: string | null;
  signature: string | null;
};

const DEFAULT_TOLERANCE_SECONDS = 300;

/** Decode a Standard Webhooks signing secret (base64, optionally prefixed). */
function decodeWebhookSecret(secret: string): Buffer {
  const withoutPrefix = secret.replace(/^(polar_whs_|whsec_)/, "");
  const decoded = Buffer.from(withoutPrefix, "base64");
  // If the secret was not base64 (plain text in local dev), fall back to UTF-8.
  const looksLikeBase64 =
    decoded.length > 0 &&
    decoded.toString("base64").replace(/=+$/, "") ===
      withoutPrefix.replace(/=+$/, "");
  return looksLikeBase64 ? decoded : Buffer.from(secret, "utf8");
}

/**
 * Verify a Polar webhook request.
 *
 * Signature scheme: HMAC-SHA256 over `${webhook-id}.${webhook-timestamp}.${body}`,
 * base64-encoded, sent in `webhook-signature` as space-separated `v1,<sig>` values.
 * Rejects stale timestamps (replay protection) by default.
 */
export function verifyPolarWebhook(
  rawBody: string,
  headers: PolarWebhookHeaders,
  secret: string,
  options: { toleranceSeconds?: number; nowSeconds?: number } = {},
): boolean {
  const { toleranceSeconds = DEFAULT_TOLERANCE_SECONDS } = options;

  if (!secret || !headers.id || !headers.timestamp || !headers.signature) {
    return false;
  }

  const timestamp = Number(headers.timestamp);
  if (!Number.isFinite(timestamp)) return false;

  const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - timestamp) > toleranceSeconds) return false;

  const key = decodeWebhookSecret(secret);
  const expected = createHmac("sha256", key)
    .update(`${headers.id}.${headers.timestamp}.${rawBody}`)
    .digest("base64");

  const expectedBytes = Buffer.from(expected, "utf8");
  const candidates = headers.signature
    .split(" ")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => part.replace(/^v\d+[=,]/, ""));

  return candidates.some((candidate) => {
    const candidateBytes = Buffer.from(candidate, "utf8");
    return (
      candidateBytes.length === expectedBytes.length &&
      timingSafeEqual(candidateBytes, expectedBytes)
    );
  });
}

/** Sign a payload the same way, handy for tests and local webhook replays. */
export function signPolarWebhook(
  rawBody: string,
  headers: Pick<PolarWebhookHeaders, "id" | "timestamp">,
  secret: string,
): string {
  const key = decodeWebhookSecret(secret);
  const sig = createHmac("sha256", key)
    .update(`${headers.id}.${headers.timestamp}.${rawBody}`)
    .digest("base64");
  return `v1,${sig}`;
}

/* -------------------------------------------------------------------------- */
/* Checkout                                                                   */
/* -------------------------------------------------------------------------- */

export type CheckoutResult =
  | { ok: true; url: string }
  | {
      ok: false;
      status: number;
      code: "not_configured" | "upstream_error";
      message: string;
    };

const PRODUCT_ENV: Record<PlanId, string> = {
  early: "POLAR_PRODUCT_ID_EARLY",
  starter: "POLAR_PRODUCT_ID_STARTER",
  pro: "POLAR_PRODUCT_ID_PRO",
};

/**
 * Create a Polar.sh checkout session for a one-time plan.
 * Without POLAR_ACCESS_TOKEN (or the plan's product id) this returns a typed
 * 503 so the UI can explain what is missing instead of failing opaquely.
 */
export async function createPolarCheckout(args: {
  planId: PlanId;
  successUrl: string;
  customerEmail?: string;
  /** Signed-in Supabase user id, carried in metadata for webhook grants. */
  userId?: string;
}): Promise<CheckoutResult> {
  const token = process.env.POLAR_ACCESS_TOKEN;
  const productEnv = PRODUCT_ENV[args.planId];
  const productId = process.env[productEnv];
  const apiBase = (
    process.env.POLAR_API_BASE ?? "https://api.polar.sh"
  ).replace(/\/$/, "");

  if (!token || !productId) {
    return {
      ok: false,
      status: 503,
      code: "not_configured",
      message: `Polar checkout is not configured. Set POLAR_ACCESS_TOKEN and ${productEnv}.`,
    };
  }

  try {
    const response = await fetch(`${apiBase}/v1/checkouts/`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        products: [productId],
        success_url: args.successUrl,
        ...(args.customerEmail ? { customer_email: args.customerEmail } : {}),
        metadata: {
          plan: args.planId,
          ...(args.userId ? { user_id: args.userId } : {}),
        },
      }),
      cache: "no-store",
    });

    const payload = (await response.json().catch(() => null)) as {
      url?: string;
      detail?: unknown;
    } | null;

    if (!response.ok || !payload?.url) {
      return {
        ok: false,
        status: 502,
        code: "upstream_error",
        message: `Polar checkout request failed (HTTP ${response.status}).`,
      };
    }

    return { ok: true, url: payload.url };
  } catch {
    return {
      ok: false,
      status: 502,
      code: "upstream_error",
      message: "Could not reach Polar. Check your network and POLAR_API_BASE.",
    };
  }
}
