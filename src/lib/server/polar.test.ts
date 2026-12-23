import { describe, expect, it } from "vitest";
import { signPolarWebhook, verifyPolarWebhook } from "./polar";

const secret = `whsec_${Buffer.from("test-webhook-secret").toString("base64")}`;
const body = JSON.stringify({ type: "order.paid", data: { id: "ord_123" } });
const now = 1_800_000_000;
const headers = {
  id: "msg_abc",
  timestamp: String(now),
  signature: signPolarWebhook(body, { id: "msg_abc", timestamp: String(now) }, secret),
};

describe("verifyPolarWebhook", () => {
  it("accepts a correctly signed, fresh payload", () => {
    expect(verifyPolarWebhook(body, headers, secret, { nowSeconds: now })).toBe(
      true,
    );
  });

  it("rejects a tampered body", () => {
    const tampered = body.replace("ord_123", "ord_999");
    expect(
      verifyPolarWebhook(tampered, headers, secret, { nowSeconds: now }),
    ).toBe(false);
  });

  it("rejects a signature made with another secret", () => {
    const otherSecret = `whsec_${Buffer.from("other-secret").toString("base64")}`;
    expect(
      verifyPolarWebhook(body, headers, otherSecret, { nowSeconds: now }),
    ).toBe(false);
  });

  it("rejects stale timestamps and missing headers", () => {
    expect(
      verifyPolarWebhook(body, headers, secret, { nowSeconds: now + 3600 }),
    ).toBe(false);
    expect(
      verifyPolarWebhook(
        body,
        { id: null, timestamp: headers.timestamp, signature: headers.signature },
        secret,
        { nowSeconds: now },
      ),
    ).toBe(false);
  });

  it("accepts space-separated signatures and a plain-text dev secret", () => {
    const plain = "local-dev-secret";
    const sig = signPolarWebhook(body, { id: "msg_1", timestamp: String(now) }, plain);
    expect(
      verifyPolarWebhook(
        body,
        { id: "msg_1", timestamp: String(now), signature: `v1,AAAA ${sig}` },
        plain,
        { nowSeconds: now },
      ),
    ).toBe(true);
  });
});
