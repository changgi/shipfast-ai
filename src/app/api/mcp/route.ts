import { NextResponse } from "next/server";
import { apiError, requireSupabaseUser } from "@/lib/server/api-auth";
import {
  McpLimitError,
  SsrfError,
  createMcpServer,
  deleteMcpServer,
  listMcpServers,
  mcpDeleteQuerySchema,
  mcpServerBodySchema,
} from "@/lib/server/mcp";

export const dynamic = "force-dynamic";

/**
 * GET /api/mcp — list the signed-in user's MCP servers.
 */
export async function GET() {
  const auth = await requireSupabaseUser("MCP servers");
  if (!auth.ok) return auth.response;

  try {
    const servers = await listMcpServers(auth.supabase, auth.user.id);
    return NextResponse.json(
      { servers },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error(
      "[mcp] list failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return apiError(500, "mcp_list_failed", "Could not load MCP servers.");
  }
}

/**
 * POST /api/mcp — register an MCP server.
 * Body: { name, url, transport?: "http" | "sse", enabled?: boolean }
 * The URL goes through the SSRF guard (public http(s) only, DNS-checked).
 */
export async function POST(request: Request) {
  const auth = await requireSupabaseUser("MCP servers");
  if (!auth.ok) return auth.response;

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return apiError(400, "invalid_json", "Request body must be valid JSON.");
  }

  const parsed = mcpServerBodySchema.safeParse(payload);
  if (!parsed.success) {
    return apiError(
      400,
      "invalid_body",
      "Send { name, url, transport?: 'http' | 'sse' }.",
      { details: parsed.error.flatten().fieldErrors },
    );
  }

  try {
    const server = await createMcpServer(auth.supabase, auth.user.id, parsed.data);
    return NextResponse.json({ server }, { status: 201 });
  } catch (error) {
    if (error instanceof SsrfError) {
      return apiError(400, `invalid_url`, error.message, { reason: error.code });
    }
    if (error instanceof McpLimitError) {
      return apiError(400, error.code, error.message);
    }
    console.error(
      "[mcp] create failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return apiError(500, "mcp_create_failed", "Could not add the MCP server.");
  }
}

/**
 * DELETE /api/mcp?id=<uuid> — remove one of the caller's MCP servers.
 */
export async function DELETE(request: Request) {
  const auth = await requireSupabaseUser("MCP servers");
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const parsed = mcpDeleteQuerySchema.safeParse({
    id: url.searchParams.get("id") ?? undefined,
  });
  if (!parsed.success) {
    return apiError(400, "invalid_query", "Pass ?id=<server uuid>.", {
      details: parsed.error.flatten().fieldErrors,
    });
  }

  try {
    await deleteMcpServer(auth.supabase, auth.user.id, parsed.data.id);
    return NextResponse.json({ ok: true, id: parsed.data.id });
  } catch (error) {
    console.error(
      "[mcp] delete failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return apiError(500, "mcp_delete_failed", "Could not delete the MCP server.");
  }
}
