import { describe, expect, it } from "vitest";
import {
  PLAN_CREDITS,
  extractPlan,
  handlePolarEvent,
  planForProductId,
  type PolarGrantStore,
} from "./polar-grants";
import { signPolarWebhook, verifyPolarWebhook } from "./polar";

const ENV = {
  POLAR_PRODUCT_ID_EARLY: "prod_early_49",
  POLAR_PRODUCT_ID_STARTER: "prod_starter_99",
  POLAR_PRODUCT_ID_PRO: "prod_pro_199",
};

function createMockStore(options: { usersByEmail?: Record<string, string> } = {}) {
  const events = new Set<string>();
  const ledger: { userId: string; amount: number; reason: string; ref: string }[] = [];
  const subscriptions: {
    userId: string;
    polarCustomerId: string | null;
    polarSubscriptionId: string;
    plan: string;
    status: string;
    currentPeriodEnd: string | null;
  }[] = [];
  const processed = new Set<string>();

  const store: PolarGrantStore = {
    async claimEvent(eventId) {
      if (events.has(eventId)) return false;
      events.add(eventId);
      return true;
    },
    async markEventProcessed(eventId) {
      processed.add(eventId);
    },
    async findUserIdByEmail(email) {
      return options.usersByEmail?.[email.toLowerCase()] ?? null;
    },
    async grantCredits(grant) {
      if (ledger.some((row) => row.userId === grant.userId && row.ref === grant.ref)) {
        return "duplicate";
      }
      ledger.push(grant);
      return "granted";
    },
    async upsertSubscription(subscription) {
      const index = subscriptions.findIndex(
        (row) => row.polarSubscriptionId === subscription.polarSubscriptionId,
      );
      if (index >= 0) subscriptions[index] = subscription;
      else subscriptions.push(subscription);
    },
  };

  return { store, events, ledger, subscriptions, processed };
}

describe("plan mapping", () => {
  it("maps each POLAR_PRODUCT_ID env to its plan", () => {
    expect(planForProductId("prod_early_49", ENV)).toBe("early");
    expect(planForProductId("prod_starter_99", ENV)).toBe("starter");
    expect(planForProductId("prod_pro_199", ENV)).toBe("pro");
    expect(planForProductId("prod_unknown", ENV)).toBeNull();
    expect(planForProductId(null, ENV)).toBeNull();
  });

  it("has the exact credit amounts from the brief", () => {
    expect(PLAN_CREDITS).toEqual({ early: 500, starter: 1_000, pro: 2_500 });
  });

  it("extracts plan from product_id, product.id or items[]", () => {
    expect(extractPlan({ product_id: "prod_starter_99" }, ENV)).toBe("starter");
    expect(extractPlan({ product: { id: "prod_pro_199" } }, ENV)).toBe("pro");
    expect(
      extractPlan({ items: [{ product_id: "prod_early_49" }] }, ENV),
    ).toBe("early");
    expect(extractPlan({ metadata: { plan: "pro" } }, ENV)).toBe("pro");
    expect(extractPlan({ product_id: "nope" }, ENV)).toBeNull();
  });
});

