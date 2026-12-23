import type { SupabaseClient } from "@supabase/supabase-js";
import { getPlan, type PlanId } from "@/lib/plans";
import { extractCustomer, type PolarEventEnvelope, type PolarHandleResult } from "./polar-grants";

/**
 * Transactional email via Resend (P3).
 *
 * Calls the Resend REST API (https://api.resend.com/emails) directly so tests
 * can inject a fake fetch. Without RESEND_API_KEY every send is skipped
 * silently (info log only) — callers never fail because email is off.
 *
 * - `sendWelcomeEmailOnce` is called from /auth/callback on the first
 *   successful sign-in and stamps profiles.welcomed_at (0003_email_welcome.sql).
 * - `maybeSendPurchaseReceipt` is called from /api/webhook/polar after an
 *   `order.paid` event has been processed and its credits granted.
 */

export const RESEND_ENDPOINT = "https://api.resend.com/emails";
export const DEFAULT_EMAIL_FROM = "ShipFast AI <onboarding@resend.dev>";

export type EmailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

export type SendEmailResult = {
  status: "sent" | "skipped" | "failed";
  id?: string;
  reason?: string;
};

export type EmailEnv = Record<string, string | undefined>;

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Hide most of an address before logging (never log full PII). */
export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!domain) return "***";
  const visible = local.slice(0, 2);
  return `${visible}${"*".repeat(Math.max(1, Math.min(4, local.length - visible.length)))}@${domain}`;
}

export function isResendConfigured(env: EmailEnv = process.env): boolean {
  return Boolean(env.RESEND_API_KEY && env.RESEND_API_KEY.trim().length > 0);
}

/** Low-level send. Skips (logs only) without RESEND_API_KEY. */
export async function sendEmail(
  message: EmailMessage,
  options: { env?: EmailEnv; fetchImpl?: typeof fetch } = {},
): Promise<SendEmailResult> {
  const env = options.env ?? process.env;
  const apiKey = env.RESEND_API_KEY?.trim();
  const from = env.EMAIL_FROM?.trim() || DEFAULT_EMAIL_FROM;

  if (!apiKey) {
    console.info(
      `[email] skipped "${message.subject}" → ${maskEmail(message.to)} (RESEND_API_KEY not set)`,
    );
    return { status: "skipped", reason: "not_configured" };
  }

  const fetchImpl = options.fetchImpl ?? fetch;

  try {
    const response = await fetchImpl(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
      }),
    });

    if (!response.ok) {
      console.warn(
        `[email] "${message.subject}" → ${maskEmail(message.to)} failed (HTTP ${response.status})`,
      );
      return { status: "failed", reason: `http_${response.status}` };
    }

    const data = (await response.json().catch(() => null)) as { id?: string } | null;
    return { status: "sent", id: data?.id };
  } catch (error) {
    console.warn(
      `[email] "${message.subject}" → ${maskEmail(message.to)} failed: ${
        error instanceof Error ? error.message : "unknown error"
      }`,
    );
    return { status: "failed", reason: "network_error" };
  }
}

/* -------------------------------------------------------------------------- */
/* Templates                                                                   */
/* -------------------------------------------------------------------------- */

export function buildWelcomeEmail(input: { to: string; name?: string | null }): EmailMessage {
  const name = input.name?.trim() || "there";
  const safeName = escapeHtml(name);
  return {
    to: input.to,
    subject: "Welcome to ShipFast AI",
    text: [
      `Hi ${name},`,
      "",
      "Welcome to ShipFast AI. Your account is ready.",
      "",
      "Next steps:",
      "1. Add a BYOK key (OpenAI or Anthropic) in the dashboard — encrypted at rest.",
      "2. Connect an MCP server to give chat tools.",
      "3. Buy a plan on /pricing to add credits.",
      "",
      "— ShipFast AI",
    ].join("\n"),
    html: `
<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.6;color:#111">
  <p>Hi ${safeName},</p>
  <p>Welcome to <strong>ShipFast AI</strong>. Your account is ready.</p>
  <p>Next steps:</p>
  <ol>
    <li>Add a BYOK key (OpenAI or Anthropic) in the dashboard — encrypted at rest.</li>
    <li>Connect an MCP server to give chat tools.</li>
    <li>Buy a plan on <code>/pricing</code> to add credits.</li>
  </ol>
  <p>— ShipFast AI</p>
</div>`.trim(),
  };
}

