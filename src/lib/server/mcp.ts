import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonSchema, tool, type JSONSchema7, type Tool } from "ai";
import { z } from "zod";

/**
 * MCP bridge (P3) — user-registered MCP servers as chat tools.
 *
 *  - SSRF guard: only public http(s) URLs. localhost, private/link-local/CGNAT
 *    IPv4, IPv6 ULA/link-local/loopback and hostnames like *.local are blocked,
 *    the hostname is resolved and every resolved address is checked, and the
 *    guarded fetch refuses redirects.
 *  - CRUD helpers back GET/POST/DELETE /api/mcp (owner-scoped filters + RLS).
 *  - `loadMcpTools` connects with the MCP SDK Streamable HTTP (or SSE) transport,
 *    converts tools/list into AI SDK tools with a per-request call budget, and
 *    degrades gracefully: timeouts and errors leave chat running tool-less.
 */

/* -------------------------------------------------------------------------- */
/* Limits                                                                      */
/* -------------------------------------------------------------------------- */

export const MAX_MCP_SERVERS_PER_USER = 5;
export const MAX_MCP_TOOLS = 12;
export const MAX_MCP_TOOL_CALLS = 4;
export const DEFAULT_MCP_TIMEOUT_MS = 3_000;
export const MAX_TOOL_RESULT_CHARS = 4_000;

export function mcpTimeoutMs(env: Record<string, string | undefined> = process.env): number {
  const parsed = Number.parseInt(env.MCP_TIMEOUT_MS ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_MCP_TIMEOUT_MS;
}

/* -------------------------------------------------------------------------- */
/* SSRF guard                                                                  */
/* -------------------------------------------------------------------------- */

export type SsrfErrorCode =
  | "invalid_url"
  | "unsupported_protocol"
  | "credentials_not_allowed"
  | "blocked_host"
  | "blocked_ip"
  | "dns_failed";

export class SsrfError extends Error {
  readonly code: SsrfErrorCode;

  constructor(code: SsrfErrorCode, message: string) {
    super(message);
    this.name = "SsrfError";
    this.code = code;
  }
}

function parseIpv4(address: string): number[] | null {
  const parts = address.split(".");
  if (parts.length !== 4) return null;
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const value = Number(part);
    if (value > 255) return null;
    octets.push(value);
  }
  return octets;
}

function isBlockedIpv4(octets: number[]): boolean {
  const [a, b, c] = octets;
  if (a === 0) return true; // 0.0.0.0/8 "this network"
  if (a === 10) return true; // private
  if (a === 127) return true; // loopback
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // private
  if (a === 192 && b === 168) return true; // private
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // TEST-NET-1 / docs
  if (a === 192 && b === 88 && c === 99) return true; // 6to4 relay
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // multicast + reserved + broadcast
  return false;
}

function expandIpv6(address: string): number[] | null {
  const bare = address.split("%")[0].toLowerCase();
  const halves = bare.split("::");
  if (halves.length > 2) return null;

  const expandDotted = (parts: string[]): string[] | null => {
    if (parts.length === 0) return parts;
    const last = parts[parts.length - 1];
    if (!last.includes(".")) return parts;
    const v4 = parseIpv4(last);
    if (!v4) return null;
    const hi = ((v4[0] << 8) | v4[1]).toString(16);
    const lo = ((v4[2] << 8) | v4[3]).toString(16);
    return [...parts.slice(0, -1), hi, lo];
  };

  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const expandedHead = expandDotted(head);
  const expandedTail = expandDotted(tail);
  if (!expandedHead || !expandedTail) return null;

  let groups: string[];
  if (halves.length === 2) {
    const missing = 8 - expandedHead.length - expandedTail.length;
    if (missing < 1) return null;
    groups = [...expandedHead, ...Array(missing).fill("0"), ...expandedTail];
  } else {
    groups = expandedHead;
  }
  if (groups.length !== 8) return null;

  const values: number[] = [];
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
    values.push(Number.parseInt(group, 16));
  }
  return values;
}

