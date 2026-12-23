import type { PlanId } from "@/lib/plans";
import { PLAN_IDS } from "@/lib/plans";

/* -------------------------------------------------------------------------- */
/* Plan → credits                                                              */
/* -------------------------------------------------------------------------- */

/** Credits granted per paid plan (EARLY 500 · STARTER 1,000 · PRO 2,500). */
export const PLAN_CREDITS: Record<PlanId, number> = {
  early: 500,
  starter: 1_000,
  pro: 2_500,
};

/** Webhook event types that grant credits. */
export const GRANT_EVENT_TYPES = [
  "order.paid",
  "subscription.created",
  "subscription.active",
] as const;

/** Subscription events that only update stored subscription state. */
export const SUBSCRIPTION_STATE_TYPES = [
  "subscription.updated",
  "subscription.canceled",
  "subscription.revoked",
  "subscription.past_due",
] as const;

export type PolarProductEnv = Partial<
  Record<"POLAR_PRODUCT_ID_EARLY" | "POLAR_PRODUCT_ID_STARTER" | "POLAR_PRODUCT_ID_PRO", string>
>;

const PRODUCT_ENV_BY_PLAN: Record<PlanId, keyof PolarProductEnv> = {
  early: "POLAR_PRODUCT_ID_EARLY",
  starter: "POLAR_PRODUCT_ID_STARTER",
  pro: "POLAR_PRODUCT_ID_PRO",
};

/** Map a Polar product id to one of our plans. Unknown ids return null. */
export function planForProductId(
  productId: string | null | undefined,
  env: PolarProductEnv = process.env as PolarProductEnv,
): PlanId | null {
  if (!productId) return null;
  for (const plan of PLAN_IDS) {
    const configured = env[PRODUCT_ENV_BY_PLAN[plan]];
    if (configured && configured === productId) return plan;
  }
  return null;
}

/** Product id configured for a plan (used by tests and diagnostics). */
export function productIdForPlan(
  plan: PlanId,
  env: PolarProductEnv = process.env as PolarProductEnv,
): string | null {
  return env[PRODUCT_ENV_BY_PLAN[plan]] ?? null;
}

/* -------------------------------------------------------------------------- */
/* Event payload helpers (Polar.sh / Standard Webhooks)                        */
/* -------------------------------------------------------------------------- */

export type PolarEventData = Record<string, unknown>;

