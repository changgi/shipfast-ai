# MCP — tool servers in chat

ShipFast AI can attach the tools of user-registered [Model Context Protocol](https://modelcontextprotocol.io)
servers to the streaming chat. A signed-in user saves a server URL (Streamable HTTP or
SSE); `/api/chat` connects to the enabled servers, lists their tools, and hands them to
the Vercel AI SDK as ordinary tools. If a server is unreachable, slow or blocked, **chat
continues without its tools**.

Code: [`src/lib/server/mcp.ts`](../src/lib/server/mcp.ts),
[`src/app/api/mcp/route.ts`](../src/app/api/mcp/route.ts),
[`src/components/mcp-card.tsx`](../src/components/mcp-card.tsx), and the tool wiring in
[`src/app/api/chat/route.ts`](../src/app/api/chat/route.ts).

> **Status:** CRUD, the SSRF guard, the MCP client and the tool conversion are
> implemented and covered by unit tests with mocked connectors (60 tests in
> `mcp.test.ts`, 6 in `mcp-route.test.ts`). No real external MCP server has been connected
> end to end from this repository yet — do that once with a server you trust before
> shipping it to users.

## 1. Limits at a glance

| Setting | Value | Where |
| --- | --- | --- |
| MCP servers per user | **5** | `MAX_MCP_SERVERS_PER_USER` |
| Tools exposed per chat request | **12** | `MAX_MCP_TOOLS` |
| Tool calls executed per chat request | **4** | `MAX_MCP_TOOL_CALLS` |
| Connect / `tools/list` timeout | **3,000 ms** (`MCP_TIMEOUT_MS`) | `mcpTimeoutMs()` |
| Tool result text passed to the model | **4,000 chars** (then `…`) | `MAX_TOOL_RESULT_CHARS` |
| Tool key length | **64 chars**, `server__tool` | `toolKeyFor()` |

## 2. Managing servers

| Route | Body / query | Result |
| --- | --- | --- |
| `GET /api/mcp` | — | `{ servers: [{ id, name, url, transport, enabled, created_at }] }` |
| `POST /api/mcp` | `{ name, url, transport?: "http" \| "sse", enabled?: boolean }` | `201 { server }` |
| `DELETE /api/mcp?id=<uuid>` | query `id` | `{ ok: true, id }` |

- `name`: trimmed 1–60 characters. `url`: trimmed 1–2,048 characters. `transport`
  defaults to `"http"` (Streamable HTTP); `"sse"` is also supported.
- All routes require a Supabase session (`401 unauthenticated`) and filter by
  `user_id = auth.user.id`; the table's RLS enforces the same rule. Missing Supabase env
  → `503 supabase_not_configured`.
- There is **no PATCH route** yet: to change a server, delete it and add it again.
  (`enabled` can be set on create; an `enabled: false` row is skipped by chat.)
- Going past 5 servers → `400 too_many_servers`.
- The dashboard **MCP card** does add / list / delete with the same API. In preview mode
  (no Supabase env) it is disabled with a notice.

Request example:

```bash
curl -s -X POST http://localhost:3000/api/mcp \
  -H "content-type: application/json" \
  --cookie "<your supabase session cookies>" \
  -d '{"name":"docs","url":"https://mcp.example.com/mcp","transport":"http"}'
```

## 3. The SSRF guard

A user-supplied URL makes the server fetch arbitrary hosts, so every URL — on create,
before connecting, **and on every request the transport makes** — goes through
`assertSafeMcpUrl()` / `createGuardedFetch()`:

1. **Scheme:** only `http:` and `https:`.
2. **Credentials:** a URL with `user:pass@` is rejected (`credentials_not_allowed`).
3. **Blocked hostnames:** `localhost`, `localhost.localdomain`, `ip6-localhost`,
   `ip6-loopback`, `metadata`, `metadata.google.internal`, `instance-data`,
   `host.docker.internal`, `gateway.docker.internal`, and any name ending in
   `.localhost`, `.local`, `.internal`, `.home.arpa`, `.localdomain`.
4. **IPv4 literals and resolved addresses:**
   `0.0.0.0/8`, `10.0.0.0/8`, `127.0.0.0/8`, `100.64.0.0/10` (CGNAT),
   `169.254.0.0/16` (link-local / cloud metadata), `172.16.0.0/12`, `192.168.0.0/16`,
   `192.0.0.0/24` and `192.0.2.0/24`, `192.88.99.0/24`, `198.18.0.0/15`,
   `198.51.100.0/24`, `203.0.113.0/24`, and everything `≥ 224` (multicast / reserved /
   broadcast) are blocked.
5. **IPv6 literals and resolved addresses:** `::`, `::1`, IPv4-mapped (`::ffff:a.b.c.d`)
   and IPv4-compatible forms checked against the IPv4 rules, NAT64 `64:ff9b::/96` and
   `64:ff9b:1::/48`, `fc00::/7` (unique local), `fe80::/10` (link-local), `ff00::/8`
   (multicast), `2001:db8::/32` (documentation). Zone ids (`%eth0`) are stripped before
   parsing.
6. **DNS:** a hostname is resolved with `dns.lookup({ all: true })` and **every resolved
   address is checked**; resolution failure → `dns_failed`.
7. **Redirects:** the guarded fetch sets `redirect: "error"` — a server that answers with
   a 3xx to somewhere else is refused instead of followed.
8. **Timeouts:** each guarded fetch uses its own `AbortSignal.timeout(MCP_TIMEOUT_MS)`.

The guard returns a typed `SsrfError` code: `invalid_url`, `unsupported_protocol`,
`credentials_not_allowed`, `blocked_host`, `blocked_ip`, `dns_failed`. The API turns any
of them into `400 { error: { code: "invalid_url", message, reason: "<ssrf code>" } }`.

**Known limit (read this):** the DNS check resolves the name at validation time and the
transport then fetches the hostname, which resolves it again. A hostile DNS server that
answers differently on the second lookup (DNS rebinding) can therefore still get a request
through. For a sturdier setup, pin the resolved address in the fetch (a custom
`dispatcher`) and/or run the chat route where outbound access can be restricted at the
network level. The guard stops the obvious cases — loopback, private networks, cloud
metadata, redirects — and is covered by tests, but it is not a network sandbox.

## 4. How tools reach the model

`loadMcpTools({ servers })` in `src/lib/server/mcp.ts`, called from `/api/chat` when the
user is signed in:

1. Reads the user's `mcp_servers` rows with `enabled = true` (limit 5).
2. For each server: re-checks the URL, connects an MCP SDK `Client` (`name:
   "shipfast-ai"`, version `0.3.0`) over `StreamableHTTPClientTransport` (or
   `SSEClientTransport` when `transport = "sse"`) using the guarded fetch.
3. `tools/list` (both connect and list are wrapped in `withTimeout(…, MCP_TIMEOUT_MS)`).
4. Converts each descriptor into an AI SDK `tool()`:
   - key: `sanitizeToolName(server).slice(0, 28)` + `__` + tool name, total ≤ 64 chars
     (characters outside `a-zA-Z0-9_-` become `_`);
   - `inputSchema`: the MCP JSON schema, defaulting to `{ type: "object" }`;
   - description: the MCP description, or `MCP tool <name> from <server>`.
5. Stops once **12 tools** are collected across servers.
6. `streamText` receives the tools; `stopWhen: stepCountIs(MAX_MCP_TOOL_CALLS + 1)` (5)
   gives the model up to 4 tool calls. The budget check inside each tool's `execute` is
   `if (!budget.tryConsume()) return "Tool call limit reached for this request.";`
7. **Tool results** are flattened (`content[].text`, `[image]`, embedded resource text,
   or `structuredContent`) into plain text, clipped to 4,000 characters, and returned to
   the model. A failing tool answers `Tool <name> failed: <message>` instead of throwing.
8. When the stream ends (`onEnd`) every MCP client is closed.

**If anything goes wrong** — URL now blocked, DNS failure, refused connection, timeout,
bad list response — the server is logged as `[mcp] skipped server "<name>": …`, recorded
in `errors`, and left out. Chat keeps going without that server's tools.

## 5. Trying it with a real server

Localhost is blocked **by design**, so `http://localhost:3000/mcp` cannot be registered.
To test end to end, deploy your MCP server somewhere public over HTTPS (for example a
Vercel deployment of a Streamable HTTP server), then:

1. Sign in, open `/dashboard`, use the **MCP card**: name, URL
   (`https://<host>/mcp`), transport `http`.
2. The server is stored and listed. An SSRF rejection shows up as `400 invalid_url` with
   a `reason` (e.g. `blocked_host`, `blocked_ip`, `dns_failed`).
3. Ask a question in chat that needs one of the server's tools → the model calls it and
   the answer includes the tool result.
4. Set `MCP_TIMEOUT_MS` (ms) if your server is slow; the default is 3,000.

Quick negative test from the API (signed in): `POST /api/mcp` with
`{"name":"local","url":"http://127.0.0.1:3000/mcp"}` → `400` with `reason: "blocked_ip"`.

## 6. Troubleshooting

| Symptom | Cause |
| --- | --- |
| `400 invalid_url` / `reason: blocked_host` | `localhost`, `*.local`, `*.internal`, `metadata.google.internal`, … |
| `400 invalid_url` / `reason: blocked_ip` | The host resolves to a private/loopback/link-local address |
| `400 invalid_url` / `reason: dns_failed` | Name does not resolve (typo, or server not deployed yet) |
| `400 too_many_servers` | Already 5 servers — delete one first |
| Chat answers without tools | Server skipped at connect or `tools/list` (check the server logs line `[mcp] skipped server …`); or the 4-call / 12-tool budget was reached |
| `Tool call limit reached for this request.` | The model tried a fifth tool call in one request |

## See also

- [credits.md](./credits.md) — tool calls happen inside a normal (credit-charged) chat request
- [supabase.md](./supabase.md) — `mcp_servers` table and RLS
- [deploy.md](./deploy.md) — `MCP_TIMEOUT_MS` on Vercel