export function buildPurchaseReceiptEmail(input: {
  to: string;
  plan: PlanId;
  credits: number;
  orderId?: string | null;
}): EmailMessage {
  const plan = getPlan(input.plan);
  const planName = plan?.name ?? input.plan.toUpperCase();
  const orderLine = input.orderId ? `Order: ${input.orderId}` : null;
  return {
    to: input.to,
    subject: `Your ShipFast AI receipt — ${planName}`,
    text: [
      "Thanks for your purchase!",
      "",
      `Plan: ${planName}`,
      `Credits added: ${input.credits.toLocaleString("en-US")}`,
      ...(orderLine ? [orderLine] : []),
      "",
      "You can see the grant in your dashboard credit ledger.",
      "",
      "— ShipFast AI",
    ].join("\n"),
    html: `
<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.6;color:#111">
  <p>Thanks for your purchase!</p>
  <p><strong>Plan:</strong> ${escapeHtml(planName)}<br/>
  <strong>Credits added:</strong> ${input.credits.toLocaleString("en-US")}${orderLine ? `<br/><strong>Order:</strong> ${escapeHtml(orderLine.replace(/^Order: /, ""))}` : ""}</p>
  <p>You can see the grant in your dashboard credit ledger.</p>
  <p>— ShipFast AI</p>
</div>`.trim(),
  };
}

export function sendWelcomeEmail(input: {
  to: string;
  name?: string | null;
  env?: EmailEnv;
  fetchImpl?: typeof fetch;
}): Promise<SendEmailResult> {
  return sendEmail(buildWelcomeEmail(input), {
    env: input.env,
    fetchImpl: input.fetchImpl,
  });
}

export function sendPurchaseReceipt(input: {
  to: string;
  plan: PlanId;
  credits: number;
  orderId?: string | null;
  env?: EmailEnv;
  fetchImpl?: typeof fetch;
}): Promise<SendEmailResult> {
  return sendEmail(buildPurchaseReceiptEmail(input), {
    env: input.env,
    fetchImpl: input.fetchImpl,
  });
}

/* -------------------------------------------------------------------------- */
/* Trigger helpers                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Send the welcome email once per account: checks profiles.welcomed_at and
 * stamps it after a successful send. Called from /auth/callback (first login)
 * instead of a database trigger, so the email is only attempted for users who
 * actually completed sign-in.
 */
export async function sendWelcomeEmailOnce(input: {
  supabase: SupabaseClient;
  userId: string;
  to: string;
  name?: string | null;
  env?: EmailEnv;
  fetchImpl?: typeof fetch;
}): Promise<SendEmailResult> {
  const { data: profile, error } = await input.supabase
    .from("profiles")
    .select("welcomed_at")
    .eq("id", input.userId)
    .maybeSingle();

  if (!error && (profile as { welcomed_at?: string | null } | null)?.welcomed_at) {
    return { status: "skipped", reason: "already_welcomed" };
  }

  const result = await sendWelcomeEmail({
    to: input.to,
    name: input.name,
    env: input.env,
    fetchImpl: input.fetchImpl,
  });

  if (result.status === "sent") {
    await input.supabase
      .from("profiles")
      .update({ welcomed_at: new Date().toISOString() })
      .eq("id", input.userId);
  }

  return result;
}

/**
 * After a Polar `order.paid` event has been processed and credits granted,
 * email the buyer a receipt. Missing recipient or missing Resend key → skip.
 */
export async function maybeSendPurchaseReceipt(input: {
  event: PolarEventEnvelope;
  result: PolarHandleResult;
  env?: EmailEnv;
  fetchImpl?: typeof fetch;
}): Promise<SendEmailResult> {
  const { event, result } = input;

  if (
    event.type !== "order.paid" ||
    result.status !== "processed" ||
    !result.granted ||
    !result.plan
  ) {
    return { status: "skipped", reason: "not_a_granted_order" };
  }

  const data = event.data ?? {};
  const customer = extractCustomer(data);
  if (!customer.email) {
    console.warn(
      `[email] receipt skipped for ${result.eventId}: no customer email on the event`,
    );
    return { status: "skipped", reason: "no_recipient" };
  }

  const orderId = typeof data.id === "string" ? data.id : null;
  return sendPurchaseReceipt({
    to: customer.email,
    plan: result.plan,
    credits: result.credits,
    orderId,
    env: input.env,
    fetchImpl: input.fetchImpl,
  });
}