export type PolarEventEnvelope = {
  id?: string;
  type?: string;
  data?: PolarEventData;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

/** Product ids can appear as product_id, product.id, or items[].product_id. */
export function extractProductIds(data: PolarEventData): string[] {
  const ids: string[] = [];
  const product = data.product;
  const productObject = asRecord(product);

  for (const candidate of [
    asString(data.product_id),
    typeof product === "string" ? product : null,
    productObject ? asString(productObject.id) : null,
  ]) {
    if (candidate && !ids.includes(candidate)) ids.push(candidate);
  }

  if (Array.isArray(data.items)) {
    for (const item of data.items) {
      const itemRecord = asRecord(item);
      const candidate =
        (itemRecord ? asString(itemRecord.product_id) : null) ??
        (asRecord(itemRecord?.product)
          ? asString((itemRecord?.product as Record<string, unknown>).id)
          : null);
      if (candidate && !ids.includes(candidate)) ids.push(candidate);
    }
  }

  return ids;
}

export function extractPlan(
  data: PolarEventData,
  env: PolarProductEnv = process.env as PolarProductEnv,
): PlanId | null {
  // 1. Product id mapping is the source of truth (env POLAR_PRODUCT_ID_*).
  for (const productId of extractProductIds(data)) {
    const plan = planForProductId(productId, env);
    if (plan) return plan;
  }

  // 2. Fallback: checkout metadata { plan: "early" | "starter" | "pro" }.
  const metadata = asRecord(data.metadata);
  const rawPlan = asString(metadata?.plan)?.toLowerCase();
  if (rawPlan && (PLAN_IDS as readonly string[]).includes(rawPlan)) {
    return rawPlan as PlanId;
  }

  return null;
}

export type PolarCustomer = {
  id: string | null;
  email: string | null;
  externalId: string | null;
};

export function extractCustomer(data: PolarEventData): PolarCustomer {
  const customer = asRecord(data.customer);
  return {
    id: asString(customer?.id) ?? asString(data.customer_id),
    email:
      asString(customer?.email) ??
      asString(data.customer_email) ??
      asString(asRecord(data.user)?.email),
    externalId:
      asString(customer?.external_id) ??
      asString(data.external_id) ??
      asString(asRecord(data.metadata)?.user_id),
  };
}

function extractSubscriptionId(data: PolarEventData): string | null {
  return asString(data.id) ?? asString(data.subscription_id);
}

/* -------------------------------------------------------------------------- */
/* Store contract + handler                                                    */
/* -------------------------------------------------------------------------- */

export type CreditGrant = {
  userId: string;
  amount: number;
  reason: string;
  ref: string;
};

export type SubscriptionUpsert = {
  userId: string;
  polarCustomerId: string | null;
  polarSubscriptionId: string;
  plan: PlanId;
  status: string;
  currentPeriodEnd: string | null;
};

/**
 * Minimal storage contract the handler needs. The Supabase implementation is
 * in `polar-store.ts`; unit tests use an in-memory mock.
 */
export type PolarGrantStore = {
  /** Insert event_id into polar_events. Returns false if it already exists. */
  claimEvent(eventId: string, type: string): Promise<boolean>;
  markEventProcessed(eventId: string, at?: Date): Promise<void>;
  findUserIdByEmail(email: string): Promise<string | null>;
  /** Idempotent on (userId, ref): returns "duplicate" when the ref exists. */
  grantCredits(grant: CreditGrant): Promise<"granted" | "duplicate">;
  upsertSubscription(subscription: SubscriptionUpsert): Promise<void>;
};

export type PolarHandleStatus =
  | "processed"
  | "duplicate_event"
  | "ignored"
  | "unmapped_user";

export type PolarHandleResult = {
  eventId: string;
  type: string;
  status: PolarHandleStatus;
  plan: PlanId | null;
  credits: number;
  granted: boolean;
  subscriptionUpdated: boolean;
  message: string;
};

function planCredits(plan: PlanId): number {
  return PLAN_CREDITS[plan];
}

function normalizeIso(value: unknown): string | null {
  const raw = asString(value);
  if (!raw) return null;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

async function resolveUserId(
  data: PolarEventData,
  store: PolarGrantStore,
): Promise<string | null> {
  const customer = extractCustomer(data);
  // Checkout metadata user_id wins; then customer.external_id; then email.
  if (customer.externalId) return customer.externalId;
  if (customer.email) return store.findUserIdByEmail(customer.email);
  return null;
}

/**
 * Process a verified Polar webhook event exactly once.
 *
 * - `order.paid`            → grant plan credits (EARLY 500 / STARTER 1,000 / PRO 2,500)
 * - `subscription.created`  → upsert subscription + grant plan credits
 * - `subscription.active`   → upsert subscription + grant plan credits
 * - `subscription.updated`  → upsert subscription, no credits
 * - `subscription.canceled` → mark subscription canceled, no credits
 *
 * Duplicate event ids (same webhook-id) are skipped without touching credits.
 * Unknown product ids are acknowledged and ignored (no credits granted).
 */
export async function handlePolarEvent(input: {
  eventId: string;
  event: PolarEventEnvelope;
  store: PolarGrantStore;
  env?: PolarProductEnv;
  now?: Date;
}): Promise<PolarHandleResult> {
  const { eventId, event, store } = input;
  const env = input.env ?? (process.env as PolarProductEnv);
  const type = event.type ?? "unknown";
  const data = asRecord(event.data) ?? {};

  const base: PolarHandleResult = {
    eventId,
    type,
    status: "ignored",
    plan: null,
    credits: 0,
    granted: false,
    subscriptionUpdated: false,
    message: "",
  };

  const isGrantType = (GRANT_EVENT_TYPES as readonly string[]).includes(type);
  const isSubStateType = (SUBSCRIPTION_STATE_TYPES as readonly string[]).includes(
    type,
  );
  if (!isGrantType && !isSubStateType) {
    return { ...base, message: `Unhandled event type ${type}.` };
  }

  // Idempotency gate: polar_events.event_id is the primary key.
  const claimed = await store.claimEvent(eventId, type);
  if (!claimed) {
    return {
      ...base,
      status: "duplicate_event",
      message: "Event already processed; skipped.",
    };
  }

  const plan = extractPlan(data, env);

  if (!plan) {
    await store.markEventProcessed(eventId, input.now);
    return {
      ...base,
      status: "ignored",
      message: "Unknown product id; no credits granted.",
    };
  }

  const userId = await resolveUserId(data, store);
  if (!userId) {
    await store.markEventProcessed(eventId, input.now);
    return {
      ...base,
      status: "unmapped_user",
      plan,
      message: "No matching user for this event; no credits granted.",
    };
  }

  const customer = extractCustomer(data);
  let subscriptionUpdated = false;

  if (isGrantType) {
    const amount = planCredits(plan);
    const isOrder = type === "order.paid";
    const orderId = asString(data.id);
    const subscriptionId = extractSubscriptionId(data);
    const periodEnd = normalizeIso(data.current_period_end);
    const ref = isOrder
      ? `polar:order:${orderId ?? eventId}`
      : `polar:sub:${subscriptionId ?? eventId}:${periodEnd ?? "initial"}`;
    const reason = isOrder ? `polar_order:${plan}` : `polar_subscription:${plan}`;

    if (!isOrder && subscriptionId) {
      await store.upsertSubscription({
        userId,
        polarCustomerId: customer.id,
        polarSubscriptionId: subscriptionId,
        plan,
        status: type === "subscription.active" ? "active" : "created",
        currentPeriodEnd: periodEnd,
      });
      subscriptionUpdated = true;
    }

    const grantResult = await store.grantCredits({
      userId,
      amount,
      reason,
      ref,
    });

    await store.markEventProcessed(eventId, input.now);

    return {
      ...base,
      status: "processed",
      plan,
      credits: amount,
      granted: grantResult === "granted",
      subscriptionUpdated,
      message:
        grantResult === "granted"
          ? `Granted ${amount} credits (${plan}).`
          : "Ledger ref already existed; grant skipped.",
    };
  }

  // Subscription state-only events (updated / canceled / past_due / revoked).
  const subscriptionId = extractSubscriptionId(data);
  if (subscriptionId && type !== "subscription.updated") {
    const status =
      type === "subscription.canceled"
        ? "canceled"
        : type === "subscription.revoked"
          ? "revoked"
          : type === "subscription.past_due"
            ? "past_due"
            : "updated";
    await store.upsertSubscription({
      userId,
      polarCustomerId: customer.id,
      polarSubscriptionId: subscriptionId,
      plan,
      status,
      currentPeriodEnd: normalizeIso(data.current_period_end),
    });
    subscriptionUpdated = true;
  } else if (subscriptionId) {
    await store.upsertSubscription({
      userId,
      polarCustomerId: customer.id,
      polarSubscriptionId: subscriptionId,
      plan,
      status: asString(data.status) ?? "active",
      currentPeriodEnd: normalizeIso(data.current_period_end),
    });
    subscriptionUpdated = true;
  }

  await store.markEventProcessed(eventId, input.now);

  return {
    ...base,
    status: "processed",
    plan,
    subscriptionUpdated,
    message: "Subscription state updated.",
  };
}