function isBlockedIpv6(values: number[]): boolean {
  const [v0, v1, v2, v3, v4, v5, v6, v7] = values;

  // :: (unspecified) and ::1 (loopback)
  const firstSixZero = v0 === 0 && v1 === 0 && v2 === 0 && v3 === 0 && v4 === 0 && v5 === 0;
  if (firstSixZero && v6 === 0 && (v7 === 0 || v7 === 1)) return true;

  // ::ffff:a.b.c.d (IPv4-mapped) and ::a.b.c.d (IPv4-compatible)
  if (firstSixZero || (v0 === 0 && v1 === 0 && v2 === 0 && v3 === 0 && v4 === 0 && v5 === 0xffff)) {
    const embedded = [(v6 >> 8) & 0xff, v6 & 0xff, (v7 >> 8) & 0xff, v7 & 0xff];
    return isBlockedIpv4(embedded);
  }

  // 64:ff9b::/96 NAT64 → check the embedded IPv4
  if (v0 === 0x64 && v1 === 0xff9b && v2 === 0 && v3 === 0 && v4 === 0 && v5 === 0) {
    return isBlockedIpv4([(v6 >> 8) & 0xff, v6 & 0xff, (v7 >> 8) & 0xff, v7 & 0xff]);
  }

  if ((v0 & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((v0 & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((v0 & 0xff00) === 0xff00) return true; // multicast
  if (v0 === 0x2001 && v1 === 0x0db8) return true; // documentation
  if (v0 === 0x0064 && v1 === 0xff9b && v2 === 0x0001) return true; // local-use NAT64
  return false;
}

/** True for loopback, private, link-local, CGNAT, multicast, reserved ranges. */
export function isBlockedIp(address: string): boolean {
  const trimmed = address.trim();
  const version = isIP(trimmed) || (trimmed.includes(":") && isIP(trimmed.split("%")[0]) === 6 ? 6 : 0);
  if (version === 4) {
    const octets = parseIpv4(trimmed);
    return octets ? isBlockedIpv4(octets) : true;
  }
  if (version === 6) {
    const values = expandIpv6(trimmed);
    return values ? isBlockedIpv6(values) : true;
  }
  // Not an IP literal at all: treat as blocked if called as an address.
  return true;
}

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata",
  "metadata.google.internal", // nextsast:ignore ULTRA-SSRF-002 — SSRF 차단 목록의 차단 대상 호스트(요청 아님)
  "instance-data",
  "host.docker.internal",
  "gateway.docker.internal",
]);

const BLOCKED_HOST_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".home.arpa",
  ".localdomain",
];

function normalizeHostname(hostname: string): string {
  let host = hostname.trim().toLowerCase();
  if (host.startsWith("[") && host.endsWith("]")) host = host.slice(1, -1);
  while (host.endsWith(".")) host = host.slice(0, -1);
  return host;
}

/** True for localhost-style and internal-only hostnames. */
export function isBlockedHostname(hostname: string): boolean {
  const host = normalizeHostname(hostname);
  if (!host) return true;
  if (BLOCKED_HOSTNAMES.has(host)) return true;
  return BLOCKED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

export type HostResolver = (hostname: string) => Promise<string[]>;

export const dnsHostResolver: HostResolver = async (hostname) => {
  const entries = await lookup(hostname, { all: true, verbatim: true });
  return entries.map((entry) => entry.address);
};

/**
 * Validate an MCP server URL against the SSRF guard.
 * Rejects non-http(s), credentials in the URL, localhost/internal hostnames,
 * IP literals in blocked ranges, and hostnames that resolve to a blocked IP.
 */
export async function assertSafeMcpUrl(
  rawUrl: string,
  options: { resolveHost?: HostResolver } = {},
): Promise<{ url: URL; addresses: string[] }> {
  let url: URL;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    throw new SsrfError("invalid_url", "MCP server URL is not a valid URL.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new SsrfError("unsupported_protocol", "Only http and https MCP URLs are allowed.");
  }
  if (url.username || url.password) {
    throw new SsrfError("credentials_not_allowed", "Remove credentials from the MCP server URL.");
  }

  const hostname = normalizeHostname(url.hostname);
  if (!hostname) {
    throw new SsrfError("invalid_url", "MCP server URL has no host.");
  }

  if (isIP(hostname)) {
    if (isBlockedIp(hostname)) {
      throw new SsrfError("blocked_ip", `Private or local address ${hostname} is not allowed.`);
    }
    return { url, addresses: [hostname] };
  }

  if (isBlockedHostname(hostname)) {
    throw new SsrfError("blocked_host", `Host ${hostname} is not allowed.`);
  }

  const resolver = options.resolveHost ?? dnsHostResolver;
  let addresses: string[];
  try {
    addresses = await resolver(hostname);
  } catch {
    throw new SsrfError("dns_failed", `Could not resolve ${hostname}.`);
  }
  if (addresses.length === 0) {
    throw new SsrfError("dns_failed", `Could not resolve ${hostname}.`);
  }
  for (const address of addresses) {
    if (isBlockedIp(address)) {
      throw new SsrfError(
        "blocked_ip",
        `${hostname} resolves to a private or local address, which is not allowed.`,
      );
    }
  }

  return { url, addresses };
}

/**
 * Fetch wrapper for MCP transports: re-validates every request URL (including
 * any the server redirects to — redirects are refused outright) and applies a
 * per-request timeout.
 */
export function createGuardedFetch(options: {
  resolveHost?: HostResolver;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
} = {}): (input: string | URL | Request, init?: RequestInit) => Promise<Response> {
  const fetchImpl = options.fetchImpl ?? fetch;

  return async (input, init) => {
    const rawUrl =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    await assertSafeMcpUrl(rawUrl, { resolveHost: options.resolveHost });
    const signal = init?.signal ?? AbortSignal.timeout(options.timeoutMs ?? DEFAULT_MCP_TIMEOUT_MS);
    return fetchImpl(input as RequestInfo, { ...init, redirect: "error", signal });
  };
}

/* -------------------------------------------------------------------------- */
/* mcp_servers CRUD                                                            */
/* -------------------------------------------------------------------------- */

export const MCP_TRANSPORTS = ["http", "sse"] as const;
export type McpTransport = (typeof MCP_TRANSPORTS)[number];

export const mcpServerBodySchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(60, "Name is too long."),
  url: z.string().trim().min(1, "URL is required.").max(2048, "URL is too long."),
  transport: z.enum(MCP_TRANSPORTS).default("http"),
  enabled: z.boolean().optional(),
});

