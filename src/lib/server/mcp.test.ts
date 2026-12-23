import { describe, expect, it, vi } from "vitest";
import type { Tool } from "ai";
import {
  MAX_MCP_SERVERS_PER_USER,
  McpLimitError,
  SsrfError,
  assertSafeMcpUrl,
  createGuardedFetch,
  createMcpServer,
  createToolBudget,
  deleteMcpServer,
  formatMcpToolResult,
  isBlockedHostname,
  isBlockedIp,
  listMcpServers,
  loadMcpTools,
  normalizeJsonSchema,
  sanitizeToolName,
  toAiTools,
  toolKeyFor,
  type McpClientLike,
} from "./mcp";
import { createFakeSupabase } from "./test-fakes";

const publicResolver = async () => ["93.184.216.34"];

type ExecutableTool = Tool & {
  execute?: (input: unknown, options: unknown) => Promise<unknown>;
};

function runTool(tools: Record<string, Tool>, key: string, args: unknown) {
  const tool = tools[key] as ExecutableTool;
  expect(tool.execute, `tool ${key} should be executable`).toBeTypeOf("function");
  return tool.execute!(args, { toolCallId: "t1", messages: [] });
}

/* -------------------------------------------------------------------------- */
/* SSRF guard                                                                  */
/* -------------------------------------------------------------------------- */

describe("SSRF guard — isBlockedIp", () => {
  it.each([
    "127.0.0.1",
    "127.1.2.3",
    "10.0.0.1",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.10",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "255.255.255.255",
    "::1",
    "::",
    "fc00::1",
    "fd12:3456::1",
    "fe80::1",
    "ff02::1",
    "::ffff:127.0.0.1",
    "::ffff:10.0.0.1",
    "2001:db8::1",
    "not-an-ip",
  ])("blocks %s", (ip) => {
    expect(isBlockedIp(ip)).toBe(true);
  });

  it.each([
    "8.8.8.8",
    "1.1.1.1",
    "93.184.216.34",
    "172.32.0.1",
    "172.15.255.255",
    "2606:4700:4700::1111",
    "::ffff:8.8.8.8",
  ])("allows %s", (ip) => {
    expect(isBlockedIp(ip)).toBe(false);
  });
});

describe("SSRF guard — hostnames", () => {
  it.each([
    "localhost",
    "LOCALHOST",
    "api.localhost",
    "printer.local",
    "metadata.google.internal",
    "host.docker.internal",
    "svc.cluster.local",
  ])("blocks %s", (host) => {
    expect(isBlockedHostname(host)).toBe(true);
  });

  it("allows public hostnames", () => {
    expect(isBlockedHostname("mcp.example.com")).toBe(false);
    expect(isBlockedHostname("localhost.example.com")).toBe(false);
  });
});

