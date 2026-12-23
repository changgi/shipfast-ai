import { describe, expect, it, vi } from "vitest";
import type { PolarHandleResult } from "./polar-grants";
import {
  RESEND_ENDPOINT,
  buildPurchaseReceiptEmail,
  buildWelcomeEmail,
  escapeHtml,
  isResendConfigured,
  maskEmail,
  maybeSendPurchaseReceipt,
  sendEmail,
  sendPurchaseReceipt,
  sendWelcomeEmailOnce,
} from "./email";
import { createFakeSupabase } from "./test-fakes";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Resend email", () => {
  it("detects whether RESEND_API_KEY is configured", () => {
    expect(isResendConfigured({})).toBe(false);
    expect(isResendConfigured({ RESEND_API_KEY: "  " })).toBe(false);
    expect(isResendConfigured({ RESEND_API_KEY: "re_123" })).toBe(true);
  });

  it("skips silently (logs only) when RESEND_API_KEY is missing", async () => {
    const fetchImpl = vi.fn();
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);

    const result = await sendEmail(
      { to: "person@example.com", subject: "Hi", html: "<p>hi</p>", text: "hi" },
      { env: {}, fetchImpl: fetchImpl as unknown as typeof fetch },
    );

    expect(result).toEqual({ status: "skipped", reason: "not_configured" });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(info).toHaveBeenCalledTimes(1);
    // PII is masked in logs.
    expect(info.mock.calls[0][0]).toContain("pe****@example.com");
    expect(info.mock.calls[0][0]).not.toContain("person@example.com");
    info.mockRestore();
  });

  it("posts to the Resend API with the bearer key and from address", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ id: "email_123" }));

    const result = await sendEmail(
      { to: "person@example.com", subject: "Welcome", html: "<p>hi</p>", text: "hi" },
      {
        env: { RESEND_API_KEY: "re_test_key", EMAIL_FROM: "ShipFast <hi@shipfast.test>" },
        fetchImpl: fetchImpl as unknown as typeof fetch,
      },
    );

    expect(result).toEqual({ status: "sent", id: "email_123" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(RESEND_ENDPOINT);
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer re_test_key");
    expect(JSON.parse(init.body as string)).toEqual({
      from: "ShipFast <hi@shipfast.test>",
      to: ["person@example.com"],
      subject: "Welcome",
      html: "<p>hi</p>",
      text: "hi",
    });
  });

  it("reports failures without throwing", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    const httpFail = await sendEmail(
      { to: "a@example.com", subject: "s", html: "h", text: "t" },
      {
        env: { RESEND_API_KEY: "re_test" },
        fetchImpl: (async () => jsonResponse({ message: "bad" }, 422)) as unknown as typeof fetch,
      },
    );
    expect(httpFail).toEqual({ status: "failed", reason: "http_422" });

    const networkFail = await sendEmail(
      { to: "a@example.com", subject: "s", html: "h", text: "t" },
      {
        env: { RESEND_API_KEY: "re_test" },
        fetchImpl: (async () => {
          throw new Error("ECONNRESET");
        }) as unknown as typeof fetch,
      },
    );
    expect(networkFail).toEqual({ status: "failed", reason: "network_error" });
    warn.mockRestore();
  });

  it("escapes HTML and masks email addresses", () => {
    expect(escapeHtml('<script>"x"&</script>')).toBe(
      "&lt;script&gt;&quot;x&quot;&amp;&lt;/script&gt;",
    );
    expect(maskEmail("person@example.com")).toBe("pe****@example.com");
    expect(maskEmail("no-domain")).toBe("***");
  });

  it("builds the welcome email with an escaped name", () => {
    const message = buildWelcomeEmail({ to: "new@example.com", name: "<b>Kim</b>" });
    expect(message.to).toBe("new@example.com");
    expect(message.subject).toBe("Welcome to ShipFast AI");
    expect(message.html).toContain("&lt;b&gt;Kim&lt;/b&gt;");
    expect(message.html).not.toContain("<b>Kim</b>");
    expect(message.text).toContain("Hi <b>Kim</b>,");

    const anonymous = buildWelcomeEmail({ to: "new@example.com" });
    expect(anonymous.text).toContain("Hi there,");
  });

  it("builds the purchase receipt with plan name, formatted credits and order id", () => {
    const message = buildPurchaseReceiptEmail({
      to: "buyer@example.com",
      plan: "starter",
      credits: 1000,
      orderId: "ord_42",
    });
    expect(message.subject).toBe("Your ShipFast AI receipt — STARTER");
    expect(message.text).toContain("Credits added: 1,000");
    expect(message.text).toContain("Order: ord_42");
    expect(message.html).toContain("STARTER");
    expect(message.html).toContain("1,000");
    expect(message.html).toContain("ord_42");

    const noOrder = buildPurchaseReceiptEmail({ to: "b@example.com", plan: "pro", credits: 2500 });
    expect(noOrder.text).not.toContain("Order:");
  });
});