export type McpServerInput = z.infer<typeof mcpServerBodySchema>;

export const mcpDeleteQuerySchema = z.object({
  id: z.uuid("Pass a valid server id."),
});

export type McpServerRow = {
  id: string;
  name: string;
  url: string;
  transport: McpTransport;
  enabled: boolean;
  created_at: string | null;
};

export class McpLimitError extends Error {
  readonly code = "too_many_servers";
  constructor(limit: number) {
    super(`You can register up to ${limit} MCP servers.`);
    this.name = "McpLimitError";
  }
}

export function toMcpServerRow(row: Record<string, unknown>): McpServerRow | null {
  if (typeof row.id !== "string" || typeof row.name !== "string" || typeof row.url !== "string") {
    return null;
  }
  const transport: McpTransport = row.transport === "sse" ? "sse" : "http";
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    transport,
    enabled: row.enabled !== false,
    created_at: typeof row.created_at === "string" ? row.created_at : null,
  };
}

export async function listMcpServers(
  supabase: SupabaseClient,
  userId: string,
): Promise<McpServerRow[]> {
  const { data, error } = await supabase
    .from("mcp_servers")
    .select("id, name, url, transport, enabled, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(`mcp_servers select failed: ${error.code ?? "unknown"}`);

  return ((data as Record<string, unknown>[] | null) ?? [])
    .map(toMcpServerRow)
    .filter((row): row is McpServerRow => row !== null);
}

export async function createMcpServer(
  supabase: SupabaseClient,
  userId: string,
  input: McpServerInput,
  options: { resolveHost?: HostResolver } = {},
): Promise<McpServerRow> {
  const safe = await assertSafeMcpUrl(input.url, options);

  const { data: existing, error: countError } = await supabase
    .from("mcp_servers")
    .select("id")
    .eq("user_id", userId);
  if (countError) {
    throw new Error(`mcp_servers select failed: ${countError.code ?? "unknown"}`);
  }
  if (((existing as unknown[] | null) ?? []).length >= MAX_MCP_SERVERS_PER_USER) {
    throw new McpLimitError(MAX_MCP_SERVERS_PER_USER);
  }

  const { data, error } = await supabase
    .from("mcp_servers")
    .insert({
      user_id: userId,
      name: input.name,
      url: safe.url.toString(),
      transport: input.transport,
      enabled: input.enabled ?? true,
    })
    .select("id, name, url, transport, enabled, created_at")
    .single();

  if (error) throw new Error(`mcp_servers insert failed: ${error.code ?? "unknown"}`);

  const row = toMcpServerRow(data as Record<string, unknown>);
  if (!row) throw new Error("mcp_servers insert returned an unexpected row");
  return row;
}

export async function deleteMcpServer(
  supabase: SupabaseClient,
  userId: string,
  id: string,
): Promise<void> {
  const { error } = await supabase
    .from("mcp_servers")
    .delete()
    .eq("id", id)
    .eq("user_id", userId);
  if (error) throw new Error(`mcp_servers delete failed: ${error.code ?? "unknown"}`);
}

/* -------------------------------------------------------------------------- */
/* MCP tools → AI SDK tools                                                    */
/* -------------------------------------------------------------------------- */

export type McpToolDescriptor = {
  name: string;
  description?: string | null;
  inputSchema?: Record<string, unknown> | null;
};

export type McpServerConfig = {
  id?: string;
  name: string;
  url: string;
  transport: McpTransport;
  enabled?: boolean;
};

export function sanitizeToolName(raw: string): string {
  const cleaned = raw
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);
  return cleaned.length > 0 ? cleaned : "tool";
}

