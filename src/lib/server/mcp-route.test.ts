import { afterEach, describe, expect, it, vi } from "vitest";
import { getSupabaseServerClient } from "@/lib/server/supabase";
import { createFakeSupabase } from "./test-fakes";

vi.mock("@/lib/server/supabase", () => ({
  getSupabaseServerClient: vi.fn(),
}));

const mockSupabase = vi.mocked(getSupabaseServerClient);

import { DELETE, GET, POST } from "@/app/api/mcp/route";

function postRequest(body: unknown) {
  return new Request("http://localhost/api/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("MCP /api/mcp", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("GET lists the caller's servers", async () => {
    const fake = createFakeSupabase({
      mcp_servers: [
        { id: "s1", user_id: "user-1", name: "docs", url: "https://93.184.216.34/mcp", transport: "http", enabled: true, created_at: "2026-12-20T00:00:00.000Z" },
        { id: "s2", user_id: "other", name: "other", url: "https://93.184.216.34/mcp", transport: "http", enabled: true, created_at: "2026-12-20T00:00:00.000Z" },
      ],
    });
    mockSupabase.mockResolvedValue(fake.client);

    const response = await GET();
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.servers.map((server: { id: string }) => server.id)).toEqual(["s1"]);
  });

  it("POST rejects localhost / private URLs with 400 invalid_url", async () => {
    const fake = createFakeSupabase();
    mockSupabase.mockResolvedValue(fake.client);

    const localhost = await POST(postRequest({ name: "local", url: "http://localhost:3000/mcp" }));
    expect(localhost.status).toBe(400);
    const localhostBody = await localhost.json();
    expect(localhostBody.error.code).toBe("invalid_url");
    expect(localhostBody.error.reason).toBe("blocked_host");

    const privateIp = await POST(postRequest({ name: "internal", url: "http://10.0.0.5/mcp" }));
    expect(privateIp.status).toBe(400);
    expect((await privateIp.json()).error.reason).toBe("blocked_ip");

    expect(fake.tables.mcp_servers).toHaveLength(0);
  });

  it("POST validates the body", async () => {
    const fake = createFakeSupabase();
    mockSupabase.mockResolvedValue(fake.client);

    const response = await POST(postRequest({ name: "", url: "https://93.184.216.34/mcp" }));
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("invalid_body");
  });

  it("POST stores a public server and returns 201", async () => {
    const fake = createFakeSupabase();
    mockSupabase.mockResolvedValue(fake.client);

    const response = await POST(
      postRequest({ name: "docs", url: "https://93.184.216.34/mcp", transport: "sse" }),
    );
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(body.server).toMatchObject({
      name: "docs",
      url: "https://93.184.216.34/mcp",
      transport: "sse",
      enabled: true,
    });
    expect(fake.tables.mcp_servers[0].user_id).toBe("user-1");
  });

  it("DELETE requires a uuid and removes the caller's server", async () => {
    const fake = createFakeSupabase({
      mcp_servers: [
        { id: "11111111-1111-4111-8111-111111111111", user_id: "user-1", name: "docs", url: "https://93.184.216.34/mcp", transport: "http", enabled: true },
        { id: "22222222-2222-4222-8222-222222222222", user_id: "other", name: "other", url: "https://93.184.216.34/mcp", transport: "http", enabled: true },
      ],
    });
    mockSupabase.mockResolvedValue(fake.client);

    const bad = await DELETE(new Request("http://localhost/api/mcp?id=nope", { method: "DELETE" }));
    expect(bad.status).toBe(400);
    expect((await bad.json()).error.code).toBe("invalid_query");

    const ok = await DELETE(
      new Request("http://localhost/api/mcp?id=11111111-1111-4111-8111-111111111111", {
        method: "DELETE",
      }),
    );
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ ok: true, id: "11111111-1111-4111-8111-111111111111" });
    expect(fake.tables.mcp_servers.map((row) => row.id)).toEqual([
      "22222222-2222-4222-8222-222222222222",
    ]);
  });

  it("returns 401 without a session", async () => {
    mockSupabase.mockResolvedValue(createFakeSupabase({}, null).client);
    const response = await GET();
    expect(response.status).toBe(401);
  });
});