describe("handlePolarEvent", () => {
  it("order.paid grants EARLY 500 credits once and marks the event processed", async () => {
    const mock = createMockStore();
    const result = await handlePolarEvent({
      eventId: "msg_1",
      env: ENV,
      store: mock.store,
      event: {
        type: "order.paid",
        data: {
          id: "ord_1",
          product_id: "prod_early_49",
          customer: { id: "cus_1", email: "buyer@example.com", external_id: "user-1" },
        },
      },
    });

    expect(result.status).toBe("processed");
    expect(result.plan).toBe("early");
    expect(result.credits).toBe(500);
    expect(result.granted).toBe(true);
    expect(mock.ledger).toHaveLength(1);
    expect(mock.ledger[0]).toMatchObject({
      userId: "user-1",
      amount: 500,
      ref: "polar:order:ord_1",
    });
    expect(mock.processed.has("msg_1")).toBe(true);
  });

  it("maps STARTER → 1,000 and PRO → 2,500", async () => {
    const mock = createMockStore();
    const starter = await handlePolarEvent({
      eventId: "msg_s",
      env: ENV,
      store: mock.store,
      event: {
        type: "order.paid",
        data: { id: "ord_s", product_id: "prod_starter_99", customer: { external_id: "u1" } },
      },
    });
    const pro = await handlePolarEvent({
      eventId: "msg_p",
      env: ENV,
      store: mock.store,
      event: {
        type: "order.paid",
        data: { id: "ord_p", product_id: "prod_pro_199", customer: { external_id: "u1" } },
      },
    });
    expect(starter.credits).toBe(1_000);
    expect(pro.credits).toBe(2_500);
    expect(mock.ledger.map((row) => row.amount)).toEqual([1_000, 2_500]);
  });

  it("ignores a duplicate event id (credits granted only once)", async () => {
    const mock = createMockStore();
    const event = {
      type: "order.paid",
      data: { id: "ord_dup", product_id: "prod_pro_199", customer: { external_id: "u1" } },
    };
    const first = await handlePolarEvent({
      eventId: "msg_dup",
      env: ENV,
      store: mock.store,
      event,
    });
    const second = await handlePolarEvent({
      eventId: "msg_dup",
      env: ENV,
      store: mock.store,
      event,
    });

    expect(first.status).toBe("processed");
    expect(first.granted).toBe(true);
    expect(second.status).toBe("duplicate_event");
    expect(second.granted).toBe(false);
    expect(mock.ledger).toHaveLength(1);
  });

  it("ignores an unknown product id without granting credits", async () => {
    const mock = createMockStore();
    const result = await handlePolarEvent({
      eventId: "msg_unknown",
      env: ENV,
      store: mock.store,
      event: {
        type: "order.paid",
        data: { id: "ord_x", product_id: "prod_not_ours", customer: { external_id: "u1" } },
      },
    });

    expect(result.status).toBe("ignored");
    expect(result.credits).toBe(0);
    expect(mock.ledger).toHaveLength(0);
    expect(mock.processed.has("msg_unknown")).toBe(true);
  });

  it("ignores unhandled event types without claiming them", async () => {
    const mock = createMockStore();
    const result = await handlePolarEvent({
      eventId: "msg_other",
      env: ENV,
      store: mock.store,
      event: { type: "customer.created", data: { id: "cus_1" } },
    });
    expect(result.status).toBe("ignored");
    expect(mock.events.size).toBe(0);
  });

  it("resolves the user by email when no user_id/external_id is present", async () => {
    const mock = createMockStore({
      usersByEmail: { "owner@example.com": "user-email-match" },
    });
    const result = await handlePolarEvent({
      eventId: "msg_email",
      env: ENV,
      store: mock.store,
      event: {
        type: "order.paid",
        data: {
          id: "ord_email",
          product_id: "prod_starter_99",
          customer: { email: "Owner@example.com" },
        },
      },
    });
    expect(result.status).toBe("processed");
    expect(mock.ledger[0].userId).toBe("user-email-match");
  });

  it("returns unmapped_user when neither metadata nor email matches", async () => {
    const mock = createMockStore();
    const result = await handlePolarEvent({
      eventId: "msg_nouser",
      env: ENV,
      store: mock.store,
      event: {
        type: "order.paid",
        data: { id: "ord_n", product_id: "prod_early_49", customer: { email: "ghost@example.com" } },
      },
    });
    expect(result.status).toBe("unmapped_user");
    expect(mock.ledger).toHaveLength(0);
  });

  it("subscription.created and subscription.active grant credits and upsert state", async () => {
    const mock = createMockStore();
    const created = await handlePolarEvent({
      eventId: "msg_sub_created",
      env: ENV,
      store: mock.store,
      event: {
        type: "subscription.created",
        data: {
          id: "sub_123",
          product_id: "prod_starter_99",
          customer_id: "cus_9",
          current_period_end: "2027-01-23T00:00:00.000Z",
          metadata: { user_id: "user-sub" },
        },
      },
    });
    expect(created.status).toBe("processed");
    expect(created.credits).toBe(1_000);
    expect(created.subscriptionUpdated).toBe(true);
    expect(mock.subscriptions).toHaveLength(1);
    expect(mock.subscriptions[0]).toMatchObject({
      userId: "user-sub",
      polarCustomerId: "cus_9",
      polarSubscriptionId: "sub_123",
      plan: "starter",
      status: "created",
      currentPeriodEnd: "2027-01-23T00:00:00.000Z",
    });

    const active = await handlePolarEvent({
      eventId: "msg_sub_active",
      env: ENV,
      store: mock.store,
      event: {
        type: "subscription.active",
        data: {
          id: "sub_123",
          product_id: "prod_starter_99",
          customer_id: "cus_9",
          current_period_end: "2027-01-23T00:00:00.000Z",
          metadata: { user_id: "user-sub" },
        },
      },
    });
    expect(active.status).toBe("processed");
    expect(active.subscriptionUpdated).toBe(true);
    // Same billing period → same ledger ref → second grant is skipped.
    expect(mock.subscriptions).toHaveLength(1);
    expect(mock.subscriptions[0].status).toBe("active");
    expect(mock.ledger).toHaveLength(1);
  });

  it("subscription.canceled updates status without granting credits", async () => {
    const mock = createMockStore();
    const result = await handlePolarEvent({
      eventId: "msg_cancel",
      env: ENV,
      store: mock.store,
      event: {
        type: "subscription.canceled",
        data: {
          id: "sub_123",
          product_id: "prod_starter_99",
          customer: { id: "cus_9", external_id: "user-sub" },
          status: "canceled",
        },
      },
    });
    expect(result.status).toBe("processed");
    expect(result.credits).toBe(0);
    expect(result.granted).toBe(false);
    expect(result.subscriptionUpdated).toBe(true);
    expect(mock.subscriptions[0].status).toBe("canceled");
    expect(mock.ledger).toHaveLength(0);
  });
});

describe("signature + grant flow together", () => {
  const secret = `whsec_${Buffer.from("webhook-secret").toString("base64")}`;
  const now = 1_800_000_000;

  it("verifies the signature and only then grants credits", async () => {
    const body = JSON.stringify({
      type: "order.paid",
      data: { id: "ord_sig", product_id: "prod_early_49", customer: { external_id: "u-sig" } },
    });
    const headers = { id: "msg_sig", timestamp: String(now) };
    const signature = signPolarWebhook(body, headers, secret);

    expect(verifyPolarWebhook(body, { ...headers, signature }, secret, { nowSeconds: now })).toBe(true);
    expect(verifyPolarWebhook(body, { ...headers, signature }, secret, { nowSeconds: now + 400 })).toBe(false);

    const mock = createMockStore();
    const result = await handlePolarEvent({
      eventId: headers.id,
      env: ENV,
      store: mock.store,
      event: JSON.parse(body),
    });
    expect(result.credits).toBe(500);
    expect(mock.ledger).toHaveLength(1);
  });
});