/** Namespaced tool key: "<server>__<tool>", each half sanitized, max 64 chars. */
export function toolKeyFor(serverName: string, toolName: string): string {
  const server = sanitizeToolName(serverName).slice(0, 28);
  const tool = sanitizeToolName(toolName).slice(0, Math.max(1, 64 - server.length - 2));
  return `${server}__${tool}`.slice(0, 64);
}

export function normalizeJsonSchema(schema: unknown): JSONSchema7 {
  if (schema && typeof schema === "object" && !Array.isArray(schema)) {
    const record = schema as Record<string, unknown>;
    const withType = record.type ? record : { ...record, type: "object" };
    return withType as JSONSchema7;
  }
  return { type: "object", properties: {} };
}

export type ToolBudget = {
  readonly limit: number;
  readonly remaining: number;
  tryConsume(): boolean;
};

/** Per-request cap on MCP tool executions. */
export function createToolBudget(limit: number = MAX_MCP_TOOL_CALLS): ToolBudget {
  let used = 0;
  return {
    limit,
    get remaining() {
      return Math.max(0, limit - used);
    },
    tryConsume() {
      if (used >= limit) return false;
      used += 1;
      return true;
    },
  };
}

export type McpToolEntry = {
  key: string;
  serverName: string;
  name: string;
  description: string;
  inputSchema: JSONSchema7;
};

/** Convert MCP tool descriptors into AI SDK tools sharing one call budget. */
export function toAiTools(
  entries: McpToolEntry[],
  runner: (toolName: string, args: Record<string, unknown>) => Promise<string>,
  budget: ToolBudget,
): Record<string, Tool> {
  const tools: Record<string, Tool> = {};
  for (const entry of entries) {
    tools[entry.key] = tool({
      description:
        entry.description || `MCP tool ${entry.name} from ${entry.serverName}`,
      inputSchema: jsonSchema(entry.inputSchema),
      execute: async (args: unknown) => {
        if (!budget.tryConsume()) {
          return "Tool call limit reached for this request.";
        }
        try {
          return await runner(entry.name, (args ?? {}) as Record<string, unknown>);
        } catch (error) {
          return `Tool ${entry.name} failed: ${error instanceof Error ? error.message : "unknown error"}`;
        }
      },
    });
  }
  return tools;
}

/** Flatten an MCP CallToolResult into plain text for the model. */
export function formatMcpToolResult(result: unknown): string {
  if (result === null || result === undefined) return "(no output)";
  if (typeof result !== "object") return String(result);

  const record = result as {
    content?: unknown;
    structuredContent?: unknown;
    isError?: boolean;
  };
  const parts: string[] = [];

  if (Array.isArray(record.content)) {
    for (const item of record.content) {
      if (item && typeof item === "object") {
        const entry = item as Record<string, unknown>;
        if (typeof entry.text === "string") {
          parts.push(entry.text);
        } else if (entry.type === "image") {
          parts.push("[image]");
        } else if (
          entry.type === "resource" &&
          entry.resource &&
          typeof entry.resource === "object" &&
          typeof (entry.resource as Record<string, unknown>).text === "string"
        ) {
          parts.push((entry.resource as Record<string, unknown>).text as string);
        } else {
          parts.push(JSON.stringify(entry));
        }
      } else {
        parts.push(String(item));
      }
    }
  }

  if (parts.length === 0 && record.structuredContent !== undefined) {
    parts.push(JSON.stringify(record.structuredContent));
  }

  const text = parts.join("\n").trim();
  const clipped =
    text.length > MAX_TOOL_RESULT_CHARS
      ? `${text.slice(0, MAX_TOOL_RESULT_CHARS)}…`
      : text;

  if (record.isError) return `Tool error: ${clipped || "unknown error"}`;
  return clipped || "(no output)";
}

