import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChatPanel } from "@/components/dashboard-chat";
import { SiteHeader } from "@/components/site-header";
import { formatCredits, formatNumber, percentOf } from "@/lib/format";
import { getSupabaseServerClient } from "@/lib/server/supabase";

export const metadata: Metadata = {
  title: "Dashboard",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/* Sample data shown while Supabase is not connected (preview mode). */
const SAMPLE_CREDITS = {
  remaining: 8420,
  total: 10000,
  resetsOn: "January 1",
};

const SAMPLE_LEDGER: {
  label: string;
  detail: string;
  delta: number;
  when: string;
}[] = [
  {
    label: "Streaming chat",
    detail: "gpt-4o-mini · 1,840 tokens",
    delta: -128,
    when: "2 hours ago",
  },
  {
    label: "Streaming chat",
    detail: "gpt-4o-mini · 960 tokens",
    delta: -64,
    when: "Yesterday",
  },
  {
    label: "Monthly allowance",
    detail: "STARTER plan",
    delta: 10000,
    when: "Dec 1",
  },
];

const MCP_SERVERS = [
  { name: "docs-search", transport: "HTTP / SSE", status: "Sample · P4" },
  { name: "credits-ledger", transport: "Snapshot", status: "Planned" },
];

export default async function DashboardPage() {
  const supabase = await getSupabaseServerClient();

  let email: string | null = null;
  let preview = true;

  if (supabase) {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      redirect("/login");
    }

    email = user.email ?? null;
    preview = false;
  }

  const aiConfigured = Boolean(process.env.OPENAI_API_KEY);
  const usedPercent = percentOf(
    SAMPLE_CREDITS.total - SAMPLE_CREDITS.remaining,
    SAMPLE_CREDITS.total,
  );

  return (
    <>
      <SiteHeader />
      <main id="main" className="min-h-svh bg-ink pb-20 pt-16">
        <div className="mx-auto max-w-8xl px-6 py-10 lg:px-10 lg:py-14">
          {preview ? (
            <div className="mb-8 flex flex-col gap-3 border-l-2 border-flare bg-ink-800 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm leading-relaxed text-paper-dim">
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-flare">
                  Preview mode ·{" "}
                </span>
                Supabase is not configured, so this dashboard renders sample
                data. The route is protected the moment your Supabase keys are
                present.
              </p>
              <Link href="/login" className="btn-ghost shrink-0 !py-2">
                Set up auth
              </Link>
            </div>
          ) : null}

          {/* Page heading ------------------------------------------------ */}
          <div className="flex flex-col gap-6 border-b border-ink-line pb-8 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="eyebrow">Dashboard</p>
              <h1 className="mt-3 font-serif text-[clamp(2.4rem,5vw,4rem)] leading-[0.95] tracking-[-0.015em] text-paper">
                {email ? (
                  <>
                    Welcome back,
                    <br />
                    <em className="italic text-flare">{email}</em>
                  </>
                ) : (
                  <>
                    Welcome back, <em className="italic text-flare">builder.</em>
                  </>
                )}
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-2 border border-ink-line bg-ink-800 px-4 py-2 font-mono text-[11px] uppercase tracking-[0.14em] text-paper">
                <span className="block h-1.5 w-1.5 bg-flare" aria-hidden="true" />
                {formatNumber(SAMPLE_CREDITS.remaining)} credits
              </span>
              <Link href="/pricing" className="btn-primary !px-4 !py-2">
                Buy more
              </Link>
            </div>
          </div>

          {/* Main grid --------------------------------------------------- */}
          <div className="mt-8 grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-8">
              <ChatPanel aiConfigured={aiConfigured} />
            </div>

            <div className="flex min-w-0 flex-col gap-5 lg:col-span-4">
              {/* Credits balance card */}
              <section className="panel p-6">
                <div className="flex items-center justify-between gap-3">
                  <p className="eyebrow">Credits balance</p>
                  {preview ? (
                    <span className="border border-ink-line px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-paper-muted">
                      Sample
                    </span>
                  ) : null}
                </div>
                <p className="mt-4 font-serif text-6xl leading-none tracking-[-0.02em] text-paper">
                  {formatNumber(SAMPLE_CREDITS.remaining)}
                </p>
                <p className="mt-2 text-sm text-paper-dim">
                  of {formatNumber(SAMPLE_CREDITS.total)} credits this month
                </p>
                <div
                  className="mt-5 h-1.5 w-full bg-ink-600"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={usedPercent}
                  aria-label="Credits used this month"
                >
                  <div
                    className="h-full bg-flare"
                    style={{ width: `${usedPercent}%` }}
                  />
                </div>
                <div className="mt-2 flex justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-paper-muted">
                  <span>{usedPercent}% used</span>
                  <span>Resets {SAMPLE_CREDITS.resetsOn}</span>
                </div>
                <p className="sr-only">
                  {formatCredits(
                    SAMPLE_CREDITS.remaining,
                    SAMPLE_CREDITS.total,
                  )}
                </p>
              </section>

              {/* BYOK vault */}
              <section className="panel p-6">
                <div className="flex items-center justify-between gap-3">
                  <p className="eyebrow">BYOK keys</p>
                  <span className="border border-ink-line px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-paper-muted">
                    Stub · P4
                  </span>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-paper-dim">
                  Bring your own OpenAI or Anthropic key. Encrypted at rest with
                  AES-256-GCM, decrypted per request, never logged.
                </p>
                <div className="mt-4 flex items-center justify-between border border-ink-line bg-ink px-3 py-2.5 font-mono text-[11px] text-paper-muted">
                  <span>sk-••••••••••••••••••••</span>
                  <span>No key saved</span>
                </div>
                <button
                  type="button"
                  disabled
                  className="btn-ghost mt-4 w-full !py-2.5"
                >
                  Add a key — coming in P4
                </button>
              </section>

              {/* MCP tools */}
              <section className="panel p-6">
                <div className="flex items-center justify-between gap-3">
                  <p className="eyebrow">MCP tools</p>
                  <span className="border border-ink-line px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-paper-muted">
                    Sample · P4
                  </span>
                </div>
                <ul className="mt-4 space-y-2">
                  {MCP_SERVERS.map((server) => (
                    <li
                      key={server.name}
                      className="flex items-center justify-between gap-3 border border-ink-line bg-ink px-3 py-2.5"
                    >
                      <span className="font-mono text-[11px] text-paper">
                        {server.name}
                      </span>
                      <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-paper-muted">
                        {server.transport} · {server.status}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-4 text-xs leading-relaxed text-paper-muted">
                  Attach HTTP/SSE MCP servers to chat and watch tool calls
                  stream end to end.
                </p>
              </section>
            </div>
          </div>

          {/* Credits ledger --------------------------------------------- */}
          <section className="panel mt-5 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-line px-6 py-4">
              <p className="eyebrow">Credits ledger</p>
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-paper-muted">
                Last 3 entries · sample data
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[36rem] text-left text-sm">
                <thead>
                  <tr className="border-b border-ink-line font-mono text-[10px] uppercase tracking-[0.16em] text-paper-muted">
                    <th className="px-6 py-3 font-normal">Entry</th>
                    <th className="px-6 py-3 font-normal">Detail</th>
                    <th className="px-6 py-3 text-right font-normal">Credits</th>
                    <th className="px-6 py-3 text-right font-normal">When</th>
                  </tr>
                </thead>
                <tbody>
                  {SAMPLE_LEDGER.map((entry, index) => (
                    <tr
                      key={`${entry.label}-${entry.when}`}
                      className={
                        index < SAMPLE_LEDGER.length - 1
                          ? "border-b border-ink-line"
                          : ""
                      }
                    >
                      <td className="px-6 py-4 text-paper">{entry.label}</td>
                      <td className="px-6 py-4 text-paper-muted">
                        {entry.detail}
                      </td>
                      <td
                        className={`px-6 py-4 text-right font-mono ${
                          entry.delta > 0 ? "text-flare" : "text-paper-dim"
                        }`}
                      >
                        {entry.delta > 0 ? "+" : "−"}
                        {formatNumber(Math.abs(entry.delta))}
                      </td>
                      <td className="px-6 py-4 text-right font-mono text-[11px] text-paper-muted">
                        {entry.when}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </main>
    </>
  );
}
