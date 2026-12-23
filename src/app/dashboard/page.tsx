import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ByokCard } from "@/components/byok-card";
import { ChatPanel } from "@/components/dashboard-chat";
import { McpCard } from "@/components/mcp-card";
import { SiteHeader } from "@/components/site-header";
import { formatCredits, formatNumber, percentOf } from "@/lib/format";
import type { CreditLedgerRow } from "@/lib/server/credits";
import { monthlyCreditCap, monthlyPeriodStart } from "@/lib/server/credits";
import { summarizeLedger, toLedgerView, type LedgerViewEntry } from "@/lib/server/ledger-view";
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

const SAMPLE_LEDGER: LedgerViewEntry[] = [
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

type SavedByokKey = { provider: "openai" | "anthropic"; last4: string; created_at: string | null };

type McpServerRow = {
  id: string;
  name: string;
  url: string;
  transport: "http" | "sse";
  enabled: boolean;
  created_at: string | null;
};

const SAMPLE_BYOK_KEYS: SavedByokKey[] = [
  { provider: "openai", last4: "4f2a", created_at: "2026-12-01T09:00:00.000Z" },
];

const SAMPLE_MCP_SERVERS: McpServerRow[] = [
  {
    id: "00000000-0000-4000-8000-000000000001",
    name: "docs-search",
    url: "https://mcp.example.com/mcp",
    transport: "http",
    enabled: true,
    created_at: null,
  },
];

export default async function DashboardPage() {
  const supabase = await getSupabaseServerClient();

  let email: string | null = null;
  let preview = true;
  let credits = { remaining: SAMPLE_CREDITS.remaining, total: SAMPLE_CREDITS.total };
  let ledger: LedgerViewEntry[] = SAMPLE_LEDGER;
  let ledgerLabel = "Last 3 entries · sample data";
  let savedKeys: SavedByokKey[] = preview ? SAMPLE_BYOK_KEYS : [];
  let mcpServers: McpServerRow[] = preview ? SAMPLE_MCP_SERVERS : [];
  let realLedgerCount = 0;
  let monthlySpent = 0;
  let monthlyCap = 0;

  if (supabase) {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      redirect("/login");
    }

    email = user.email ?? null;
    preview = false;
    ledgerLabel = "Last 10 entries · live ledger";
    monthlyCap = monthlyCreditCap();

    try {
      // RLS scopes both queries to the signed-in user (auth.uid() = user_id).
      const { data: ledgerRows } = await supabase
        .from("credit_ledger")
        .select("amount, reason, ref, created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(10);

      const rows = (ledgerRows as CreditLedgerRow[] | null) ?? [];
      realLedgerCount = rows.length;
      const summary = summarizeLedger(rows);
      credits = { remaining: summary.remaining, total: summary.total };
      ledger = toLedgerView(rows);

      // BYOK keys: provider + masked last4 only (never ciphertext).
      const { data: keyRows } = await supabase
        .from("api_keys")
        .select("provider, last4, created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });
      savedKeys = ((keyRows as SavedByokKey[] | null) ?? []).filter(
        (row) => row.provider === "openai" || row.provider === "anthropic",
      );

      // MCP servers for the card.
      const { data: serverRows } = await supabase
        .from("mcp_servers")
        .select("id, name, url, transport, enabled, created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });
      mcpServers = ((serverRows as McpServerRow[] | null) ?? []).map((row) => ({
        ...row,
        transport: row.transport === "sse" ? "sse" : "http",
      }));

      if (monthlyCap > 0) {
        const { data: spendRows } = await supabase
          .from("credit_ledger")
          .select("amount")
          .eq("user_id", user.id)
          .lt("amount", 0)
          .gte("created_at", monthlyPeriodStart().toISOString());
        monthlySpent = ((spendRows as { amount: number }[] | null) ?? []).reduce(
          (sum, row) => sum + Math.abs(row.amount),
          0,
        );
      }
    } catch {
      // Tables not migrated yet: show an empty ledger instead of crashing.
      credits = { remaining: 0, total: 0 };
      ledger = [];
      savedKeys = [];
      mcpServers = [];
    }
  }

  const aiConfigured = Boolean(process.env.OPENAI_API_KEY);
  const usedPercent = percentOf(
    credits.total - credits.remaining,
    credits.total,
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
                {formatNumber(credits.remaining)} credits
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
                  {formatNumber(credits.remaining)}
                </p>
                <p className="mt-2 text-sm text-paper-dim">
                  of {formatNumber(credits.total)} credits granted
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
                  <span>
                    {preview
                      ? `Resets ${SAMPLE_CREDITS.resetsOn}`
                      : monthlyCap > 0
                        ? `${formatNumber(monthlySpent)} / ${formatNumber(monthlyCap)} monthly cap`
                        : "Credit ledger · no expiry"}
                  </span>
                </div>
                <p className="sr-only">
                  {formatCredits(credits.remaining, credits.total)}
                </p>
              </section>

              {/* BYOK vault */}
              <ByokCard initialKeys={savedKeys} preview={preview} />

              {/* MCP tools */}
              <McpCard initialServers={mcpServers} preview={preview} />
            </div>
          </div>

          {/* Credits ledger --------------------------------------------- */}
          <section className="panel mt-5 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-line px-6 py-4">
              <p className="eyebrow">Credits ledger</p>
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-paper-muted">
                {preview ? ledgerLabel : `${ledgerLabel} · ${realLedgerCount} rows`}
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
                  {ledger.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-6 py-8 text-center text-sm text-paper-muted">
                        No credit entries yet. Buy a plan or start a chat to see
                        the ledger fill in.
                      </td>
                    </tr>
                  ) : null}
                  {ledger.map((entry, index) => (
                    <tr
                      key={`${entry.label}-${entry.when}-${index}`}
                      className={
                        index < ledger.length - 1
                          ? "border-b border-ink-line"
                          : ""
                      }
                    >
                      <td className="px-6 py-4 text-paper">{entry.label}</td>
                      <td className="max-w-[16rem] truncate px-6 py-4 font-mono text-[11px] text-paper-muted">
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