/* -------------------------------------------------------------------------- */
/* MCP client (Streamable HTTP / SSE)                                          */
/* -------------------------------------------------------------------------- */

export type McpClientLike = {
  listTools(): Promise<{ tools: McpToolDescriptor[] }>;
  callTool(params: { name: string; arguments: Record<string, unknown> }): Promise<unknown>;
  close(): Promise<void>;
};

export type McpConnector = (
  server: McpServerConfig,
  options: { timeoutMs: number; resolveHost?: HostResolver },
) => Promise<McpClientLike>;

export function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`${label} timed out after ${ms}ms`)),
      ms,
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/** Default connector: MCP SDK Client over Streamable HTTP (or SSE). */
export const connectMcpServer: McpConnector = async (server, options) => {
  const { url } = await assertSafeMcpUrl(server.url, { resolveHost: options.resolveHost });
  const guardedFetch = createGuardedFetch({
    resolveHost: options.resolveHost,
    timeoutMs: options.timeoutMs,
  });

  const client = new Client({ name: "shipfast-ai", version: "0.3.0" });
  const transport =
    server.transport === "sse"
      ? new SSEClientTransport(url, {
          fetch: guardedFetch as never,
          requestInit: { redirect: "error" },
        })
      : new StreamableHTTPClientTransport(url, {
          fetch: guardedFetch as never,
          requestInit: { redirect: "error" },
        });

  await withTimeout(client.connect(transport), options.timeoutMs, `connect ${server.name}`);

  return {
    listTools: () => client.listTools(),
    callTool: (params) => client.callTool(params),
    close: async () => {
      try {
        await client.close();
      } catch {
        // already closed
      }
    },
  };
};

export type LoadMcpToolsOptions = {
  servers: McpServerConfig[];
  timeoutMs?: number;
  maxTools?: number;
  maxCalls?: number;
  resolveHost?: HostResolver;
  connector?: McpConnector;
};

export type LoadedMcpTools = {
  tools: Record<string, Tool>;
  budget: ToolBudget;
  serverCount: number;
  toolNames: string[];
  errors: string[];
  close: () => Promise<void>;
};

/**
 * Connect to the user's enabled MCP servers and expose their tools to
 * streamText. Any failure (SSRF guard, timeout, connection error) is recorded
 * in `errors` and skipped — chat continues without those tools.
 */
export async function loadMcpTools(options: LoadMcpToolsOptions): Promise<LoadedMcpTools> {
  const timeoutMs = options.timeoutMs ?? mcpTimeoutMs();
  const maxTools = options.maxTools ?? MAX_MCP_TOOLS;
  const budget = createToolBudget(options.maxCalls ?? MAX_MCP_TOOL_CALLS);
  const connector = options.connector ?? connectMcpServer;

  const tools: Record<string, Tool> = {};
  const toolNames: string[] = [];
  const errors: string[] = [];
  const clients: McpClientLike[] = [];

  for (const server of options.servers) {
    if (server.enabled === false) continue;
    if (toolNames.length >= maxTools) break;

    let client: McpClientLike | null = null;
    try {
      await assertSafeMcpUrl(server.url, { resolveHost: options.resolveHost });
      client = await connector(server, { timeoutMs, resolveHost: options.resolveHost });
      clients.push(client);

      const listed = await withTimeout(
        client.listTools(),
        timeoutMs,
        `tools/list ${server.name}`,
      );
      const remaining = maxTools - toolNames.length;
      const entries: McpToolEntry[] = (listed?.tools ?? [])
        .slice(0, remaining)
        .map((descriptor) => ({
          key: toolKeyFor(server.name, descriptor.name),
          serverName: server.name,
          name: descriptor.name,
          description: descriptor.description ?? "",
          inputSchema: normalizeJsonSchema(descriptor.inputSchema),
        }))
        .filter((entry) => !(entry.key in tools));

      const serverTools = toAiTools(
        entries,
        async (toolName, args) =>
          formatMcpToolResult(await client!.callTool({ name: toolName, arguments: args })),
        budget,
      );
      for (const [key, value] of Object.entries(serverTools)) {
        tools[key] = value;
        toolNames.push(key);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown error";
      errors.push(`${server.name}: ${message}`);
      console.warn(`[mcp] skipped server "${server.name}": ${message}`);
      if (client) await client.close().catch(() => undefined);
    }
  }

  return {
    tools,
    budget,
    serverCount: clients.length,
    toolNames,
    errors,
    close: async () => {
      await Promise.allSettled(clients.map((client) => client.close()));
    },
  };
}
