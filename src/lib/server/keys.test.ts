import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSupabaseServerClient } from "@/lib/server/supabase";
import { createFakeSupabase } from "./test-fakes";

vi.mock("@/lib/server/supabase", () => ({
  getSupabaseServerClient: vi.fn(),
}));

const mockSupabase = vi.mocked(getSupabaseServerClient);

import { DELETE, GET, POST } from "@/app/api/keys/route";

const ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
const OPENAI_KEY = "sk-proj-abcdefghijklmnopqrstuvwxyz0123456789";
const ANTHROPIC_KEY = "sk-ant-api03-abcdefghijklmnopqrstuvwxyz9876543210";

function postRequest(body: unknown) {
  return new Request("http://localhost/api/keys", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function deleteRequest(query: string) {
  return new Request(`http://localhost/api/keys${query}`, { method: "DELETE" });
}

describe("BYOK /api/keys", () => {
  const originalKey = process.env.BYOK_ENCRYPTION_KEY;

  beforeEach(() => {
    process.env.BYOK_ENCRYPTION_KEY = ENCRYPTION_KEY;
  });

  afterEach(() => {
    if (originalKey === undefined) delete process.env.BYOK_ENCRYPTION_KEY;
    else process.env.BYOK_ENCRYPTION_KEY = originalKey;
    vi.clearAllMocks();
  });

  it("GET returns only provider, last4 and created_at — never ciphertext", async () => {
    const fake = createFakeSupabase({
      api_keys: [
        {
          user_id: "user-1",
          provider: "openai",
          ciphertext: "secret-ciphertext",
          iv: "secret-iv",
          tag: "secret-tag",
          last4: "6789",
          created_at: "2026-12-20T00:00:00.000Z",
        },
        {
          user_id: "other-user",
          provider: "anthropic",
          ciphertext: "x",
          iv: "y",
          tag: "z",
          last4: "0000",
          created_at: "2026-12-19T00:00:00.000Z",
        },
      ],
    });
    mockSupabase.mockResolvedValue(fake.client);

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.keys).toEqual([
      { provider: "openai", last4: "6789", created_at: "2026-12-20T00:00:00.000Z" },
    ]);
    expect(Object.keys(body.keys[0]).sort()).toEqual(["created_at", "last4", "provider"]);
    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain("secret-ciphertext");
    expect(serialized).not.toContain("secret-iv");
    expect(serialized).not.toContain("secret-tag");
    expect(serialized).not.toContain("other-user");
  });

  it("GET returns 401 without a session", async () => {
    const fake = createFakeSupabase({}, null);
    mockSupabase.mockResolvedValue(fake.client);

    const response = await GET();
    expect(response.status).toBe(401);
    expect((await response.json()).error.code).toBe("unauthenticated");
  });

  it("GET returns 503 when Supabase is not configured", async () => {
    mockSupabase.mockResolvedValue(null);
    const response = await GET();
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe("supabase_not_configured");
  });

  it("POST encrypts the key, upserts it and returns only the masked summary", async () => {
    const fake = createFakeSupabase();
    mockSupabase.mockResolvedValue(fake.client);

    const response = await POST(postRequest({ provider: "openai", apiKey: OPENAI_KEY }));
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.key.provider).toBe("openai");
    expect(body.key.last4).toBe("6789");
    expect(typeof body.key.created_at).toBe("string");

    const row = fake.tables.api_keys[0];
    expect(row.user_id).toBe("user-1");
    expect(row.provider).toBe("openai");
    expect(row.last4).toBe("6789");
    expect(row.ciphertext).not.toBe(OPENAI_KEY);
    expect(String(row.ciphertext)).not.toContain(OPENAI_KEY);
    expect(row.ciphertext).not.toContain("sk-proj");
    expect(typeof row.iv).toBe("string");
    expect(typeof row.tag).toBe("string");
    expect(row.plaintext).toBeUndefined();

    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain(OPENAI_KEY);
    expect(serialized).not.toContain("ciphertext");
  });

  it("POST rotates an existing key for the same provider (upsert, one row)", async () => {
    const fake = createFakeSupabase();
    mockSupabase.mockResolvedValue(fake.client);

    await POST(postRequest({ provider: "anthropic", apiKey: ANTHROPIC_KEY }));
    const firstCipher = fake.tables.api_keys[0].ciphertext;
    const rotated = `${ANTHROPIC_KEY}-rotated`;
    const second = await POST(postRequest({ provider: "anthropic", apiKey: rotated }));

    expect(second.status).toBe(201);
    expect(fake.tables.api_keys).toHaveLength(1);
    expect(fake.tables.api_keys[0].last4).toBe("ated");
    expect(fake.tables.api_keys[0].ciphertext).not.toBe(firstCipher);
  });

  it("POST rejects invalid provider and short keys with 400", async () => {
    const fake = createFakeSupabase();
    mockSupabase.mockResolvedValue(fake.client);

    const badProvider = await POST(postRequest({ provider: "gemini", apiKey: OPENAI_KEY }));
    expect(badProvider.status).toBe(400);
    expect((await badProvider.json()).error.code).toBe("invalid_body");

    const shortKey = await POST(postRequest({ provider: "openai", apiKey: "sk-short" }));
    expect(shortKey.status).toBe(400);

    const whitespace = await POST(
      postRequest({ provider: "openai", apiKey: "sk-proj-abcdefghijklmno p qrstuvwxyz" }),
    );
    expect(whitespace.status).toBe(400);
    expect(fake.tables.api_keys).toHaveLength(0);
  });

  it("POST fails with 503 when BYOK_ENCRYPTION_KEY is missing", async () => {
    delete process.env.BYOK_ENCRYPTION_KEY;
    const fake = createFakeSupabase();
    mockSupabase.mockResolvedValue(fake.client);

    const response = await POST(postRequest({ provider: "openai", apiKey: OPENAI_KEY }));
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe("byok_not_configured");
    expect(fake.tables.api_keys).toHaveLength(0);
  });

  it("POST returns 400 on invalid JSON", async () => {
    const fake = createFakeSupabase();
    mockSupabase.mockResolvedValue(fake.client);

    const response = await POST(
      new Request("http://localhost/api/keys", { method: "POST", body: "{nope" }),
    );
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("invalid_json");
  });

  it("DELETE removes only the caller's key for that provider", async () => {
    const fake = createFakeSupabase({
      api_keys: [
        { user_id: "user-1", provider: "openai", ciphertext: "a", iv: "b", tag: "c", last4: "1111" },
        { user_id: "user-1", provider: "anthropic", ciphertext: "d", iv: "e", tag: "f", last4: "2222" },
        { user_id: "user-2", provider: "openai", ciphertext: "g", iv: "h", tag: "i", last4: "3333" },
      ],
    });
    mockSupabase.mockResolvedValue(fake.client);

    const response = await DELETE(deleteRequest("?provider=openai"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, provider: "openai" });

    const remaining = fake.tables.api_keys.map((row) => `${row.user_id}:${row.provider}`);
    expect(remaining).toEqual(["user-1:anthropic", "user-2:openai"]);
  });

  it("DELETE rejects a missing or unknown provider", async () => {
    const fake = createFakeSupabase();
    mockSupabase.mockResolvedValue(fake.client);

    const missing = await DELETE(deleteRequest(""));
    expect(missing.status).toBe(400);
    expect((await missing.json()).error.code).toBe("invalid_query");

    const unknown = await DELETE(deleteRequest("?provider=gemini"));
    expect(unknown.status).toBe(400);
  });
});