describe("SSRF guard — assertSafeMcpUrl", () => {
  it("rejects localhost and private IP literals", async () => {
    await expect(assertSafeMcpUrl("http://localhost:3000/mcp")).rejects.toMatchObject({
      code: "blocked_host",
    });
    await expect(assertSafeMcpUrl("http://127.0.0.1/mcp")).rejects.toMatchObject({
      code: "blocked_ip",
    });
    await expect(assertSafeMcpUrl("http://[::1]/mcp")).rejects.toMatchObject({
      code: "blocked_ip",
    });
    await expect(assertSafeMcpUrl("http://169.254.169.254/latest/meta-data")).rejects.toMatchObject({
      code: "blocked_ip",
    });
  });

  it("rejects non-http protocols, credentials and malformed URLs", async () => {
    await expect(assertSafeMcpUrl("ftp://mcp.example.com")).rejects.toMatchObject({
      code: "unsupported_protocol",
    });
    await expect(assertSafeMcpUrl("file:///etc/passwd")).rejects.toMatchObject({
      code: "unsupported_protocol",
    });
    await expect(
      assertSafeMcpUrl("https://user:pass@mcp.example.com/mcp", { resolveHost: publicResolver }),
    ).rejects.toMatchObject({ code: "credentials_not_allowed" });
    await expect(assertSafeMcpUrl("not a url")).rejects.toMatchObject({
      code: "invalid_url",
    });
  });

  it("rejects hostnames that resolve to a private address (DNS-based SSRF)", async () => {
    await expect(
      assertSafeMcpUrl("https://rebind.example.com/mcp", {
        resolveHost: async () => ["10.0.0.5"],
      }),
    ).rejects.toMatchObject({ code: "blocked_ip" });

    await expect(
      assertSafeMcpUrl("https://mixed.example.com/mcp", {
        resolveHost: async () => ["93.184.216.34", "127.0.0.1"],
      }),
    ).rejects.toMatchObject({ code: "blocked_ip" });
  });

  it("surfaces DNS failures as dns_failed", async () => {
    await expect(
      assertSafeMcpUrl("https://does-not-resolve.example.com", {
        resolveHost: async () => {
          throw new Error("ENOTFOUND");
        },
      }),
    ).rejects.toMatchObject({ code: "dns_failed" });
  });

  it("accepts a public hostname resolving to a public address", async () => {
    const safe = await assertSafeMcpUrl("https://MCP.example.com/mcp?x=1", {
      resolveHost: publicResolver,
    });
    expect(safe.url.toString()).toBe("https://mcp.example.com/mcp?x=1");
    expect(safe.addresses).toEqual(["93.184.216.34"]);
  });

  it("accepts a public IP literal without DNS", async () => {
    const safe = await assertSafeMcpUrl("https://93.184.216.34/mcp");
    expect(safe.addresses).toEqual(["93.184.216.34"]);
  });

  it("createGuardedFetch blocks private URLs before any network call", async () => {
    const fetchImpl = vi.fn();
    const guarded = createGuardedFetch({ fetchImpl: fetchImpl as unknown as typeof fetch });

    await expect(guarded("http://127.0.0.1/mcp")).rejects.toBeInstanceOf(SsrfError);
    await expect(guarded("http://localhost/mcp")).rejects.toBeInstanceOf(SsrfError);
    expect(fetchImpl).not.toHaveBeenCalled();

    fetchImpl.mockResolvedValue(new Response("ok", { status: 200 }));
    await guarded("https://93.184.216.34/mcp", { method: "POST" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const init = fetchImpl.mock.calls[0][1] as RequestInit;
    expect(init.redirect).toBe("error");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
});

/* -------------------------------------------------------------------------- */
/* CRUD                                                                        */
/* -------------------------------------------------------------------------- */

describe("mcp_servers CRUD", () => {
  it("lists only the caller's servers", async () => {
    const fake = createFakeSupabase({
      mcp_servers: [
        { id: "a", user_id: "user-1", name: "docs", url: "https://93.184.216.34/mcp", transport: "http", enabled: true, created_at: "2026-12-20T00:00:00.000Z" },
        { id: "b", user_id: "user-1", name: "ledger", url: "https://93.184.216.34/sse", transport: "sse", enabled: false, created_at: "2026-12-21T00:00:00.000Z" },
        { id: "c", user_id: "user-2", name: "other", url: "https://93.184.216.34/mcp", transport: "http", enabled: true, created_at: "2026-12-19T00:00:00.000Z" },
      ],
    });

    const rows = await listMcpServers(fake.client, "user-1");
    expect(rows.map((row) => row.id)).toEqual(["b", "a"]);
    expect(rows[0]).toEqual({
      id: "b",
      name: "ledger",
      url: "https://93.184.216.34/sse",
      transport: "sse",
      enabled: false,
      created_at: "2026-12-21T00:00:00.000Z",
    });
  });

  it("creates a server after the SSRF check and normalizes the URL", async () => {
    const fake = createFakeSupabase();
    const row = await createMcpServer(
      fake.client,
      "user-1",
      { name: "docs", url: "  https://mcp.example.com/mcp  ", transport: "http" },
      { resolveHost: publicResolver },
    );

    expect(row.name).toBe("docs");
    expect(row.url).toBe("https://mcp.example.com/mcp");
    expect(row.enabled).toBe(true);
    expect(fake.tables.mcp_servers).toHaveLength(1);
    expect(fake.tables.mcp_servers[0].user_id).toBe("user-1");
  });

  it("refuses to create a server with a private URL", async () => {
    const fake = createFakeSupabase();
    await expect(
      createMcpServer(fake.client, "user-1", {
        name: "local",
        url: "http://localhost:8080/mcp",
        transport: "http",
      }),
    ).rejects.toBeInstanceOf(SsrfError);
    expect(fake.tables.mcp_servers).toHaveLength(0);
  });

  it("enforces the per-user server limit", async () => {
    const fake = createFakeSupabase();
    for (let i = 0; i < MAX_MCP_SERVERS_PER_USER; i += 1) {
      await createMcpServer(
        fake.client,
        "user-1",
        { name: `s${i}`, url: "https://93.184.216.34/mcp", transport: "http" },
      );
    }
    await expect(
      createMcpServer(fake.client, "user-1", {
        name: "one-too-many",
        url: "https://93.184.216.34/mcp",
        transport: "http",
      }),
    ).rejects.toBeInstanceOf(McpLimitError);
    expect(fake.tables.mcp_servers).toHaveLength(MAX_MCP_SERVERS_PER_USER);
  });

  it("deletes only the caller's row by id", async () => {
    const fake = createFakeSupabase({
      mcp_servers: [
        { id: "s1", user_id: "user-1", name: "a", url: "https://93.184.216.34/mcp", transport: "http", enabled: true },
        { id: "s2", user_id: "user-2", name: "b", url: "https://93.184.216.34/mcp", transport: "http", enabled: true },
      ],
    });

    await deleteMcpServer(fake.client, "user-1", "s2");
    expect(fake.tables.mcp_servers.map((row) => row.id)).toEqual(["s1", "s2"]);

    await deleteMcpServer(fake.client, "user-1", "s1");
    expect(fake.tables.mcp_servers.map((row) => row.id)).toEqual(["s2"]);
  });
});

/* -------------------------------------------------------------------------- */
/* Tool conversion                                                             */
/* -------------------------------------------------------------------------- */

describe("MCP tools → AI SDK tools", () => {
  it("sanitizes tool names and namespaces them per server (max 64 chars)", () => {
    expect(sanitizeToolName("docs search!")).toBe("docs_search");
    expect(sanitizeToolName("___")).toBe("tool");
    const long = sanitizeToolName("a".repeat(100));
    expect(long).toHaveLength(64);
    expect(toolKeyFor("Docs Server", "search docs")).toBe("Docs_Server__search_docs");
    expect(toolKeyFor("a".repeat(60), "b".repeat(60))).toHaveLength(64);
  });

  it("normalizes JSON schemas to object schemas", () => {
    expect(normalizeJsonSchema(null)).toEqual({ type: "object", properties: {} });
    expect(normalizeJsonSchema({ properties: { q: { type: "string" } } })).toEqual({
      type: "object",
      properties: { q: { type: "string" } },
    });
    expect(normalizeJsonSchema({ type: "object", required: ["q"] })).toEqual({
      type: "object",
      required: ["q"],
    });
  });

  it("converts descriptors into executable AI tools", async () => {
    const runner = vi.fn(async (name: string, args: Record<string, unknown>) => `${name}:${JSON.stringify(args)}`);
    const budget = createToolBudget(5);
    const tools = toAiTools(
      [
        {
          key: "docs__search",
          serverName: "docs",
          name: "search",
          description: "Search the docs",
          inputSchema: {
            type: "object",
            properties: { q: { type: "string" } },
            required: ["q"],
          },
        },
      ],
      runner,
      budget,
    );

    expect(Object.keys(tools)).toEqual(["docs__search"]);
    expect(tools.docs__search.description).toBe("Search the docs");
    await expect(runTool(tools, "docs__search", { q: "polar" })).resolves.toBe(
      'search:{"q":"polar"}',
    );
    expect(runner).toHaveBeenCalledWith("search", { q: "polar" });
  });

  it("enforces the per-request tool call cap", async () => {
    const runner = vi.fn(async () => "ok");
    const budget = createToolBudget(2);
    const tools = toAiTools(
      [
        {
          key: "s__a",
          serverName: "s",
          name: "a",
          description: "",
          inputSchema: { type: "object", properties: {} },
        },
      ],
      runner,
      budget,
    );

    await expect(runTool(tools, "s__a", {})).resolves.toBe("ok");
    await expect(runTool(tools, "s__a", {})).resolves.toBe("ok");
    await expect(runTool(tools, "s__a", {})).resolves.toBe(
      "Tool call limit reached for this request.",
    );
    expect(runner).toHaveBeenCalledTimes(2);
    expect(budget.remaining).toBe(0);
  });

  it("turns a throwing runner into a tool error string instead of crashing", async () => {
    const budget = createToolBudget(3);
    const tools = toAiTools(
      [
        {
          key: "s__boom",
          serverName: "s",
          name: "boom",
          description: "Fails",
          inputSchema: { type: "object", properties: {} },
        },
      ],
      async () => {
        throw new Error("upstream down");
      },
      budget,
    );

    await expect(runTool(tools, "s__boom", {})).resolves.toBe("Tool boom failed: upstream down");
  });

  it("flattens MCP CallToolResult content into text", () => {
    expect(
      formatMcpToolResult({ content: [{ type: "text", text: "line 1" }, { type: "text", text: "line 2" }] }),
    ).toBe("line 1\nline 2");
    expect(formatMcpToolResult({ content: [{ type: "image", data: "…", mimeType: "image/png" }] })).toBe(
      "[image]",
    );
    expect(formatMcpToolResult({ isError: true, content: [{ type: "text", text: "bad" }] })).toBe(
      "Tool error: bad",
    );
    expect(formatMcpToolResult({ structuredContent: { ok: true } })).toBe('{"ok":true}');
    expect(formatMcpToolResult({ content: [] })).toBe("(no output)");
    const long = formatMcpToolResult({ content: [{ type: "text", text: "x".repeat(5000) }] });
    expect(long.length).toBe(4001);
    expect(long.endsWith("…")).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* loadMcpTools with a mocked connector (no network)                           */
/* -------------------------------------------------------------------------- */

function fakeClient(overrides: Partial<McpClientLike> = {}): McpClientLike & { closed: boolean } {
  const state = { closed: false };
  return {
    get closed() {
      return state.closed;
    },
    async listTools() {
      return {
        tools: [
          {
            name: "search",
            description: "Search docs",
            inputSchema: { type: "object", properties: { q: { type: "string" } } },
          },
        ],
      };
    },
    async callTool(params) {
      return { content: [{ type: "text", text: `called ${params.name}` }] };
    },
    async close() {
      state.closed = true;
    },
    ...overrides,
  };
}

describe("loadMcpTools", () => {
  it("loads tools from a server and closes the client afterwards", async () => {
    const client = fakeClient();
    const connector = vi.fn(async () => client);

    const loaded = await loadMcpTools({
      servers: [{ name: "docs", url: "https://mcp.example.com/mcp", transport: "http", enabled: true }],
      resolveHost: publicResolver,
      connector,
    });

    expect(loaded.errors).toEqual([]);
    expect(loaded.toolNames).toEqual(["docs__search"]);
    expect(loaded.serverCount).toBe(1);
    await expect(runTool(loaded.tools, "docs__search", { q: "x" })).resolves.toBe("called search");

    await loaded.close();
    expect(client.closed).toBe(true);
  });

  it("skips servers that fail to connect and keeps the rest", async () => {
    const good = fakeClient();
    const connector = vi.fn(async (server: { name: string }) => {
      if (server.name === "broken") throw new Error("connection refused");
      return good;
    });

    const loaded = await loadMcpTools({
      servers: [
        { name: "broken", url: "https://mcp.example.com/mcp", transport: "http", enabled: true },
        { name: "docs", url: "https://mcp.example.com/mcp", transport: "http", enabled: true },
      ],
      resolveHost: publicResolver,
      connector,
    });

    expect(loaded.toolNames).toEqual(["docs__search"]);
    expect(loaded.errors).toHaveLength(1);
    expect(loaded.errors[0]).toContain("broken: connection refused");
  });

  it("times out a hanging server and continues without its tools", async () => {
    const connector = vi.fn(async () => fakeClient({ listTools: () => new Promise(() => undefined) }));

    const loaded = await loadMcpTools({
      servers: [{ name: "slow", url: "https://mcp.example.com/mcp", transport: "http", enabled: true }],
      resolveHost: publicResolver,
      connector,
      timeoutMs: 25,
    });

    expect(loaded.toolNames).toEqual([]);
    expect(loaded.errors[0]).toContain("timed out");
    await loaded.close();
  });

  it("blocks private URLs before calling the connector", async () => {
    const connector = vi.fn();
    const loaded = await loadMcpTools({
      servers: [{ name: "local", url: "http://127.0.0.1:9000/mcp", transport: "http", enabled: true }],
      connector,
    });

    expect(connector).not.toHaveBeenCalled();
    expect(loaded.toolNames).toEqual([]);
    expect(loaded.errors[0]).toContain("Private or local address");
  });

  it("caps the number of tools across servers", async () => {
    const many = () =>
      fakeClient({
        async listTools() {
          return {
            tools: Array.from({ length: 5 }, (_, index) => ({
              name: `tool_${index}`,
              description: "",
              inputSchema: { type: "object", properties: {} },
            })),
          };
        },
      });
    const loaded = await loadMcpTools({
      servers: [
        { name: "a", url: "https://93.184.216.34/mcp", transport: "http", enabled: true },
        { name: "b", url: "https://93.184.216.34/mcp", transport: "http", enabled: true },
      ],
      connector: async () => many(),
      maxTools: 7,
    });

    expect(loaded.toolNames).toHaveLength(7);
    expect(loaded.toolNames.filter((name) => name.startsWith("a__"))).toHaveLength(5);
    expect(loaded.toolNames.filter((name) => name.startsWith("b__"))).toHaveLength(2);
  });

  it("skips disabled servers", async () => {
    const connector = vi.fn();
    const loaded = await loadMcpTools({
      servers: [{ name: "off", url: "https://93.184.216.34/mcp", transport: "http", enabled: false }],
      connector,
    });
    expect(connector).not.toHaveBeenCalled();
    expect(loaded.toolNames).toEqual([]);
  });
});
