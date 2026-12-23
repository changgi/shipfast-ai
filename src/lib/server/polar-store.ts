import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  CreditGrant,
  PolarGrantStore,
  SubscriptionUpsert,
} from "./polar-grants";

const UNIQUE_VIOLATION = "23505";

type PostgrestErrorLike = { code?: string; message?: string } | null;

function isUniqueViolation(error: PostgrestErrorLike): boolean {
  return error?.code === UNIQUE_VIOLATION;
}

/**
 * Supabase (service-role) implementation of the Polar grant store.
 * Uses polar_events.event_id as the idempotency key and
 * credit_ledger (user_id, ref) unique index as a second guard.
 */
export function createSupabasePolarStore(
  supabase: SupabaseClient,
): PolarGrantStore {
  return {
    async claimEvent(eventId, type) {
      const { error } = await supabase
        .from("polar_events")
        .insert({ event_id: eventId, type });
      if (isUniqueViolation(error)) return false;
      if (error) throw new Error(`polar_events insert failed: ${error.code ?? "unknown"}`);
      return true;
    },

    async markEventProcessed(eventId, at = new Date()) {
      const { error } = await supabase
        .from("polar_events")
        .update({ processed_at: at.toISOString() })
        .eq("event_id", eventId);
      if (error) throw new Error(`polar_events update failed: ${error.code ?? "unknown"}`);
    },

    async findUserIdByEmail(email) {
      const { data, error } = await supabase
        .from("profiles")
        .select("id")
        .ilike("email", email)
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(`profiles lookup failed: ${error.code ?? "unknown"}`);
      return (data as { id?: string } | null)?.id ?? null;
    },

    async grantCredits(grant: CreditGrant) {
      const { error } = await supabase.from("credit_ledger").insert({
        user_id: grant.userId,
        amount: grant.amount,
        reason: grant.reason,
        ref: grant.ref,
      });
      if (isUniqueViolation(error)) return "duplicate";
      if (error) throw new Error(`credit_ledger insert failed: ${error.code ?? "unknown"}`);
      return "granted";
    },

    async upsertSubscription(subscription: SubscriptionUpsert) {
      const { error } = await supabase.from("subscriptions").upsert(
        {
          user_id: subscription.userId,
          polar_customer_id: subscription.polarCustomerId,
          polar_subscription_id: subscription.polarSubscriptionId,
          plan: subscription.plan,
          status: subscription.status,
          current_period_end: subscription.currentPeriodEnd,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "polar_subscription_id" },
      );
      if (error) throw new Error(`subscriptions upsert failed: ${error.code ?? "unknown"}`);
    },
  };
}
