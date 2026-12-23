import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getUser = vi.fn();

vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn(() => ({
    auth: { getUser },
  })),
}));

import { config, proxy } from "@/proxy";

describe("proxy (Next 16, formerly middleware)", () => {
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  beforeEach(() => {
    getUser.mockReset();
  });

  afterEach(() => {
    if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    if (originalKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
  });

  it("guards /dashboard and the signed-in APIs (chat, keys, mcp)", () => {
    expect(config.matcher).toEqual(
      expect.arrayContaining(["/dashboard/:path*", "/api/chat", "/api/keys", "/api/mcp"]),
    );
  });

  it("passes through when Supabase env is missing (preview mode)", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    const response = await proxy(new NextRequest("http://localhost/dashboard"));
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it("returns a typed 401 JSON for anonymous API calls", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.test";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
    getUser.mockResolvedValue({ data: { user: null } });

    for (const path of ["/api/chat", "/api/keys", "/api/mcp"]) {
      const response = await proxy(new NextRequest(`http://localhost${path}`));
      expect(response.status, path).toBe(401);
      expect((await response.json()).error.code).toBe("unauthenticated");
    }
  });

  it("redirects anonymous page visits to /login?next=", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.test";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
    getUser.mockResolvedValue({ data: { user: null } });

    const response = await proxy(new NextRequest("http://localhost/dashboard"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost/login?next=%2Fdashboard");
  });

  it("lets signed-in requests through", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.test";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
    getUser.mockResolvedValue({ data: { user: { id: "user-1" } } });

    const apiResponse = await proxy(new NextRequest("http://localhost/api/keys"));
    expect(apiResponse.headers.get("x-middleware-next")).toBe("1");

    const pageResponse = await proxy(new NextRequest("http://localhost/dashboard"));
    expect(pageResponse.headers.get("x-middleware-next")).toBe("1");
  });
});