describe("sendWelcomeEmailOnce", () => {
  it("sends on the first sign-in and stamps profiles.welcomed_at", async () => {
    const fake = createFakeSupabase({
      profiles: [{ id: "user-1", email: "u1@example.com", welcomed_at: null }],
    });
    const fetchImpl = vi.fn(async () => jsonResponse({ id: "email_welcome" }));

    const result = await sendWelcomeEmailOnce({
      supabase: fake.client,
      userId: "user-1",
      to: "u1@example.com",
      name: "Changgi",
      env: { RESEND_API_KEY: "re_test", EMAIL_FROM: "hi@shipfast.test" },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(result).toEqual({ status: "sent", id: "email_welcome" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fake.tables.profiles[0].welcomed_at).toBeTypeOf("string");

    // Second sign-in: skipped, no second email.
    const second = await sendWelcomeEmailOnce({
      supabase: fake.client,
      userId: "user-1",
      to: "u1@example.com",
      env: { RESEND_API_KEY: "re_test" },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(second).toEqual({ status: "skipped", reason: "already_welcomed" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("does not stamp welcomed_at when Resend is not configured", async () => {
    const fake = createFakeSupabase({
      profiles: [{ id: "user-1", email: "u1@example.com", welcomed_at: null }],
    });
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);

    const result = await sendWelcomeEmailOnce({
      supabase: fake.client,
      userId: "user-1",
      to: "u1@example.com",
      env: {},
    });

    expect(result).toEqual({ status: "skipped", reason: "not_configured" });
    expect(fake.tables.profiles[0].welcomed_at).toBeNull();
    info.mockRestore();
  });
});

describe("maybeSendPurchaseReceipt", () => {
  const baseResult: PolarHandleResult = {
    eventId: "wh_1",
    type: "order.paid",
    status: "processed",
    plan: "early",
    credits: 500,
    granted: true,
    subscriptionUpdated: false,
    message: "Granted 500 credits (early).",
  };

  it("emails the buyer after a granted order.paid event", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ id: "email_receipt" }));
    const result = await maybeSendPurchaseReceipt({
      event: {
        type: "order.paid",
        data: { id: "ord_99", customer: { email: "buyer@example.com" } },
      },
      result: baseResult,
      env: { RESEND_API_KEY: "re_test", EMAIL_FROM: "hi@shipfast.test" },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(result).toEqual({ status: "sent", id: "email_receipt" });
    const body = JSON.parse(
      (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body as string,
    );
    expect(body.to).toEqual(["buyer@example.com"]);
    expect(body.subject).toContain("EARLY");
  });

  it("skips non-order events, duplicates and ungranted orders", async () => {
    const fetchImpl = vi.fn();
    const opts = {
      env: { RESEND_API_KEY: "re_test" },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    };

    await expect(
      maybeSendPurchaseReceipt({
        event: { type: "subscription.created", data: { customer: { email: "b@example.com" } } },
        result: baseResult,
        ...opts,
      }),
    ).resolves.toEqual({ status: "skipped", reason: "not_a_granted_order" });

    await expect(
      maybeSendPurchaseReceipt({
        event: { type: "order.paid", data: { customer: { email: "b@example.com" } } },
        result: { ...baseResult, granted: false },
        ...opts,
      }),
    ).resolves.toEqual({ status: "skipped", reason: "not_a_granted_order" });

    await expect(
      maybeSendPurchaseReceipt({
        event: { type: "order.paid", data: { customer: { email: "b@example.com" } } },
        result: { ...baseResult, status: "duplicate_event" },
        ...opts,
      }),
    ).resolves.toEqual({ status: "skipped", reason: "not_a_granted_order" });

    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("skips when the event carries no customer email", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const fetchImpl = vi.fn();

    const result = await maybeSendPurchaseReceipt({
      event: { type: "order.paid", data: { id: "ord_1" } },
      result: baseResult,
      env: { RESEND_API_KEY: "re_test" },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(result).toEqual({ status: "skipped", reason: "no_recipient" });
    expect(fetchImpl).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("sendPurchaseReceipt wraps the template", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ id: "x" }));
    const result = await sendPurchaseReceipt({
      to: "buyer@example.com",
      plan: "pro",
      credits: 2_500,
      orderId: "ord_7",
      env: { RESEND_API_KEY: "re_test" },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result.status).toBe("sent");
  });
});
