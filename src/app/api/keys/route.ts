import { NextResponse } from "next/server";
import { apiError, requireSupabaseUser } from "@/lib/server/api-auth";
import { ByokError } from "@/lib/server/byok";
import {
  apiKeyBodySchema,
  deleteApiKey,
  listApiKeys,
  providerQuerySchema,
  upsertApiKey,
} from "@/lib/server/keys";

export const dynamic = "force-dynamic";

/**
 * GET /api/keys — list the signed-in user's BYOK keys.
 * Only { provider, last4, created_at } is returned; ciphertext, iv, tag and
 * the plaintext key never leave the server.
 */
export async function GET() {
  const auth = await requireSupabaseUser("BYOK keys");
  if (!auth.ok) return auth.response;

  try {
    const keys = await listApiKeys(auth.supabase, auth.user.id);
    return NextResponse.json({ keys }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error(
      "[keys] list failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return apiError(500, "keys_list_failed", "Could not load BYOK keys.");
  }
}

/**
 * POST /api/keys — save or rotate a BYOK key.
 * Body: { provider: "openai" | "anthropic", apiKey: string }
 * The key is encrypted with AES-256-GCM (BYOK_ENCRYPTION_KEY) before upsert;
 * only the masked last4 is returned.
 */
export async function POST(request: Request) {
  const auth = await requireSupabaseUser("BYOK keys");
  if (!auth.ok) return auth.response;

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return apiError(400, "invalid_json", "Request body must be valid JSON.");
  }

  const parsed = apiKeyBodySchema.safeParse(payload);
  if (!parsed.success) {
    return apiError(
      400,
      "invalid_body",
      "Send { provider: 'openai' | 'anthropic', apiKey: string }.",
      { details: parsed.error.flatten().fieldErrors },
    );
  }

  if (!process.env.BYOK_ENCRYPTION_KEY) {
    return apiError(
      503,
      "byok_not_configured",
      "Set BYOK_ENCRYPTION_KEY (openssl rand -base64 32) to save BYOK keys.",
    );
  }

  try {
    const key = await upsertApiKey(
      auth.supabase,
      auth.user.id,
      parsed.data,
      process.env.BYOK_ENCRYPTION_KEY,
    );
    return NextResponse.json({ key }, { status: 201 });
  } catch (error) {
    if (error instanceof ByokError) {
      if (error.code === "missing_key" || error.code === "invalid_key_length") {
        return apiError(503, "byok_not_configured", error.message);
      }
      return apiError(400, "invalid_key", error.message);
    }
    console.error(
      "[keys] save failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return apiError(500, "keys_save_failed", "Could not save the BYOK key.");
  }
}

/**
 * DELETE /api/keys?provider=openai|anthropic — remove the caller's key.
 */
export async function DELETE(request: Request) {
  const auth = await requireSupabaseUser("BYOK keys");
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const parsed = providerQuerySchema.safeParse({
    provider: url.searchParams.get("provider") ?? undefined,
  });
  if (!parsed.success) {
    return apiError(
      400,
      "invalid_query",
      "Pass ?provider=openai or ?provider=anthropic.",
      { details: parsed.error.flatten().fieldErrors },
    );
  }

  try {
    await deleteApiKey(auth.supabase, auth.user.id, parsed.data.provider);
    return NextResponse.json({ ok: true, provider: parsed.data.provider });
  } catch (error) {
    console.error(
      "[keys] delete failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return apiError(500, "keys_delete_failed", "Could not delete the BYOK key.");
  }
}
