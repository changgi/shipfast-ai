import { NextResponse } from "next/server";
import { z } from "zod";
import { PLAN_IDS, getPlan } from "@/lib/plans";
import { createPolarCheckout } from "@/lib/server/polar";
import { getCurrentUser } from "@/lib/server/supabase";

const bodySchema = z.object({
  plan: z.enum(PLAN_IDS),
  email: z.email().optional(),
});

/**
 * POST /api/checkout — create a Polar.sh checkout for a one-time plan.
 * Returns { url } when Polar is configured, otherwise a typed 503 so the
 * pricing UI can explain exactly which environment variable is missing.
 */
export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "invalid_json",
          message: "Request body must be valid JSON.",
        },
      },
      { status: 400 },
    );
  }

  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: {
          code: "invalid_body",
          message: "Provide a plan: early, starter or pro.",
          details: parsed.error.flatten().fieldErrors,
        },
      },
      { status: 400 },
    );
  }

  const plan = getPlan(parsed.data.plan);
  if (!plan) {
    return NextResponse.json(
      { error: { code: "unknown_plan", message: "Unknown plan." } },
      { status: 400 },
    );
  }

  const appUrl = (
    process.env.NEXT_PUBLIC_APP_URL ?? new URL(request.url).origin
  ).replace(/\/$/, "");

  // When signed in, stamp the user id into Polar metadata so the webhook can
  // credit the right account even if the checkout email differs.
  const user = await getCurrentUser().catch(() => null);

  const result = await createPolarCheckout({
    planId: plan.id,
    successUrl: `${appUrl}/dashboard?checkout=success`,
    customerEmail: parsed.data.email ?? user?.email ?? undefined,
    userId: user?.id,
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: { code: result.code, message: result.message } },
      { status: result.status },
    );
  }

  return NextResponse.json({ url: result.url, plan: plan.id });
}
